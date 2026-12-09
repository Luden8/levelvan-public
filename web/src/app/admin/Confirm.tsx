"use client";

import { useState, useTransition } from "react";
import type { SaveState } from "@/app/admin-actions";
import styles from "./admin.module.css";

/** Кнопка действия; с `ask` требует второго нажатия: окна браузера не используем. */
export function ActionButton({ label, ask, run }: { label: string; ask?: string; run: () => Promise<SaveState> }) {
  const [armed, setArmed] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  return (
    <span className={styles.actions}>
      <button
        type="button"
        disabled={pending}
        onBlur={() => setArmed(false)}
        onClick={() => {
          if (ask && !armed) return setArmed(true);
          setArmed(false);
          start(async () => {
            const result = await run();
            setMessage(result.ok ? "" : result.message);
          });
        }}
      >
        {armed ? ask : label}
      </button>
      {message && (
        <span role="alert" className={styles.error}>
          {message}
        </span>
      )}
    </span>
  );
}
