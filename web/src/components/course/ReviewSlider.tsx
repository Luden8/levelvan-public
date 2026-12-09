"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import type { Lecturer, Review } from "@/lib/api";
import { Stars } from "./Stars";
import styles from "./ReviewSlider.module.css";

export function ReviewSlider({ reviews, lecturer }: { reviews: Review[]; lecturer: Lecturer }) {
  const track = useRef<HTMLUListElement>(null);
  const [progress, setProgress] = useState(0.5);
  const [open, setOpen] = useState<number | null>(null);
  if (reviews.length === 0) return null;
  const move = (direction: number) => track.current?.scrollBy({ left: direction * 570, behavior: "smooth" });
  const onScroll = () => {
    const el = track.current;
    if (el) setProgress((el.scrollLeft + el.clientWidth) / el.scrollWidth);
  };

  return (
    <section className={styles.slider} aria-label="Что говорят о лекторе">
      <div className={styles.head}>
        <h2>
          Что говорят
          <br />о лекторе {lecturer.photo && <img src={lecturer.photo} alt={lecturer.name} width={44} height={44} />}
        </h2>
        <dl>
          <div>
            <dt>рейтинг лектора</dt>
            <dd>
              {lecturer.rating.toLocaleString("ru-RU")} <Stars value={Math.round(lecturer.rating)} />
            </dd>
          </div>
          <div>
            <dt>отзывов</dt>
            <dd>{lecturer.reviewsCount}</dd>
          </div>
          {lecturer.lecturesCount > 0 && (
            <div>
              <dt>лекций</dt>
              <dd>{lecturer.lecturesCount}</dd>
            </div>
          )}
        </dl>
        <p className={styles.arrows}>
          <button type="button" aria-label="Предыдущие отзывы" onClick={() => move(-1)}>
            ‹
          </button>
          <button type="button" aria-label="Следующие отзывы" onClick={() => move(1)}>
            ›
          </button>
        </p>
      </div>
      <ul ref={track} onScroll={onScroll}>
        {reviews.map((review, i) => (
          <li key={i}>
            <div className={styles.message}>
              <Stars value={review.stars} />
              <p className={open === i ? undefined : styles.clamp}>{review.text}</p>
              <button type="button" onClick={() => setOpen(open === i ? null : i)}>
                {open === i ? "Свернуть" : "Читать полностью"}
              </button>
            </div>
            <p className={styles.author}>
              {review.author}
              {review.lecture && ` о лекции «${review.lecture}»`}
            </p>
          </li>
        ))}
      </ul>
      <div className={styles.bar}>
        <span style={{ width: `${Math.min(progress, 1) * 100}%` }} />
      </div>
      <p className={styles.hint}>Вы можете оставить отзыв в личном кабинете курса</p>
    </section>
  );
}
