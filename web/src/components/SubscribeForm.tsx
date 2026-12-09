"use client";

import { useActionState } from "react";
import { subscribe } from "@/app/actions";
import styles from "./SubscribeForm.module.css";

/** compact — тёмное поле с кнопкой-самолётиком, как в подвале оригинала. */
export function SubscribeForm({ compact = false }: { compact?: boolean }) {
  const [state, action, pending] = useActionState(subscribe, { ok: false, message: "", email: "" });
  return (
    <form action={action} className={`${styles.form} ${compact ? styles.compact : ""}`}>
      <div className={styles.row}>
        <input type="email" name="email" required placeholder="E-mail" aria-label="E-mail" defaultValue={state.email} />
        <button type="submit" className="btn" disabled={pending} aria-label="Подписаться">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {compact ? <img src="/brand/send.svg" alt="" width={18} height={18} /> : "Подписаться"}
        </button>
      </div>
      <p className={styles.message} role="status">
        {state.message}
      </p>
    </form>
  );
}
