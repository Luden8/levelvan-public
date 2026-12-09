"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { saveProgress } from "@/app/shop-actions";
import styles from "./Player.module.css";

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

type Props = { slug: string; lesson: number; duration: number; startAt: number; completed: boolean };

/** Заглушка плеера: видео нет, но позиция и отметка о просмотре сохраняются. */
export function Player({ slug, lesson, duration, startAt, completed }: Props) {
  const [position, setPosition] = useState(startAt);
  const [playing, setPlaying] = useState(false);
  const [done, setDone] = useState(completed);
  const [error, setError] = useState("");
  const [, startTransition] = useTransition();
  const latest = useRef({ position: startAt, saved: startAt, done: completed });
  latest.current.position = position;
  latest.current.done = done;

  const save = (nextDone = latest.current.done, at = latest.current.position) => {
    latest.current.saved = at;
    startTransition(async () => {
      const ok = await saveProgress(slug, lesson, at, nextDone).catch(() => false);
      setError(ok ? "" : "Не удалось сохранить прогресс.");
    });
  };

  useEffect(() => {
    if (!playing) return;
    const tick = setInterval(() => setPosition((p) => Math.min(p + 1, duration)), 1000);
    const autosave = setInterval(() => save(), 10_000);
    return () => {
      clearInterval(tick);
      clearInterval(autosave);
    };
    // save читает свежие значения из ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, duration]);

  const toggle = () => {
    if (playing) save();
    setPlaying(!playing);
  };

  return (
    <div className={styles.player}>
      <button type="button" className={styles.screen} onClick={toggle} aria-label={playing ? "Пауза" : "Смотреть"}>
        {playing ? "❚❚" : "▶"}
      </button>
      <div className={styles.controls}>
        <input
          type="range"
          min={0}
          max={duration}
          value={position}
          aria-label="Позиция в записи"
          onChange={(e) => setPosition(Number(e.target.value))}
          onPointerUp={(e) => save(done, Number(e.currentTarget.value))}
          onKeyUp={(e) => save(done, Number(e.currentTarget.value))}
        />
        <span data-testid="position">
          {clock(position)} / {clock(duration)}
        </span>
      </div>
      <button
        type="button"
        className="btn"
        aria-pressed={done}
        onClick={() => {
          setDone(!done);
          save(!done);
        }}
      >
        {done ? "✓ Просмотрено" : "Отметить просмотренной"}
      </button>
      <p role="alert">{error}</p>
    </div>
  );
}
