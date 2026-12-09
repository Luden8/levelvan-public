import type { Metadata } from "next";
import { CourseGrid } from "@/components/CourseCard";
import { getCourses } from "@/lib/api";

export const metadata: Metadata = { title: "Результаты поиска" };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const raw = (await searchParams).query;
  const query = (Array.isArray(raw) ? raw[0] : (raw ?? "")).trim();
  const items = query ? (await getCourses({ q: query })).items : [];
  return (
    <section className="section">
      <div className="container">
        <h1 className="section-title">Результаты поиска</h1>
        {items.length > 0 ? (
          <CourseGrid courses={items} />
        ) : (
          <p>{query ? `По запросу «${query}» ничего не нашлось.` : "Введите запрос в поиске."}</p>
        )}
      </div>
    </section>
  );
}
