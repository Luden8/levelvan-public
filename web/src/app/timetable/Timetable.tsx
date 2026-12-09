"use client";

import Link from "next/link";
import { useState } from "react";
import type { ScheduleEvent } from "@/lib/api";
import styles from "./timetable.module.css";

const zone = "Europe/Moscow";
const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ru-RU", { timeZone: zone, ...options });
const day = fmt({ day: "2-digit" });
const dayMonth = fmt({ day: "2-digit", month: "long" });
const weekday = fmt({ weekday: "long" });
const time = fmt({ hour: "2-digit", minute: "2-digit" });
const key = fmt({ year: "numeric", month: "2-digit", day: "2-digit" });

const types = [
  { value: "webinar", label: "вебинар" },
  { value: "live", label: "живая лекция" },
  { value: "tour", label: "экскурсия" },
];

export function Timetable({ events }: { events: ScheduleEvent[] }) {
  const [type, setType] = useState("");
  const [group, setGroup] = useState("");
  const [topic, setTopic] = useState("");
  const shown = events.filter((e) => (!type || e.type === type) && (!group || e.group === group) && (!topic || e.category.slug === topic));
  const days = Map.groupBy(shown, (e) => key.format(new Date(e.startsAt)));
  const topics = [...new Map(events.map((e) => [e.category.slug, e.category.name]))];
  const groups = [...new Set(events.map((e) => e.group).filter(Boolean))];

  const chip = (label: string, active: boolean, onClick: () => void) => (
    <button key={label} type="button" aria-pressed={active} onClick={onClick}>
      {label}
    </button>
  );

  return (
    <section className={styles.page}>
      <h1>Расписание лекций</h1>
      <div className={styles.filters}>
        <div role="group" aria-label="Формат">
          {types.map((t) => chip(t.label, type === t.value, () => setType(type === t.value ? "" : t.value)))}
        </div>
        <nav aria-label="Дата">
          <span>Дата —</span>
          {[...days].slice(0, 9).map(([id, list]) => (
            <a key={id} href={`#day-${id}`}>
              {day.format(new Date(list[0].startsAt))}
            </a>
          ))}
        </nav>
        <div role="group" aria-label="Темы">
          {groups.map((g) => chip(g, group === g, () => setGroup(group === g ? "" : g)))}
          <select aria-label="Ещё темы" value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">Ещё темы</option>
            {topics.map(([slug, name]) => (
              <option key={slug} value={slug}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {shown.length === 0 && <p>На выбранные темы занятий пока нет.</p>}
      {[...days].map(([id, list]) => {
        const date = new Date(list[0].startsAt);
        return (
          <section key={id} id={`day-${id}`} className={styles.day}>
            <h2>
              <b>{day.format(date)}</b>
              <span>
                {dayMonth.format(date).replace(/^\d+\s*/, "")}
                <em>{weekday.format(date)}</em>
              </span>
            </h2>
            <ul>
              {list.map((e) => (
                <li key={e.id}>
                  <p className={styles.when}>
                    {dayMonth.format(new Date(e.startsAt))} {time.format(new Date(e.startsAt))} (мск)
                  </p>
                  <p className={styles.tags}>
                    <Link href={`/category/${e.category.slug}`} style={{ color: e.category.color }}>
                      {e.category.name}
                    </Link>
                    {e.inCourse && <span>входит в курс</span>}
                    {e.rubles === 0 && <strong>бесплатная лекция</strong>}
                  </p>
                  <h3>{e.course ? <Link href={`/courses/${e.course}`}>{e.title}</Link> : e.title}</h3>
                  <p className={styles.who}>{e.lecturer}</p>
                  <p className={styles.place}>
                    {e.place}
                    {e.filled && " · мест нет"}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
