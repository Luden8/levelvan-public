"use client";

import { useActionState } from "react";
import { upgradeTariff } from "@/app/member-actions";
import type { Tariff } from "@/lib/api";
import { rubles } from "@/lib/format";
import styles from "./lessons.module.css";

export function Upgrade({ slug, tariffs }: { slug: string; tariffs: Tariff[] }) {
  const [state, action, pending] = useActionState(upgradeTariff.bind(null, slug), { ok: false, message: "" });
  return (
    <section className={styles.extra}>
      <h2>Повысить тариф</h2>
      <form action={action}>
        {tariffs.map((t) => (
          <button key={t.code} type="submit" name="tariffCode" value={t.code} className="btn" disabled={pending}>
            «{t.name}»{t.period === -1 ? " навсегда" : t.period > 0 ? ` на ${t.period} мес.` : ""} — доплата {rubles(t.price.amount)} ₽
          </button>
        ))}
        <p role="alert">{state.message}</p>
      </form>
    </section>
  );
}
