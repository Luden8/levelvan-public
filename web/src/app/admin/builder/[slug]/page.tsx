import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { getCourse } from "@/lib/api";
import { provider } from "@/lib/builder/ai/model";
import { pictures } from "@/lib/builder/ai/prompt";
import { listEffects } from "@/lib/builder/effects";
import { listFonts, listMedia } from "@/lib/builder/media";
import { getPublication } from "@/lib/builder/published";
import { currentDoc, loadDraft, validKey } from "@/lib/builder/store";
import { draftView, stampOf } from "@/lib/builder/view";
import { Editor } from "./Editor";

export default async function BuilderPage({ params, searchParams }: PageProps<"/admin/builder/[slug]">) {
  const { slug } = await params;
  const { v } = await searchParams;
  await requireAdmin(`/admin/builder/${slug}`);
  const key = { slug, variant: typeof v === "string" ? v : "" };
  if (!validKey(key)) notFound();
  const course = await getCourse(slug);
  if (!course) notFound();
  const draft = await loadDraft(key);
  // Свои загрузки, потом то, что уже есть у курса и на странице.
  const uploaded = await listMedia();
  const found = pictures([currentDoc(draft)], course);
  for (const media of uploaded) found.delete(media.url);
  const library = [...uploaded.map(({ url, title }) => ({ url, title })), ...[...found].map(([url, title]) => ({ url, title }))];
  const live = await getPublication(slug);
  const published = live ? { at: live.publishedAt, stamp: stampOf(live.doc) } : null;
  return <Editor page={key} title={course.title} initial={draftView(draft)} connected={provider() !== null} pictures={library} published={published} href={course.path} effects={await listEffects()} fonts={await listFonts()} />;
}
