"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useActionState } from "react";
import { addBundle } from "@/app/shop-actions";
import type { CourseCard, Promo } from "@/lib/api";
import { rubles } from "@/lib/format";
import styles from "./Bundle.module.css";

export function Bundle({ courses, promo }: { courses: CourseCard[]; promo: Promo }) {
  const [state, action, pending] = useActionState(addBundle, { error: "" });
  const percent = promo.tiers.at(-1);
  if (courses.length < 3 || !percent) return null;
  const base = courses.reduce((sum, c) => sum + c.price.baseAmount, 0);
  const total = courses.reduce((sum, c) => sum + Math.floor((c.price.baseAmount * (100 - percent)) / 10000) * 100, 0);

  return (
    <section className={styles.bundle}>
      <div>
        <h2>Купите три курса с суперскидкой −{percent}%</h2>
        <ol>
          {courses.map((course, i) => (
            <li key={course.slug}>
              <Link href={course.path}>
                <span>Курс №{i + 1}</span>
                {course.image && <img src={course.image} alt="" loading="lazy" />}
                <b>{course.title}</b>
              </Link>
            </li>
          ))}
        </ol>
        <p className={styles.old}>
          <s>{rubles(base)}</s>
          <span>—{percent}%</span>
        </p>
        <strong>{rubles(total)} ₽</strong>
        <form action={action}>
          {courses.map((course) => (
            <input key={course.slug} type="hidden" name="item" value={`${course.slug}:${course.tariffCode}`} />
          ))}
          <button type="submit" disabled={pending}>
            Добавить в корзину
          </button>
          <small>
            Принимаем российские
            <br />и зарубежные карты
          </small>
        </form>
        <p role="status">{state.error}</p>
      </div>
    </section>
  );
}
