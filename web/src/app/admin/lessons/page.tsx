import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { lessonHref } from "@/lib/lesson/path";
import { must } from "@/lib/session";
import styles from "../admin.module.css";
import { CreateForm } from "./CreateForm";

type List = { items: { path: string; title: string; category: string; published: boolean }[]; total: number; pages: number };

export default async function AdminLessonsPage({ searchParams }: PageProps<"/admin/lessons">) {
  await requireAdmin("/admin/lessons");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const page = Math.max(1, Number(params.page) || 1);
  const list = await must<List>(`/api/v1/admin/articles?${new URLSearchParams({ q, page: String(page) })}`);
  const link = (n: number) => `/admin/lessons?${new URLSearchParams({ q, page: String(n) })}`;

  return (
    <>
      <h1>Уроки</h1>
      <form className={styles.search} role="search">
        <input type="search" name="q" defaultValue={q} placeholder="Название, тема или адрес" aria-label="Найти урок" />
        <button type="submit" className="btn">
          Найти
        </button>
      </form>
      <p className={styles.hint}>Найдено: {list.total}</p>
      <ul className={styles.list}>
        {list.items.map((lesson) => (
          <li key={lesson.path}>
            <Link href={`/admin/lessons/${lessonHref(lesson.path)}`}>{lesson.title}</Link>
            <span>{lesson.category}</span>
            <span>{lesson.published ? "" : "черновик"}</span>
          </li>
        ))}
      </ul>
      {list.pages > 1 && (
        <nav className={styles.pages} aria-label="Страницы списка">
          {page > 1 && <Link href={link(page - 1)}>← Назад</Link>}
          <span>
            {page} из {list.pages}
          </span>
          {page < list.pages && <Link href={link(page + 1)}>Дальше →</Link>}
        </nav>
      )}
      <CreateForm />
    </>
  );
}
