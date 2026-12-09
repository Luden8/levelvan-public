/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { Stars } from "@/components/course/Stars";
import { brand } from "@/config/brand";
import { getLecturers } from "@/lib/api";
import { rating } from "@/lib/format";
import styles from "./lecturers.module.css";

export const metadata: Metadata = { title: "Лекторы" };

export default async function LecturersPage() {
  const lecturers = await getLecturers();
  return (
    <section className={styles.page}>
      <h1>Лекторы {brand.name}</h1>
      <ul>
        {lecturers.map((lecturer) => (
          <li key={lecturer.id}>
            <Link href={`/lecturer/${lecturer.id}`}>
              {lecturer.photo ? <img src={lecturer.photo} alt="" width={100} height={100} loading="lazy" /> : <span className={styles.nophoto} />}
              <p className={styles.topic} style={{ color: lecturer.color }}>
                {lecturer.title}
              </p>
              <h2>
                {lecturer.name.split(" ").map((word, i) => (
                  <span key={i}>{word}</span>
                ))}
              </h2>
            </Link>
            {lecturer.rating > 0 && (
              <p className={styles.rating}>
                {rating(lecturer.rating)} <Stars value={Math.round(lecturer.rating)} />
              </p>
            )}
            {lecturer.likes > 0 && <p className={styles.likes}>👍 {lecturer.likes}</p>}
            <p className={styles.bio}>{lecturer.bio}</p>
            {lecturer.video && (
              <a className={styles.video} href={lecturer.video} target="_blank" rel="noreferrer" aria-label={`${lecturer.name} на YouTube`}>
                ▶
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
