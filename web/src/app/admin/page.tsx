import Link from "next/link";
import { getCourses } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { rubles, statusLabel } from "@/lib/format";
import styles from "./admin.module.css";

export default async function AdminCoursesPage({ searchParams }: PageProps<"/admin">) {
  await requireAdmin("/admin");
  const { q: raw } = await searchParams;
  const q = typeof raw === "string" ? raw : "";
  const { items } = await getCourses({ q });

  return (
    <>
      <h1>Курсы и записи</h1>
      <form className={styles.search} role="search">
        <input type="search" name="q" defaultValue={q} placeholder="Название или тема" aria-label="Найти товар" />
        <button type="submit" className="btn">
          Найти
        </button>
      </form>
      <p className={styles.hint}>Найдено: {items.length}</p>
      <ul className={styles.list}>
        {items.map((course) => (
          <li key={course.slug}>
            <Link href={`/admin/courses/${course.slug}`}>{course.title}</Link>
            <span>{course.kind === "recording" ? "Запись лекции" : statusLabel(course.status, course.startsAt)}</span>
            <span>{rubles(course.price.baseAmount)} ₽</span>
          </li>
        ))}
      </ul>
    </>
  );
}
