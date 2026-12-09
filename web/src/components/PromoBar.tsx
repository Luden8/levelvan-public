"use client";

import { useState } from "react";
import type { Promo } from "@/lib/api";
import styles from "./PromoBar.module.css";

const labels = ["1 курс", "2 курса", "3 курса и больше"];

/** Плашка распродажи внизу экрана; подсвечивает ступень по числу курсов в корзине. */
export function PromoBar({ promo, courses }: { promo: Promo; courses: number }) {
  const [info, setInfo] = useState(false);
  if (promo.tiers.length === 0) return null;
  const step = Math.min(Math.max(courses, 1), promo.tiers.length) - 1;
  return (
    <>
      {/* место под плашкой, чтобы она не закрывала подвал */}
      <div className={styles.spacer} />
      <aside className={styles.bar}>
        <p className={styles.title}>⚡ {promo.title} ⚡</p>
        <ul>
          {promo.tiers.map((percent, i) => (
            <li key={labels[i]} aria-current={i === step ? "step" : undefined} title={labels[i]}>
              −{percent}%{i === promo.tiers.length - 1 && " 🔥"}
            </li>
          ))}
        </ul>
        <button type="button" aria-label="Условия скидок" aria-expanded={info} onClick={() => setInfo(!info)}>
          i
        </button>
        {info && (
          <div className={styles.info} role="status">
            <b>Скидка зависит от того, сколько курсов вы покупаете:</b>
            {promo.tiers.map((percent, i) => (
              <p key={labels[i]}>
                {labels[i]}: −{percent}%
              </p>
            ))}
          </div>
        )}
      </aside>
    </>
  );
}
