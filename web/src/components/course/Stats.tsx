import type { CourseDetail } from "@/lib/api";
import { plural } from "@/lib/format";
import styles from "./Stats.module.css";

const icons = {
  calendar: "M5 3v3M19 3v3M3 9h18M4 5h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 9h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01",
  star: "m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.500l6.300-.8Zm-2.500 9 1.800 1.8 3.200-3.400",
  forever: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 9c-1.5-2-5-3-5 0s3.5 2 5 0 5-3 5 0-3.5 2-5 0Z",
};

export function Stats({ course }: { course: CourseDetail }) {
  const hours = (course.lessons[0]?.durationMin ?? 120) / 60;
  const forever = course.tariffs.some((tariff) => tariff.period === -1);
  const items = [
    { icon: icons.calendar, text: `${plural(course.lessonsCount, "лекция", "лекции", "лекций")} по ${hours} часа` },
    course.ratingsCount > 0 && {
      icon: icons.star,
      text: `${course.rating} из 5 на основе ${plural(course.ratingsCount, "оценки", "оценок", "оценок")} курса`,
    },
    forever && { icon: icons.forever, text: "Доступ навсегда" },
  ].filter((item) => !!item);
  return (
    <ul className={styles.stats}>
      {items.map((item) => (
        <li key={item.text}>
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={item.icon} />
          </svg>
          {item.text}
        </li>
      ))}
    </ul>
  );
}
