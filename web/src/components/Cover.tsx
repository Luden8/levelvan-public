import type { CourseCard } from "@/lib/api";
import { CoverArt } from "./CoverArt";
import styles from "./Cover.module.css";

/** Обложка товара; без картинки рисуется узор. */
export function Cover({ course, className = "" }: { course: Pick<CourseCard, "image" | "cover">; className?: string }) {
  if (!course.image) return <CoverArt cover={course.cover} className={className} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={course.image} alt="" loading="lazy" className={`${styles.image} ${className}`} />;
}
