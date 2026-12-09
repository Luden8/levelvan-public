"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Order } from "@/lib/api";
import { call, createCart, getCartId, requireUser } from "@/lib/session";

export type ShopState = { error: string; code?: string };

const messages: Record<string, string> = {
  already_owned: "Этот курс у вас уже есть.",
  unknown_promocode: "Такого промокода нет.",
  empty_cart: "Корзина пуста.",
  promo_first_order: "Этот промокод действует только на первый заказ.",
  order_outdated: "Скидки этого заказа уже использованы. Оформите его заново из корзины.",
  payment_declined: "Платёж отклонён. Попробуйте ещё раз или выберите другой способ.",
};

const fail = (code: string): ShopState => ({ error: messages[code] ?? "Не получилось, попробуйте позже.", code });

const cartPath = (id: string) => `/api/v1/carts/${encodeURIComponent(id)}`;

/** Скидка по личной ссылке друга: код ждёт в cookie с перехода по ней. */
async function applyFriend() {
  const code = (await cookies()).get("friend")?.value;
  const id = await getCartId();
  if (code && id) await call(`${cartPath(id)}/friend`, { method: "PUT", body: { code } });
}

export async function addToCart(_: ShopState, form: FormData): Promise<ShopState> {
  const body = { courseSlug: form.get("courseSlug"), tariffCode: form.get("tariffCode") };
  const add = (id: string) => call(`${cartPath(id)}/items`, { method: "POST", body });

  let res = await add((await getCartId()) ?? (await createCart()));
  // API перезапустили и корзина пропала: заводим новую.
  if (!res.ok && res.status === 404) res = await add(await createCart());
  if (!res.ok) return fail(res.code);
  await applyFriend();
  revalidatePath("/", "layout");
  redirect("/cart");
}

export async function addToCartWithPromocode(state: ShopState, form: FormData): Promise<ShopState> {
  const code = String(form.get("code") ?? "").trim();
  const id = (await getCartId()) ?? (await createCart());
  if (code) {
    // Сначала проверяем код: с неверным ничего не добавляем и остаёмся на странице.
    const applied = await call(`${cartPath(id)}/promocode`, { method: "PUT", body: { code } });
    if (!applied.ok && applied.status !== 404) return fail(applied.code);
  }
  return addToCart(state, form);
}

/** Набор из нескольких курсов: уже купленные пропускаются. */
export async function addBundle(_: ShopState, form: FormData): Promise<ShopState> {
  let id = (await getCartId()) ?? (await createCart());
  let added = 0;
  for (const item of form.getAll("item")) {
    const [courseSlug, tariffCode] = String(item).split(":");
    let res = await call(`${cartPath(id)}/items`, { method: "POST", body: { courseSlug, tariffCode } });
    if (!res.ok && res.status === 404) {
      id = await createCart();
      res = await call(`${cartPath(id)}/items`, { method: "POST", body: { courseSlug, tariffCode } });
    }
    if (res.ok) added++;
    else if (res.code !== "already_owned") return fail(res.code);
  }
  if (!added) return fail("already_owned");
  await applyFriend();
  revalidatePath("/", "layout");
  redirect("/cart");
}

export async function removeFromCart(form: FormData) {
  const id = await getCartId();
  if (id) await call(`${cartPath(id)}/items/${encodeURIComponent(String(form.get("courseSlug")))}`, { method: "DELETE" });
  revalidatePath("/", "layout");
}

export async function applyPromocode(_: ShopState, form: FormData): Promise<ShopState> {
  const id = await getCartId();
  if (!id) return fail("empty_cart");
  const res = await call(`${cartPath(id)}/promocode`, { method: "PUT", body: { code: form.get("code") } });
  if (!res.ok) return fail(res.code);
  revalidatePath("/cart");
  return { error: "" };
}

export async function removePromocode() {
  const id = await getCartId();
  if (id) await call(`${cartPath(id)}/promocode`, { method: "DELETE" });
  revalidatePath("/cart");
}

export async function checkout(_: ShopState): Promise<ShopState> {
  await requireUser("/cart");
  const res = await call<Order>("/api/v1/orders", { method: "POST", body: { cartId: (await getCartId()) ?? "" } });
  if (!res.ok) return fail(res.code);
  redirect(`/pay/${res.data.id}`);
}

export async function payStub(orderId: string, _: ShopState, form: FormData): Promise<ShopState> {
  await requireUser(`/pay/${orderId}`);
  const res = await call(`/api/v1/orders/${encodeURIComponent(orderId)}/stub-payment`, {
    method: "POST",
    body: { method: form.get("method"), outcome: form.get("outcome") },
  });
  if (!res.ok) return fail(res.code);
  revalidatePath("/", "layout");
  redirect("/account?paid=1");
}

export async function saveProgress(slug: string, lesson: number, positionSec: number, completed: boolean) {
  const res = await call(`/api/v1/me/courses/${encodeURIComponent(slug)}/lessons/${Number(lesson)}`, {
    method: "PUT",
    body: { positionSec: Math.round(positionSec), completed },
  });
  if (res.ok) revalidatePath(`/account/courses/${slug}`);
  return res.ok;
}
