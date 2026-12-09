import Link from "next/link";
import type { CourseCard as Course } from "@/lib/api";
import { cardLabel, rubles } from "@/lib/format";
import { CardButtons } from "./CardButtons";
import { Cover } from "./Cover";
import { FavoriteButton } from "./FavoriteButton";
import styles from "./CourseCard.module.css";

/** Тёмной подписи тень не нужна, светлой она держит контраст на пёстрой обложке. */
function titleStyle(color: string) {
  const [r = 255, g = 255, b = 255] = color.match(/\d+/g)?.map(Number) ?? [];
  const light = r + g + b > 380;
  return { color: color || "#fff", textShadow: light ? "1px 1px 2px rgb(0 0 0 / 0.6)" : "none" };
}

export function CourseCard({ course }: { course: Course }) {
  return (
    <article className={styles.card}>
      <Link href={course.path} className={styles.link}>
        <div className={styles.image}>
          <Cover course={course} className={styles.art} />
          <h3 className={styles.title} style={titleStyle(course.titleColor)}>
            {course.title}
          </h3>
        </div>
        <p className={styles.meta}>{cardLabel(course)}</p>
        <div className={styles.price}>
          <span>
            {rubles(course.price.amount)} ₽
            {course.price.discountPercent > 0 && <em>−{course.price.discountPercent}%</em>}
          </span>
          {course.price.discountPercent > 0 && <s>{rubles(course.price.baseAmount)}</s>}
        </div>
      </Link>
      <CardButtons course={course} />
      <FavoriteButton slug={course.slug} title={course.title} />
    </article>
  );
}

export function CourseGrid({ courses }: { courses: Course[] }) {
  return (
    <div className={styles.grid}>
      {courses.map((course) => (
        <CourseCard key={course.slug} course={course} />
      ))}
    </div>
  );
}
