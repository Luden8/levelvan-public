import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Belt } from "@/components/Belt";
import { getCategoryPage } from "@/lib/api";
import styles from "./category.module.css";

const load = cache(getCategoryPage);

export async function generateMetadata({ params }: PageProps<"/category/[slug]">): Promise<Metadata> {
  const page = await load((await params).slug);
  return page ? { title: page.category.name } : {};
}

export default async function CategoryPage({ params }: PageProps<"/category/[slug]">) {
  const page = await load((await params).slug);
  if (!page) notFound();
  const courses = page.belts.filter((belt) => belt.group === "courses");
  const recordings = page.belts.filter((belt) => belt.group === "recordings");

  return (
    <>
      <div className={`container ${styles.head}`}>
        <h1>{page.category.name}</h1>
        <p>
          {courses.length > 0 && <a href="#courses">Курсы</a>}
          {recordings.length > 0 && <a href="#recordings">Видеозаписи</a>}
        </p>
      </div>
      {courses.map((belt) => (
        <Belt key={belt.title} belt={belt} id="courses" />
      ))}
      {recordings.length > 0 && (
        <div id="recordings">
          <h2 className={`container ${styles.recordings}`}>Видеозаписи</h2>
          {recordings.map((belt) => (
            <Belt key={belt.title} belt={belt} level="h3" row />
          ))}
        </div>
      )}
      {page.belts.length === 0 && <p className="container">Здесь пока пусто.</p>}
    </>
  );
}
