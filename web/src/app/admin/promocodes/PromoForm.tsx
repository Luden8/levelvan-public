"use client";

import { useState } from "react";
import { savePromocode } from "@/app/admin-actions";
import { toMoscowDay } from "@/lib/day";
import styles from "../admin.module.css";
import { SaveBar } from "../SaveBar";
import { useSave } from "../useSave";

export type Promocode = {
  code: string;
  kind: "percent" | "amount";
  value: number;
  expiresAt: string | null;
  maxUses: number;
  firstOrderOnly: boolean;
  active: boolean;
  uses: number;
};

export function PromoForm({ promo }: { promo?: Promocode }) {
  const { state, pending, dirty, touch, onSubmit } = useSave(savePromocode);
  const [kind, setKind] = useState(promo?.kind ?? "percent");
  return (
    <form className={styles.form} onSubmit={onSubmit} onChange={touch} aria-label={promo ? promo.code : "Новый промокод"}>
      <fieldset>
        <legend>{promo ? `${promo.code} · оплачено заказов: ${promo.uses}` : "Новый промокод"}</legend>
        <label>
          Код
          <input name="code" defaultValue={promo?.code} readOnly={!!promo} required maxLength={32} autoCapitalize="characters" />
        </label>
        <label>
          Вид скидки
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as Promocode["kind"])}>
            <option value="percent">проценты</option>
            <option value="amount">сумма в рублях</option>
          </select>
        </label>
        <label>
          {kind === "percent" ? "Процент" : "Рублей"}
          <input name="value" type="number" min={1} required defaultValue={promo ? (promo.kind === "amount" ? promo.value / 100 : promo.value) : ""} />
        </label>
        <label>
          Действует по (пусто — без срока)
          <input name="expires" type="date" defaultValue={toMoscowDay(promo?.expiresAt ?? null)} />
        </label>
        <label>
          Сколько раз можно оплатить (0 — без ограничения)
          <input name="maxUses" type="number" min={0} defaultValue={promo?.maxUses ?? 0} />
        </label>
        <label className={styles.check}>
          <input type="checkbox" name="firstOrderOnly" defaultChecked={promo?.firstOrderOnly} />
          Только на первый заказ
        </label>
        <label className={styles.check}>
          <input type="checkbox" name="active" defaultChecked={promo?.active ?? true} />
          Включён
        </label>
        <SaveBar state={state} pending={pending} dirty={dirty} />
      </fieldset>
    </form>
  );
}
