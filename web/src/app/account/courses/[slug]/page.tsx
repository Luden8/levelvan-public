import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyLink } from "@/components/CopyLink";
import { CourseGrid } from "@/components/CourseCard";
import { Player } from "@/components/Player";
import { ReviewForm } from "@/components/ReviewForm";
import type { CourseCard, MemberReview, MyCourseDetail, Rewards, Tariff } from "@/lib/api";
import { date } from "@/lib/format";
import { call, must, requireUser } from "@/lib/session";
import { Upgrade } from "./Extras";
import styles from "./lessons.module.css";

export const metadata: Metadata = { title: "Мой курс" };

export default async function MyCoursePage({ params, searchParams }: PageProps<"/account/courses/[slug]">) {
  const { slug } = await params;
  await requireUser(`/account/courses/${slug}`);
  const res = await call<MyCourseDetail>(`/api/v1/me/courses/${encodeURIComponent(slug)}`);
  if (!res.ok) {
    if (res.status === 404) notFound();
    throw new Error(`API my course: HTTP ${res.status}`);
  }
  const { course, lessons, completed, tariffName, lecturerName } = res.data;

  // Из адреса берём только открытую лекцию; иначе первую непросмотренную.
  const wanted = Number((await searchParams).lesson);
  const open = lessons.filter((l) => !l.locked);
  const current = open.find((l) => l.number === wanted) ?? open.find((l) => !l.completed) ?? open[0];

  const subject = `course:${course.slug}`;
  const [reviews, upgrades, rewards, recommended] = await Promise.all([
    must<{ items: MemberReview[] }>(`/api/v1/me/reviews?subject=${encodeURIComponent(subject)}`),
    must<{ items: Tariff[] }>(`/api/v1/me/courses/${encodeURIComponent(course.slug)}/upgrades`),
    must<Rewards>("/api/v1/me/rewards"),
    must<{ items: CourseCard[] }>("/api/v1/me/recommendations"),
  ]);
  const mine = (lecture: number) => reviews.items.find((r) => r.lecture === lecture);

  return (
    <section className={`container ${styles.page}`}>
      <p className={styles.back}>
        <Link href="/account">← Мои курсы</Link>
      </p>
      <h1>{course.title}</h1>
      <p className={styles.meta}>
        {lecturerName} · тариф «{tariffName}» · просмотрено {completed} из {lessons.length}
      </p>

      <div className={styles.layout}>
        <div>
          {current ? (
            <>
              <h2>
                {current.number}. {current.title}
              </h2>
              <Player
                key={current.number}
                slug={course.slug}
                lesson={current.number}
                duration={current.durationSec}
                startAt={current.positionSec}
                completed={current.completed}
              />
              <p>{current.summary}</p>
              <ReviewForm key={current.number} subject={subject} lecture={current.number} title="Оцените лекцию" mine={mine(current.number)} />
            </>
          ) : (
            <p className={styles.waiting}>
              Курс ещё не начался. Первая лекция откроется {lessons[0]?.opensAt && date(lessons[0].opensAt)}.
            </p>
          )}
        </div>

        <ol className={styles.lessons}>
          {lessons.map((lesson) => (
            <li key={lesson.number}>
              {lesson.locked ? (
                <span className={styles.locked}>
                  <b>
                    {lesson.number}. {lesson.title}
                  </b>
                  <small>Откроется {lesson.opensAt && date(lesson.opensAt)}</small>
                </span>
              ) : (
                <Link href={`/account/courses/${course.slug}?lesson=${lesson.number}`} aria-current={lesson.number === current?.number ? "true" : undefined}>
                  <b>
                    {lesson.number}. {lesson.title}
                  </b>
                  <small>{lesson.completed ? "✓ просмотрено" : lesson.positionSec > 0 ? "начата" : "не смотрели"}</small>
                </Link>
              )}
            </li>
          ))}
        </ol>
      </div>

      {open.length > 0 && <ReviewForm subject={subject} lecture={0} title="Ваш отзыв о курсе" mine={mine(0)} />}
      {upgrades.items.length > 0 && <Upgrade slug={course.slug} tariffs={upgrades.items} />}

      <section className={styles.extra}>
        <h2>Пригласить друга</h2>
        <p>Друг получит скидку 700 ₽ на этот курс, а вы — 700 ₽ на следующие покупки.</p>
        <CopyLink path={`${course.path}?friend=${rewards.friendCode}`} />
      </section>

      {recommended.items.length > 0 && (
        <section className={styles.extra}>
          <h2>Рекомендации для дальнейшего изучения</h2>
          <CourseGrid courses={recommended.items.slice(0, 4)} />
        </section>
      )}
    </section>
  );
}
