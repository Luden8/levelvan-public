// Только для сервера. Что из конструктора сейчас стоит на сайте: хранит это API.
import { cache } from "react";
import { API_URL } from "@/lib/api";
import { modernize } from "./legacy";
import type { PageDoc } from "./types";
import { validateDoc } from "./validate";

export type Publication = { doc: PageDoc; publishedAt: string };

export const getPublication = cache(async (slug: string): Promise<Publication | null> => {
  const response = await fetch(`${API_URL}/api/v1/pages/${encodeURIComponent(slug)}`, { cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`API page ${slug}: HTTP ${response.status}`);
  return response.json();
});

/** Документ для посетителя. Не прошедший проверку не показываем: останется прежняя страница. */
export async function publishedDoc(slug: string): Promise<PageDoc | null> {
  const publication = await getPublication(slug);
  if (!publication) return null;
  const doc = modernize(publication.doc);
  const errors = validateDoc(doc);
  if (!errors.length) return doc;
  console.error(`published page ${slug} is invalid`, errors);
  return null;
}
