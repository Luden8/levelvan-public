// Только для сервера. Права проверяет API на каждом запросе, здесь лишь прячутся страницы.
import { notFound } from "next/navigation";
import { requireUser } from "./session";

export type CourseForm = {
  slug: string;
  kind: "course" | "recording";
  path: string;
  /** Тариф, цена которого стоит на карточке. */
  cardTariff: string;
  title: string;
  subtitle: string;
  startsAt: string | null;
  tariffs: { code: string; name: string; features: string[]; baseKopecks: number; popular: boolean; period: number }[];
};

export type BeltForm = { title: string; category: string; group: string; items: string[] };

export async function requireAdmin(next: string) {
  const user = await requireUser(next);
  return user.admin ? user : notFound();
}

// Админка показывает и принимает время по Москве, там же живёт расписание сайта.
const moscow = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });

/** Значение для поля datetime-local. */
export const toMoscowInput = (iso: string | null) => (iso ? moscow.format(new Date(iso)).replace(" ", "T") : "");

export const fromMoscowInput = (value: string) => (value ? `${value}:00+03:00` : null);
