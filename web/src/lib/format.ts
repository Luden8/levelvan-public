import type { CourseCard, Status } from "./api";

const number = new Intl.NumberFormat("ru-RU");
const dayMonth = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: "Europe/Moscow" });

const oneDecimal = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const rating = (value: number) => oneDecimal.format(value);

export const rubles = (kopecks: number) => number.format(Math.floor(kopecks / 100));

export const date = (iso: string) => dayMonth.format(new Date(iso));

export function statusLabel(status: Status, startsAt: string | null) {
  if (status === "upcoming" && startsAt) return `Старт ${date(startsAt)}`;
  if (status === "running" && startsAt) return `Идёт с ${date(startsAt)}`;
  return "В записи";
}

/** Подпись под обложкой, как на действующем сайте. */
export function cardLabel(course: Pick<CourseCard, "kind" | "status" | "startsAt" | "durationMin">) {
  if (course.kind === "recording") {
    const hours = course.durationMin / 60;
    return `Запись лекции • ${hours} ${Number.isInteger(hours) && hours >= 5 ? "часов" : "часа"}`;
  }
  if (course.status === "recorded" || !course.startsAt) return "Курс в записи • Доступно сразу";
  return `Курс • Старт ${date(course.startsAt)}${course.status === "running" ? " (уже идет)" : ""}`;
}

export function plural(n: number, one: string, few: string, many: string) {
  const rule = new Intl.PluralRules("ru-RU").select(n);
  return `${n} ${rule === "one" ? one : rule === "few" ? few : many}`;
}
