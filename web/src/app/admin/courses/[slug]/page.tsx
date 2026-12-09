import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin, toMoscowInput, type CourseForm } from "@/lib/admin";
import { call } from "@/lib/session";
import { Editor } from "./Editor";

export default async function AdminCoursePage({ params }: PageProps<"/admin/courses/[slug]">) {
  const { slug } = await params;
  await requireAdmin(`/admin/courses/${slug}`);
  const res = await call<CourseForm>(`/api/v1/admin/courses/${encodeURIComponent(slug)}`);
  if (!res.ok) {
    if (res.status === 404) notFound();
    throw new Error(`API admin course: HTTP ${res.status}`);
  }
  const course = res.data;
  return (
    <>
      <h1>{course.title}</h1>
      <p>
        <Link href={course.path} target="_blank">
          Открыть на сайте ↗
        </Link>
        {" · "}
        <Link href={`/admin/builder/${course.slug}`}>Конструктор страницы (черновик)</Link>
      </p>
      <Editor key={course.slug} course={course} startsAt={toMoscowInput(course.startsAt)} />
    </>
  );
}
