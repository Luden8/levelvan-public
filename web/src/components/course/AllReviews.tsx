"use client";

import { useState } from "react";
import type { Review } from "@/lib/api";
import { date } from "@/lib/format";
import { Stars } from "./Stars";
import styles from "./AllReviews.module.css";

const page = 7;

export function AllReviews({ reviews, title = "Все отзывы" }: { reviews: Review[]; title?: string }) {
  const [sort, setSort] = useState<"date" | "stars">("date");
  const [shown, setShown] = useState(page);
  if (reviews.length === 0) return null;
  const sorted = [...reviews].sort((a, b) => (sort === "stars" ? b.stars - a.stars : (b.date ?? "").localeCompare(a.date ?? "")));
  const year = new Intl.DateTimeFormat("ru-RU", { year: "numeric" });

  return (
    <section id="reviews" className={styles.reviews}>
      <h2>{title}</h2>
      <p className={styles.sort}>
        Сортировать по
        <button type="button" aria-pressed={sort === "date"} onClick={() => setSort("date")}>
          новизне
        </button>
        <button type="button" aria-pressed={sort === "stars"} onClick={() => setSort("stars")}>
          рейтингу
        </button>
      </p>
      <ul>
        {sorted.slice(0, shown).map((review, i) => (
          <li key={i}>
            {review.lecture && <p className={styles.lecture}>Лекция «{review.lecture}»</p>}
            <div>
              <Stars value={review.stars} />
              <p>{review.author}</p>
              {review.date && (
                <p>
                  {date(review.date)} {year.format(new Date(review.date))}
                </p>
              )}
            </div>
            <p className={styles.text}>{review.text}</p>
          </li>
        ))}
      </ul>
      {shown < sorted.length && (
        <button type="button" className={styles.more} onClick={() => setShown(shown + page)}>
          Посмотреть больше отзывов
        </button>
      )}
    </section>
  );
}
