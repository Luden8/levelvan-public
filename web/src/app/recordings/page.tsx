/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { Belt } from "@/components/Belt";
import { getCategories, getCategoryPage, getRecordingBelts } from "@/lib/api";
import styles from "./recordings.module.css";

export const metadata: Metadata = { title: "Видеозаписи лекций" };

export default async function RecordingsPage({ searchParams }: PageProps<"/recordings">) {
  const wanted = (await searchParams).topic;
  const [belts, categories] = await Promise.all([getRecordingBelts(), getCategories()]);
  const topic = categories.find((c) => c.slug === wanted) ?? categories.find((c) => c.slug === "art") ?? categories[0];
  const page = topic ? await getCategoryPage(topic.slug) : null;

  return (
    <>
      <section className={styles.hero}>
        <div>
          <h1>Видеозаписи вебинаров</h1>
          <ul>
            {["Можно посмотреть прямо сейчас", "Доступ навсегда", "400+ тем на выбор"].map((line) => (
              <li key={line}>
                <img src="/brand/check.png" alt="" width={24} height={24} />
                {line}
              </li>
            ))}
          </ul>
          <a href="#start">выбрать записи</a>
        </div>
        <img src="/brand/recordings-hero.png" alt="" className={styles.picture} />
      </section>

      <div id="start" className={styles.list}>
        {belts
          .filter((belt) => !belt.category)
          .map((belt) => (
            <Belt key={belt.title} belt={belt} row />
          ))}
        <div className={`container ${styles.topics}`}>
          <h2>Еще сотни лекций: выбирайте по темам</h2>
          <nav aria-label="Темы записей">
            {categories.filter((c) => !c.hidden).map((c) => (
              <Link key={c.slug} href={`/recordings?topic=${c.slug}#topic`} aria-current={c.slug === topic?.slug ? "true" : undefined}>
                {c.name}
              </Link>
            ))}
          </nav>
        </div>
        <div id="topic">
          <h2 className={`container ${styles.topic}`} style={{ color: topic?.color }}>
            {topic?.name}
          </h2>
          {page?.belts.filter((belt) => belt.group === "recordings").map((belt) => <Belt key={belt.title} belt={belt} level="h3" row />)}
          {!page?.belts.some((belt) => belt.group === "recordings") && <p className="container">Записей по этой теме пока нет.</p>}
        </div>
      </div>
    </>
  );
}
