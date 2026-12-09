"use client";

import { useActionState } from "react";
import { payStub } from "@/app/shop-actions";
import styles from "./forms.module.css";

const methods = [
  { value: "card_ru", label: "Российская карта" },
  { value: "card_foreign", label: "Зарубежная карта" },
  { value: "split", label: "Яндекс Сплит" },
  { value: "dolyame", label: "Долями" },
];

export function PayForm({ orderId, total }: { orderId: string; total: string }) {
  const [state, action, pending] = useActionState(payStub.bind(null, orderId), { error: "" });
  return (
    <form action={action} className={styles.card}>
      <h1>Оплата {total} ₽</h1>
      <p className={styles.switch}>Это заглушка: деньги не списываются, данные карты не спрашиваются.</p>
      {methods.map((method, i) => (
        <label key={method.value} className={styles.check}>
          <input type="radio" name="method" value={method.value} defaultChecked={i === 0} />
          {method.label}
        </label>
      ))}
      <p className={styles.error} role="alert">
        {state.error}
      </p>
      <button type="submit" name="outcome" value="success" className="btn" disabled={pending}>
        Оплата прошла
      </button>
      <button type="submit" name="outcome" value="decline" className="btn" disabled={pending} style={{ background: "#eee" }}>
        Банк отклонил
      </button>
    </form>
  );
}
