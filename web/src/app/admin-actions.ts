"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fromMoscowInput, type BeltForm } from "@/lib/admin";
import { lessonHref, lessonPath } from "@/lib/lesson/path";
import { call } from "@/lib/session";

export type SaveState = { ok: boolean; message: string };

const messages: Record<string, string> = {
  unauthorized: "Вход устарел. Откройте сайт в новой вкладке, войдите и сохраните ещё раз.",
  forbidden: "У этой учётной записи нет прав администратора.",
  not_found: "Этого товара или страницы больше нет.",
  invalid_title: "Заполните название (не слишком длинное).",
  invalid_subtitle: "Подзаголовок слишком длинный.",
  invalid_starts_at: "Проверьте дату старта.",
  invalid_tariffs: "Набор тарифов изменился. Обновите страницу.",
  invalid_tariff_name: "У каждого тарифа должно быть название до 100 символов.",
  invalid_price: "Цена должна быть целым числом рублей, от 1 до 1 000 000.",
  invalid_features: "Слишком много пунктов тарифа или слишком длинный пункт.",
  invalid_tiers: "Скидки: от 0 до 99%, и за большее число курсов не меньше, чем за меньшее.",
  invalid_items: "В подборке есть неизвестный или повторяющийся товар.",
  invalid_category: "Неизвестная тема подборки.",
  invalid_group: "Укажите раздел подборки: курсы или видеозаписи.",
  invalid_duplicate_title: "Две подборки с одинаковым названием.",
  invalid_duplicate_category: "Две подборки посвящены одной теме.",
  invalid_belts: "Слишком много подборок на странице.",
  invalid_path: "Адрес: «серия/часть» латинскими строчными буквами, цифрами, дефисом.",
  lesson_exists: "Урок с таким адресом уже есть.",
  invalid_size: "Слишком много разделов, блоков, терминов или вопросов.",
  invalid_minutes: "Время чтения: от 0 до 600 минут (0 — посчитать самим).",
  invalid_section_title: "Заголовок раздела слишком длинный.",
  invalid_block: "Неизвестный блок. Обновите страницу.",
  invalid_gallery: "В галерее должна быть хотя бы одна картинка, не больше 40.",
  invalid_picture: "Адрес картинки должен начинаться с https:// или /.",
  invalid_term: "У каждого термина должны быть название и объяснение.",
  invalid_question: "У вопроса должен быть текст и от 2 до 8 непустых вариантов.",
  invalid_question_answer: "Отметьте в каждом вопросе правильный вариант.",
  invalid_question_section: "У вопроса выбран раздел без заголовка или удалённый.",
  invalid_course: "Курс по теме: нужны название и адрес вида /courses/….",
  invalid_author: "Такого автора нет.",
  invalid_author_course: "У курсов под автором нужны название и адрес.",
  invalid_coauthor: "У соавтора должно быть имя, фото — по ссылке https:// или /.",
  invalid_code: "Код: от 3 до 32 букв, цифр, дефисов.",
  invalid_kind: "Выберите вид скидки.",
  invalid_value: "Скидка: от 1 до 99% или от 1 до 1 000 000 ₽.",
  invalid_max_uses: "Число использований не может быть отрицательным.",
  invalid_private: "Этот отзыв автор просил не публиковать, или в нём нет текста.",
  not_refundable: "Вернуть нельзя: заказ не оплачен или сначала нужно вернуть повышение тарифа.",
};

async function save(path: string, body: unknown, method = "PUT"): Promise<SaveState> {
  const res = await call(path, { method, body }).catch((error) => {
    console.error("admin save failed", error);
    return null;
  });
  if (!res?.ok) return { ok: false, message: messages[res?.code ?? ""] ?? "Не получилось сохранить, попробуйте позже." };
  // Правка видна на витрине, в шапке и в плашке акции.
  revalidatePath("/", "layout");
  return { ok: true, message: "Сохранено." };
}

export async function saveCourse(slug: string, _: SaveState, form: FormData) {
  const field = (name: string) => String(form.get(name) ?? "");
  return save(`/api/v1/admin/courses/${encodeURIComponent(slug)}`, {
    title: field("title"),
    subtitle: field("subtitle"),
    startsAt: fromMoscowInput(field("startsAt")),
    tariffs: form.getAll("code").map((code) => ({
      code,
      name: field(`name.${code}`),
      baseKopecks: Math.round(Number(field(`price.${code}`)) * 100),
      features: field(`features.${code}`).split("\n"),
      popular: form.get(`popular.${code}`) === "on",
    })),
  });
}

export async function savePromo(_: SaveState, form: FormData) {
  const field = (name: string) => String(form.get(name) ?? "");
  const enabled = form.get("enabled") === "on";
  return save("/api/v1/admin/promo", {
    title: field("title"),
    subtitle: field("subtitle"),
    tiers: enabled ? [0, 1, 2].map((i) => Number(field(`tier${i}`))) : [],
  });
}

export async function saveBelts(page: string, belts: BeltForm[]) {
  return save(`/api/v1/admin/belts/${encodeURIComponent(page)}`, { belts });
}

export async function saveLesson(series: string, part: string, _: SaveState, form: FormData) {
  return save(`/api/v1/admin/articles/${lessonPath(series, part)}`, JSON.parse(String(form.get("lesson"))));
}

export async function createLesson(_: SaveState, form: FormData): Promise<SaveState> {
  const path = String(form.get("path") ?? "").trim();
  const res = await call("/api/v1/admin/articles", { method: "POST", body: { path, title: String(form.get("title") ?? "") } });
  if (!res.ok) return { ok: false, message: messages[res.code] ?? "Не получилось создать урок." };
  redirect(`/admin/lessons/${lessonHref(path)}`);
}

export async function refundOrder(id: string) {
  return save(`/api/v1/admin/orders/${encodeURIComponent(id)}/refund`, undefined, "POST");
}

export async function savePromocode(_: SaveState, form: FormData) {
  const kind = String(form.get("kind"));
  const value = Number(form.get("value"));
  const expires = String(form.get("expires") ?? "");
  return save("/api/v1/admin/promocodes", {
    code: String(form.get("code") ?? ""),
    kind,
    // В форме рубли, в API копейки.
    value: kind === "amount" ? Math.round(value * 100) : value,
    // Действует по указанный день включительно, по Москве.
    expiresAt: expires ? `${expires}T23:59:59+03:00` : null,
    maxUses: Number(form.get("maxUses") || 0),
    firstOrderOnly: form.get("firstOrderOnly") === "on",
    active: form.get("active") === "on",
  });
}

export async function moderateReview(id: string, status: "published" | "rejected") {
  return save(`/api/v1/admin/reviews/${encodeURIComponent(id)}`, { status });
}
