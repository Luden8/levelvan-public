"use client";

import { useState } from "react";
import styles from "./places.module.css";

export function Photos({ photos, name }: { photos: string[]; name: string }) {
  const [current, setCurrent] = useState(0);
  if (!photos.length) return <div />;
  const step = (d: number) => setCurrent((current + d + photos.length) % photos.length);
  return (
    <div className={styles.photos}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photos[current]} alt={`${name}, фото ${current + 1} из ${photos.length}`} loading="lazy" />
      {photos.length > 1 && (
        <>
          <button type="button" aria-label={`${name}: предыдущее фото`} onClick={() => step(-1)}>
            ‹
          </button>
          <button type="button" aria-label={`${name}: следующее фото`} onClick={() => step(1)}>
            ›
          </button>
        </>
      )}
    </div>
  );
}
