import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { getCourses } from "@/lib/api";
import { lessonPath } from "@/lib/lesson/path";
import type { Author, Lesson } from "@/lib/lesson/types";
import { call, must } from "@/lib/session";
import "@/lib/lesson/base.css";
import "@/lib/lesson/article.css";
import { Editor } from "./Editor";

type Params = { params: Promise<{ series: string; part: string }> };

export default async function AdminLessonPage({ params }: Params) {
  await requireAdmin("/admin/lessons");
  const { series, part } = await params;
  const [res, authors, courses] = await Promise.all([
    call<{ lesson: Lesson }>(`/api/v1/admin/articles/${lessonPath(series, part)}`),
    must<{ items: Author[] }>("/api/v1/admin/article-authors"),
    getCourses({}),
  ]);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`lesson ${series}/${part}: HTTP ${res.status}`);

  return (
    <>
      <p>
        <Link href="/admin/lessons">← Все уроки</Link>
      </p>
      <h1>{res.data.lesson.title}</h1>
      <Editor
        series={series}
        part={part}
        initial={res.data.lesson}
        authors={authors.items}
        courses={courses.items
          .filter((c) => c.kind === "course")
          .map((c) => ({ path: c.path, title: c.title, lessons: c.lessonsCount }))}
      />
    </>
  );
}
