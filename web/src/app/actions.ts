"use server";

import { API_URL } from "@/lib/api";

export type SubscribeState = { ok: boolean; message: string; email: string };

export async function subscribe(_: SubscribeState, form: FormData): Promise<SubscribeState> {
  const email = String(form.get("email") ?? "");
  try {
    const res = await fetch(`${API_URL}/api/v1/subscriptions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
      cache: "no-store",
    });
    if (res.ok) {
      return { ok: true, message: res.status === 201 ? "Готово, вы подписаны." : "Вы уже подписаны.", email: "" };
    }
    if (res.status === 422) return { ok: false, message: "Проверьте адрес почты.", email };
  } catch (error) {
    console.error("subscribe failed", error);
  }
  return { ok: false, message: "Не получилось подписаться, попробуйте позже.", email };
}
