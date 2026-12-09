"use client";

import { useActionState, useState } from "react";
import { saveReview } from "@/app/member-actions";
import type { MemberReview } from "@/lib/api";
import styles from "./ReviewForm.module.css";

/** Сначала звёзды, потом текст; низкую оценку по умолчанию не публикуют. */
export function ReviewForm({ subject, lecture, title, mine }: { subject: string; lecture: number; title: string; mine?: MemberReview }) {
  const [state, action, pending] = useActionState(saveReview.bind(null, subject, lecture), { ok: false, message: "" });
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [hide, setHide] = useState(mine?.private ?? false);
  const [text, setText] = useState(mine?.text ?? "");

  return (
    <form action={action} className={styles.form} aria-label={title}>
      <h3>{title}</h3>
      <input type="hidden" name="rating" value={rating} />
      <div className={styles.stars} role="radiogroup" aria-label="Оценка">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === rating}
            aria-label={`${n} из 5`}
            data-on={n <= rating || undefined}
            onClick={() => {
              setRating(n);
              if (!mine) setHide(n <= 3);
            }}
          >
            ★
          </button>
        ))}
      </div>
      {rating > 0 && (
        <>
          <textarea name="text" rows={4} maxLength={3000} aria-label="Текст отзыва" placeholder="Если вы готовы описать ваши впечатления…" value={text} onChange={(e) => setText(e.target.value)} />
          <label>
            <input type="checkbox" name="private" checked={hide} onChange={(e) => setHide(e.target.checked)} />
            не публиковать отзыв (отзыв будет отправлен сотрудникам Level One)
          </label>
          <button type="submit" className="btn" disabled={pending}>
            Отправить отзыв
          </button>
        </>
      )}
      <p role="status">{state.message}</p>
    </form>
  );
}
