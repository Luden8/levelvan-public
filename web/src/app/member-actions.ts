"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Order } from "@/lib/api";
import { call, requireUser } from "@/lib/session";

export type FormState = { ok: boolean; message: string };

export async function toggleFavorite(slug: string, on: boolean) {
  const res = await call(`/api/v1/me/favorites/${encodeURIComponent(slug)}`, { method: on ? "PUT" : "DELETE" });
  if (res.ok) revalidatePath("/account/favorites");
  return res.ok;
}

export async function saveReview(subject: string, lecture: number, _: FormState, form: FormData): Promise<FormState> {
  const res = await call("/api/v1/me/reviews", {
    method: "PUT",
    body: {
      subject,
      lecture,
      rating: Number(form.get("rating")),
      text: String(form.get("text") ?? ""),
      private: form.get("private") === "on",
    },
  });
  if (res.ok) return { ok: true, message: "Спасибо! Отзыв отправлен на проверку." };
  const messages: Record<string, string> = {
    unauthorized: "Войдите, чтобы оставить отзыв.",
    not_bought: "Отзыв о курсе могут оставить только его участники.",
    invalid_rating: "Поставьте оценку.",
    invalid_text: "Отзыв слишком длинный.",
  };
  return { ok: false, message: messages[res.code] ?? "Не получилось отправить, попробуйте позже." };
}

export async function upgradeTariff(slug: string, _: FormState, form: FormData): Promise<FormState> {
  await requireUser(`/account/courses/${slug}`);
  const res = await call<Order>(`/api/v1/me/courses/${encodeURIComponent(slug)}/upgrades`, {
    method: "POST",
    body: { tariffCode: form.get("tariffCode") },
  });
  if (!res.ok) return { ok: false, message: "Не получилось оформить доплату. Обновите страницу." };
  revalidatePath("/", "layout");
  // Доплата, целиком закрытая бонусами, уже оплачена.
  redirect(res.data.status === "paid" ? `/account/courses/${slug}` : `/pay/${res.data.id}`);
}

export async function forgotPassword(email: string) {
  const res = await call("/api/v1/auth/password/forgot", { method: "POST", body: { email } });
  return res.ok
    ? "Если такой адрес зарегистрирован, мы отправили на него письмо. Ссылка действует час."
    : "Не получилось отправить письмо, попробуйте позже.";
}

export async function resetPassword(token: string, _: FormState, form: FormData): Promise<FormState> {
  const res = await call("/api/v1/auth/password/reset", { method: "POST", body: { token, password: form.get("password") } });
  if (!res.ok) {
    return {
      ok: false,
      message:
        res.code === "bad_token"
          ? "Ссылка устарела или уже использована. Запросите письмо ещё раз."
          : "Пароль должен быть от 8 до 128 символов.",
    };
  }
  redirect("/?auth=login&next=/account");
}
