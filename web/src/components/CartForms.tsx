"use client";

import Link from "next/link";
import { useActionState } from "react";
import { addToCart, applyPromocode, checkout, removePromocode } from "@/app/shop-actions";
import styles from "./CartForms.module.css";

export function AddToCart({ courseSlug, tariffCode }: { courseSlug: string; tariffCode: string }) {
  const [state, action, pending] = useActionState(addToCart, { error: "" });
  return (
    <form action={action} className={styles.add}>
      <input type="hidden" name="courseSlug" value={courseSlug} />
      <input type="hidden" name="tariffCode" value={tariffCode} />
      <button type="submit" className="btn" disabled={pending}>
        Купить
      </button>
      <p role="status">
        {state.error}
        {state.code === "already_owned" && (
          <>
            {" "}
            <Link href={`/account/courses/${courseSlug}`}>Открыть в кабинете</Link>
          </>
        )}
      </p>
    </form>
  );
}

export function PromocodeForm({ applied }: { applied: string }) {
  const [state, action, pending] = useActionState(applyPromocode, { error: "" });
  if (applied) {
    return (
      <form action={removePromocode} className={styles.applied}>
        <span>
          Промокод <b>{applied}</b> применён
        </span>
        <button type="submit">убрать</button>
      </form>
    );
  }
  return (
    <form action={action} className={styles.promo}>
      <div>
        <input name="code" required placeholder="Промокод" aria-label="Промокод" maxLength={40} />
        <button type="submit" disabled={pending}>
          Применить
        </button>
      </div>
      <p role="alert">{state.error}</p>
    </form>
  );
}

export function CheckoutButton() {
  const [state, action, pending] = useActionState(checkout, { error: "" });
  return (
    <form action={action} className={styles.add}>
      <button type="submit" className="btn" disabled={pending}>
        Перейти к оплате
      </button>
      <p role="alert">{state.error}</p>
    </form>
  );
}
