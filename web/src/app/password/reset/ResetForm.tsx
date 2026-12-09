"use client";

import { useActionState } from "react";
import { resetPassword } from "@/app/member-actions";
import styles from "@/components/forms.module.css";

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword.bind(null, token), { ok: false, message: "" });
  return (
    <form action={action} className={styles.card}>
      <h1>Новый пароль</h1>
      <input type="password" name="password" required minLength={8} maxLength={128} autoComplete="new-password" aria-label="Новый пароль" placeholder="Новый пароль" />
      <p className={styles.error} role="alert">
        {state.message}
      </p>
      <button type="submit" className="btn" disabled={pending}>
        Сохранить пароль
      </button>
    </form>
  );
}
