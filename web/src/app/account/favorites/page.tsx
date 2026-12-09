import type { Metadata } from "next";
import Link from "next/link";
import { CourseGrid } from "@/components/CourseCard";
import type { CourseCard } from "@/lib/api";
import { must, requireUser } from "@/lib/session";
import { AccountNav } from "../AccountNav";
import styles from "../account.module.css";

export const metadata: Metadata = { title: "Избранное" };

export default async function FavoritesPage() {
  await requireUser("/account/favorites");
  const { items } = await must<{ items: CourseCard[] }>("/api/v1/me/favorites");
  return (
    <section className={`container ${styles.page}`}>
      <h1>Избранное</h1>
      <AccountNav current="/account/favorites" />
      {items.length ? (
        <CourseGrid courses={items} />
      ) : (
        <p>
          Пока пусто: нажмите на сердечко на карточке курса.{" "}
          <Link href="/bigcourses" className={styles.underline}>
            Выбрать курс
          </Link>
        </p>
      )}
    </section>
  );
}
