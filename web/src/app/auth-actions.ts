"use server";

import { redirect } from "next/navigation";
import { call, endSession, safeNext, startSession } from "@/lib/session";

export type AuthState = { error: string; values: Record<string, string> };

const messages: Record<string, string> = {
  bad_credentials: "Неверная почта или пароль.",
  too_many_attempts: "Слишком много попыток. Подождите 15 минут.",
  email_taken: "Такая почта уже зарегистрирована. Войдите.",
  invalid_name: "Укажите имя: от 2 до 100 символов.",
  invalid_email: "Проверьте адрес почты.",
  invalid_phone: "Проверьте номер телефона.",
  invalid_password: "Пароль должен быть от 8 до 128 символов.",
  invalid_consent: "Без согласия с офертой и обработкой данных регистрация невозможна.",
};

type Auth = { token: string; expiresAt: string };

async function authenticate(path: string, body: unknown, remember: boolean, form: FormData, keep: string[]): Promise<AuthState> {
  const res = await call<Auth>(path, { method: "POST", body });
  if (!res.ok) {
    // Пароль обратно в форму не возвращаем.
    const values = Object.fromEntries(keep.map((name) => [name, String(form.get(name) ?? "")]));
    return { error: messages[res.code] ?? "Не получилось, попробуйте позже.", values };
  }
  await startSession(res.data.token, res.data.expiresAt, remember);
  if (form.get("subscribe") === "on") {
    // Неудачная подписка не должна отменять регистрацию.
    await call("/api/v1/subscriptions", { method: "POST", body: { email: form.get("email") } }).catch(() => null);
  }
  redirect(safeNext(form.get("next")));
}

export async function login(_: AuthState, form: FormData) {
  const remember = form.get("remember") === "on";
  const body = { email: form.get("email"), password: form.get("password"), remember };
  return authenticate("/api/v1/auth/login", body, remember, form, ["email"]);
}

export async function register(_: AuthState, form: FormData) {
  const body = {
    name: form.get("name"),
    email: form.get("email"),
    phone: form.get("phone"),
    password: form.get("password"),
    acceptTerms: form.get("acceptTerms") === "on",
    acceptDataProcessing: form.get("acceptDataProcessing") === "on",
  };
  return authenticate("/api/v1/auth/register", body, true, form, ["name", "email", "phone"]);
}

export async function logout() {
  await call("/api/v1/auth/logout", { method: "POST" });
  await endSession();
  redirect("/");
}
