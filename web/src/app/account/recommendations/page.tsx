import type { Metadata } from "next";
import { CourseGrid } from "@/components/CourseCard";
import type { CourseCard } from "@/lib/api";
import { must, requireUser } from "@/lib/session";
import { AccountNav } from "../AccountNav";
import styles from "../account.module.css";

export const metadata: Metadata = { title: "Рекомендации" };

export default async function RecommendationsPage() {
  await requireUser("/account/recommendations");
  const { items } = await must<{ items: CourseCard[] }>("/api/v1/me/recommendations");
  return (
    <section className={`container ${styles.page}`}>
      <h1>Рекомендации для дальнейшего изучения</h1>
      <AccountNav current="/account/recommendations" />
      <CourseGrid courses={items} />
    </section>
  );
}
