"use client";

import { useState } from "react";
import { savePromo } from "@/app/admin-actions";
import type { Promo } from "@/lib/api";
import { SaveBar } from "../SaveBar";
import { useSave } from "../useSave";
import styles from "../admin.module.css";

const labels = ["За один курс, %", "За два курса, %", "За три и больше, %"];

export function Editor({ promo }: { promo: Promo }) {
  const form = useSave(savePromo);
  const [enabled, setEnabled] = useState(promo.tiers.length > 0);
  return (
    <form className={styles.form} onSubmit={form.onSubmit} onChange={form.touch}>
      <label className={styles.check}>
        <input type="checkbox" name="enabled" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        Акция идёт
      </label>
      <label>
        Название на плашке
        <input name="title" defaultValue={promo.title} required={enabled} maxLength={100} />
      </label>
      <label>
        Подзаголовок
        <input name="subtitle" defaultValue={promo.subtitle} maxLength={200} />
      </label>
      <fieldset disabled={!enabled}>
        <legend>Скидки</legend>
        {labels.map((label, i) => (
          <label key={label}>
            {label}
            <input type="number" name={`tier${i}`} defaultValue={promo.tiers[i] ?? 0} required min={0} max={99} step={1} />
          </label>
        ))}
      </fieldset>
      <p className={styles.hint}>
        Скидка за один курс стоит на карточках и действует на записи лекций. Картинка-баннер на главной отсюда не меняется.
      </p>
      <SaveBar {...form} />
    </form>
  );
}
