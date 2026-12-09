"use client";

import Link from "next/link";
import { useActionState } from "react";
import { addToCart } from "@/app/shop-actions";
import type { CourseCard } from "@/lib/api";
import styles from "./CardButtons.module.css";

/** Кнопки, выезжающие под карточкой при наведении. */
export function CardButtons({ course }: { course: CourseCard }) {
  const [state, action, pending] = useActionState(addToCart, { error: "" });
  return (
    <div className={styles.panel} data-card-buttons>
      <form action={action}>
        <input type="hidden" name="courseSlug" value={course.slug} />
        <input type="hidden" name="tariffCode" value={course.tariffCode} />
        <button type="submit" disabled={pending}>
          Добавить в корзину
        </button>
      </form>
      <Link href={course.path}>{course.kind === "recording" ? "О лекции" : "О курсе"}</Link>
      {state.error && <p role="alert">{state.error}</p>}
    </div>
  );
}
