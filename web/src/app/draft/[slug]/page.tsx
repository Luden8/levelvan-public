// Черновик страницы курса из конструктора. Виден только администратору.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageView } from "@/components/builder/PageView";
import { Picker } from "@/components/builder/Picker";
import { loadCourse } from "@/components/ProductPage";
import { requireAdmin } from "@/lib/admin";
import { getPromo } from "@/lib/api";
import { currentDoc, loadDraft, validKey } from "@/lib/builder/store";

export const metadata: Metadata = { title: "Черновик страницы", robots: { index: false, follow: false } };

export default async function DraftPage({ params, searchParams }: PageProps<"/draft/[slug]">) {
  const { slug } = await params;
  const { v, edit } = await searchParams;
  await requireAdmin(`/draft/${slug}`);
  const key = { slug, variant: typeof v === "string" ? v : "" };
  if (!validKey(key)) notFound();
  const course = await loadCourse(slug);
  if (!course) notFound();
  const doc = currentDoc(await loadDraft(key));
  return (
    <>
      {doc.sections.length ? (
        <PageView doc={doc} course={course} promo={await getPromo()} />
      ) : (
        <p style={{ padding: "120px 24px", textAlign: "center" }}>Здесь пока пусто. Добавьте секцию кнопкой или опишите в чате, какую страницу собрать.</p>
      )}
      {edit && <Picker />}
    </>
  );
}
