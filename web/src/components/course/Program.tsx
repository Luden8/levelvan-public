import type { CourseDetail } from "@/lib/api";
import { date } from "@/lib/format";
import styles from "./Program.module.css";

const weekdays = ["воскресеньям", "понедельникам", "вторникам", "средам", "четвергам", "пятницам", "субботам"];
const time = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Europe/Moscow" });
const dayIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Дата лекции в потоке: по одной в неделю от старта. */
function lessonDate(startsAt: string, index: number) {
  return new Date(new Date(startsAt).getTime() + index * 7 * 864e5);
}

export function Program({ course, dark }: { course: CourseDetail; dark: boolean }) {
  const live = course.status !== "recorded" && course.startsAt;
  return (
    <section className={`${styles.program} ${dark ? styles.dark : ""}`}>
      <h2>Программа курса</h2>
      {live ? (
        <p className={styles.lead}>
          Лекции проходят по {weekdays[dayIndex.indexOf(weekday.format(new Date(course.startsAt!)))]} в {time.format(new Date(course.startsAt!))} (мск).
          <span>Доступ к записям сохранится навсегда</span>
        </p>
      ) : (
        <p className={styles.lead}>
          Онлайн-лекции уже прошли, но все вебинары доступны в записи в личном кабинете.
          <span>Смотрите их в удобное время — доступ сохранится навсегда.</span>
        </p>
      )}
      <ol>
        {course.lessons.map((lesson, i) => {
          const when = live ? lessonDate(course.startsAt!, i) : null;
          // eslint-disable-next-line react-hooks/purity
          const upcoming = when && when.getTime() > Date.now();
          return (
            <li key={i}>
              <details>
                <summary>
                  <span className={styles.title}>
                    <b>#{i + 1}.</b> {lesson.title}
                  </span>
                  <small>{upcoming ? `${date(when.toISOString())} ${time.format(when)} (мск), онлайн` : "Доступно в записи"}</small>
                </summary>
                {lesson.summary.split("\n").map((line, n) => (
                  <p key={n}>{line}</p>
                ))}
              </details>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
