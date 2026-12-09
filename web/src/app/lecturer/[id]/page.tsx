/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { cache } from "react";
import { AllReviews } from "@/components/course/AllReviews";
import { Stars } from "@/components/course/Stars";
import { CourseGrid } from "@/components/CourseCard";
import { getLecturer } from "@/lib/api";
import { rating } from "@/lib/format";
import styles from "./lecturer.module.css";

const load = cache(getLecturer);

export async function generateMetadata({ params }: PageProps<"/lecturer/[id]">): Promise<Metadata> {
  const lecturer = await load((await params).id);
  return lecturer ? { title: lecturer.name, description: lecturer.bio } : {};
}

export default async function LecturerRoute({ params }: PageProps<"/lecturer/[id]">) {
  const lecturer = await load((await params).id);
  // Как на действующем сайте: адрес снятого лектора ведёт на список (такие ссылки
  // стоят в уроках и в поиске).
  if (!lecturer) permanentRedirect("/lecturers");
  const summary = lecturer.summary.replace(lecturer.headline, "").trim() || (lecturer.headline ? "" : lecturer.bio);

  return (
    <>
      <section className={styles.info}>
        {lecturer.photo && <img src={lecturer.photo} alt="" width={200} height={200} />}
        <p className={styles.topic} style={{ color: lecturer.color }}>
          {lecturer.title}
        </p>
        <h1>{lecturer.name}</h1>
        <dl>
          {lecturer.rating > 0 && (
            <div>
              <dt>Рейтинг</dt>
              <dd>
                {rating(lecturer.rating)} <Stars value={Math.round(lecturer.rating)} />
              </dd>
            </div>
          )}
          {lecturer.lecturesCount > 0 && (
            <div>
              <dt>Лекций</dt>
              <dd>{lecturer.lecturesCount}</dd>
            </div>
          )}
          {lecturer.reviewsCount > 0 && (
            <div>
              <dt>Отзывов</dt>
              <dd>{lecturer.reviewsCount}</dd>
            </div>
          )}
        </dl>
        {lecturer.headline && <p className={styles.headline}>{lecturer.headline}</p>}
        <p className={styles.summary}>{summary}</p>
        {lecturer.reviews.length > 0 && <a href="#reviews">Отзывы</a>}
      </section>

      {lecturer.quote && (
        <blockquote className={styles.quote}>
          {lecturer.photo && <img src={lecturer.photo} alt="" width={50} height={50} />}
          <p>{lecturer.quote}</p>
        </blockquote>
      )}
      {lecturer.about && <div className={styles.about} dangerouslySetInnerHTML={{ __html: lecturer.about }} />}

      {[
        { title: "Курсы этого лектора", items: lecturer.courses },
        { title: "Лекции", items: lecturer.recordings },
      ].map(
        (group) =>
          group.items.length > 0 && (
            <section key={group.title} className="section">
              <div className="container">
                <h2 className="section-title">{group.title}</h2>
                <CourseGrid courses={group.items} />
              </div>
            </section>
          ),
      )}

      <AllReviews reviews={lecturer.reviews} title="Отзывы о лекторе" />
    </>
  );
}
