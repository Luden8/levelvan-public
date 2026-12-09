import type { Metadata } from "next";
import { Belt } from "@/components/Belt";
import { AboutBlock, SubscribeBlock } from "@/components/HomeBlocks";
import { brand } from "@/config/brand";
import { getCatalogBelts } from "@/lib/api";
import styles from "./catalog.module.css";

export const metadata: Metadata = { title: "Онлайн-курсы" };

export default async function BigCoursesPage() {
  const belts = await getCatalogBelts();
  return (
    <>
      <h1 className={styles.title}>Онлайн-курсы {brand.name}</h1>
      {belts.map((belt) => (
        <Belt key={belt.title} belt={belt} />
      ))}
      <SubscribeBlock />
      <AboutBlock />
    </>
  );
}
