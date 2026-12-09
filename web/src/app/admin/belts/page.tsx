import Link from "next/link";
import { notFound } from "next/navigation";
import { getCategories, getCourses } from "@/lib/api";
import { requireAdmin, type BeltForm } from "@/lib/admin";
import { call } from "@/lib/session";
import { Editor } from "./Editor";
import styles from "../admin.module.css";

export default async function AdminBeltsPage({ searchParams }: PageProps<"/admin/belts">) {
  await requireAdmin("/admin/belts");
  const { page: raw } = await searchParams;
  const page = typeof raw === "string" ? raw : "home";
  const [categories, { items }, res] = await Promise.all([
    getCategories(),
    getCourses({}),
    call<{ belts: BeltForm[] }>(`/api/v1/admin/belts/${encodeURIComponent(page)}`),
  ]);
  if (!res.ok) {
    if (res.status === 404) notFound();
    throw new Error(`API admin belts: HTTP ${res.status}`);
  }

  const pages = [
    { id: "home", name: "Главная" },
    { id: "catalog", name: "Все курсы" },
    { id: "recordings", name: "Видеозаписи" },
    ...categories.map((c) => ({ id: `category:${c.slug}`, name: c.name })),
  ];
  return (
    <>
      <h1>Подборки</h1>
      <nav className={styles.pages} aria-label="Страница сайта">
        {pages.map((p) => (
          <Link key={p.id} href={`/admin/belts?page=${p.id}`} aria-current={p.id === page ? "page" : undefined}>
            {p.name}
          </Link>
        ))}
      </nav>
      <Editor
        key={page}
        page={page}
        initial={res.data.belts}
        categories={categories}
        products={items.map((c) => ({ slug: c.slug, title: c.title, recording: c.kind === "recording" }))}
      />
    </>
  );
}
