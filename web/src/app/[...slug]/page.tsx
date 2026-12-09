import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { LegacyPage } from "@/components/legacy/LegacyPage";
import { PracticumReviews } from "@/components/PracticumReviews";
import { readContent } from "@/lib/content";

const load = cache(readContent);
const url = async (params: Promise<{ slug: string[] }>) => (await params).slug.join("/");

export async function generateMetadata({ params }: PageProps<"/[...slug]">): Promise<Metadata> {
  const content = await load(await url(params));
  return content?.title ? { title: { absolute: content.title } } : {};
}

/** Всё, у чего нет своей страницы, ищется среди перенесённого контента. */
export default async function ContentRoute({ params }: PageProps<"/[...slug]">) {
  const path = await url(params);
  const content = await load(path);
  if (!content) notFound();
  const practicum = /^edu\/([a-z-]+)$/.exec(path)?.[1];
  return (
    <>
      <LegacyPage content={content} />
      {practicum && <PracticumReviews slug={practicum} />}
    </>
  );
}
