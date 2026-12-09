"use client";

import { useState } from "react";
import type { Category } from "@/lib/api";
import styles from "./BeltFilter.module.css";

/** Оставляет на странице подборки выбранной темы; сами подборки отрисованы сервером. */
export function BeltFilter({ categories, children }: { categories: Category[]; children: React.ReactNode }) {
  const [active, setActive] = useState("");
  const chips = (
    <div className={`container ${styles.chips}`} role="group" aria-label="Мне интересны">
      {[{ slug: "", name: "все направления" }, ...categories].map((c) => (
        <button key={c.slug} type="button" aria-pressed={active === c.slug} onClick={() => setActive(c.slug)}>
          {c.name}
        </button>
      ))}
    </div>
  );
  return (
    <div data-filtered={active || undefined}>
      <div className={`container ${styles.head}`}>
        <h2>Выберем обучение прямо сейчас?</h2>
        <p>Мне интересны</p>
      </div>
      {chips}
      {active && <style>{`[data-filtered] [data-belt]:not([data-belt="${active}"]) { display: none; }`}</style>}
      {children}
      {chips}
    </div>
  );
}
