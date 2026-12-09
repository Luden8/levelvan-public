import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Article } from "@/lib/lesson/Article";
import { renderLesson } from "@/lib/lesson/render";
import type { Author, Lesson } from "@/lib/lesson/types";
import { call } from "@/lib/session";
import { localMedia } from "@/lib/lesson/media";
import { lessonPath } from "@/lib/lesson/path";
// порядок как у них: сначала общие правила, потом стили статьи
import "@/lib/lesson/base.css";
import "@/lib/lesson/article.css";

type Params = { params: Promise<{ series: string; part: string }> };

const load = cache(async (series: string, part: string) => {
  const res = await call<{ lesson: Lesson; author: Author | null }>(`/api/v1/articles/${lessonPath(series, part)}`);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`lesson ${series}/${part}: HTTP ${res.status}`);
  return res.data;
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { series, part } = await params;
  const { lesson } = await load(series, part);
  return { title: lesson.title, description: lesson.leadHtml.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() || undefined };
}

export default async function LessonPage({ params }: Params) {
  const { series, part } = await params;
  const { lesson, author } = await load(series, part);
  return <Article html={localMedia(renderLesson(lesson, author))} />;
}
