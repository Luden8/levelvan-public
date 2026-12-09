import { notFound } from "next/navigation";
import { cache } from "react";
import { AddToCart } from "@/components/CartForms";
import { CourseGrid } from "@/components/CourseCard";
import { Cover } from "@/components/Cover";
import { PriceTag } from "@/components/PriceTag";
import { brand } from "@/config/brand";
import { getCourse } from "@/lib/api";
import { cardLabel, date, plural, rating } from "@/lib/format";
import styles from "./ProductPage.module.css";

export const loadCourse = cache(getCourse);

export async function ProductPage({ slug }: { slug: string }) {
  const course = await loadCourse(slug);
  if (!course) notFound();
  const recording = course.kind === "recording";
  const hours = (course.lessons[0]?.durationMin ?? 120) / 60;

  return (
    <>
      <section className={styles.hero}>
        <Cover course={course} className={styles.heroArt} />
        <div className={`container ${styles.heroInner}`}>
          <p className={styles.eyebrow}>
            {recording ? "Запись лекции" : "Курс"} {brand.name} · {course.category.name}
          </p>
          <h1>{course.title}</h1>
          {course.subtitle && <p className={styles.subtitle}>{course.subtitle}</p>}
          <p className={styles.start}>{cardLabel(course)}</p>
          <a href="#buy" className="btn">
            {recording ? "Купить запись" : "Записаться на курс"}
          </a>
        </div>
      </section>

      <ul className={styles.facts}>
        <li>
          {plural(course.lessonsCount, "лекция", "лекции", "лекций")} по {hours.toLocaleString("ru-RU")} часа
        </li>
        {course.rating > 0 && course.ratingsCount > 0 && (
          <li>
            {rating(course.rating)} из 5 на основе {plural(course.ratingsCount, "оценки", "оценок", "оценок")}
          </li>
        )}
        <li>{course.category.name}</li>
      </ul>

      {course.description && (
        <section className={styles.lead}>
          <p className="container">{course.description}</p>
        </section>
      )}

      {course.blocks.map((block, i) => (
        <section key={block.heading} className={i % 2 === 0 ? styles.dark : styles.light}>
          <div className={`container ${styles.narrow}`}>
            <h2>{block.heading}</h2>
            <p>{block.text}</p>
          </div>
        </section>
      ))}

      <section className={styles.light}>
        <div className={`container ${styles.narrow}`}>
          <h2>Программа курса</h2>
          <ol className={styles.program}>
            {course.lessons.map((lesson, i) => (
              <li key={i}>
                <details>
                  <summary>
                    <span className={styles.number}>{i + 1}.</span> {lesson.title}
                  </summary>
                  <p>{lesson.summary || `Длительность: ${lesson.durationMin} минут.`}</p>
                </details>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {course.lecturer && (
        <section className={styles.dark}>
          <div className={`container ${styles.expert}`}>
            <span className={styles.avatar} aria-hidden="true">
              {course.lecturer.name
                .split(" ")
                .map((word) => word[0])
                .join("")}
            </span>
            <div>
              <p className={styles.eyebrow}>Эксперт курса</p>
              <h2>{course.lecturer.name}</h2>
              <p>{[course.lecturer.title, course.lecturer.bio].filter(Boolean).join(". ")}</p>
            </div>
          </div>
        </section>
      )}

      <section id="buy" className={`${styles.dark} ${styles.buy}`}>
        <div className="container">
          <h2 className={styles.center}>{recording ? "Купить запись" : "Записаться на курс"}</h2>
          <div className={styles.tariffs}>
            {course.tariffs.map((tariff) => (
              <article key={tariff.code} className={tariff.popular ? styles.popular : undefined}>
                {tariff.popular && <p className={styles.popularLabel}>Популярный выбор</p>}
                <h3>{tariff.name}</h3>
                <ul>
                  {tariff.features.map((feature) => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
                <PriceTag price={tariff.price} large />
                <AddToCart courseSlug={course.slug} tariffCode={tariff.code} />
              </article>
            ))}
          </div>
        </div>
      </section>

      {!recording && course.faq.length > 0 && (
        <section className={styles.light}>
          <div className={`container ${styles.narrow}`}>
            <h2>Вопросы и ответы</h2>
            <div className={styles.faq}>
              {course.faq.map((item) => (
                <details key={item.question}>
                  <summary>{item.question}</summary>
                  <p>{item.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {course.reviews.length > 0 && (
        <section className={styles.light}>
          <div className={`container ${styles.narrow}`}>
            <h2>Отзывы</h2>
            <ul className={styles.reviews}>
              {course.reviews.map((review) => (
                <li key={`${review.author}-${review.date}`}>
                  <div>
                    <p className={styles.stars} aria-label={`Оценка ${review.stars} из 5`}>
                      {"★".repeat(review.stars)}
                      <span>{"★".repeat(5 - review.stars)}</span>
                    </p>
                    <p className={styles.author}>{review.author}</p>
                    {review.date && <p className={styles.author}>{date(review.date)}</p>}
                  </div>
                  <p>{review.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="section">
        <div className="container">
          <h2 className="section-title">Вам может понравиться</h2>
          <CourseGrid courses={course.related} />
        </div>
      </section>
    </>
  );
}
