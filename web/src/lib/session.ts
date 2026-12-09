// Только для сервера: cookie и запросы к API от имени пользователя.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { API_URL, type Cart, type User } from "./api";

const SESSION = "session";
const CART = "cart";

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; code: string };

export async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  const token = (await cookies()).get(SESSION)?.value;
  const res = await fetch(API_URL + path, {
    method: init.method ?? "GET",
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(init.body !== undefined && { "Content-Type": "application/json" }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  return res.ok
    ? { ok: true, status: res.status, data: data as T }
    : { ok: false, status: res.status, code: data?.error?.code ?? "internal" };
}

/** GET, у которого любая ошибка означает поломку. */
export async function must<T>(path: string): Promise<T> {
  const res = await call<T>(path);
  if (!res.ok) throw new Error(`API ${path}: HTTP ${res.status}`);
  return res.data;
}

async function cookieOptions() {
  const https = (await headers()).get("x-forwarded-proto") === "https";
  return { httpOnly: true, sameSite: "lax", secure: https, path: "/" } as const;
}

export const getUser = cache(async (): Promise<User | null> => {
  if (!(await cookies()).get(SESSION)) return null;
  const res = await call<User>("/api/v1/me");
  if (res.ok) return res.data;
  if (res.status === 401) return null;
  throw new Error(`API /me: HTTP ${res.status}`);
});

export async function requireUser(next: string): Promise<User> {
  return (await getUser()) ?? redirect(`/?auth=login&next=${encodeURIComponent(next)}`);
}

export async function getCartId() {
  return (await cookies()).get(CART)?.value;
}

/** null: корзины ещё нет или она пропала после перезапуска API. */
export const getCart = cache(async (): Promise<Cart | null> => {
  const id = await getCartId();
  if (!id) return null;
  const res = await call<Cart>(`/api/v1/carts/${encodeURIComponent(id)}`);
  if (res.ok) return res.data;
  if (res.status === 404) return null;
  throw new Error(`API cart: HTTP ${res.status}`);
});

// Ниже то, что меняет cookie: вызывать только из серверных действий.

export async function startSession(token: string, expiresAt: string, remember: boolean) {
  (await cookies()).set(SESSION, token, {
    ...(await cookieOptions()),
    ...(remember && { expires: new Date(expiresAt) }),
  });
}

/** Корзина удаляется вместе с сессией, чтобы не достаться следующему за этим компьютером. */
export async function endSession() {
  const jar = await cookies();
  jar.delete(SESSION);
  jar.delete(CART);
}

export async function createCart(): Promise<string> {
  const res = await call<Cart>("/api/v1/carts", { method: "POST" });
  if (!res.ok) throw new Error(`API create cart: HTTP ${res.status}`);
  (await cookies()).set(CART, res.data.id, { ...(await cookieOptions()), maxAge: 60 * 60 * 24 * 30 });
  return res.data.id;
}

/** Только внутренние пути: иначе ссылка на вход уведёт на чужой сайт. */
export function safeNext(value: unknown, fallback = "/account") {
  return typeof value === "string" && /^\/(?![/\\])[\w\-./?=&%]*$/.test(value) ? value : fallback;
}
