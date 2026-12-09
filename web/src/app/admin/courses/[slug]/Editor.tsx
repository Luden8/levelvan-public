"use client";

import { saveCourse } from "@/app/admin-actions";
import type { CourseForm } from "@/lib/admin";
import { plural } from "@/lib/format";
import { SaveBar } from "../../SaveBar";
import { useSave } from "../../useSave";
import styles from "../../admin.module.css";

function access(months: number) {
  if (months === -1) return " · доступ навсегда";
  return months > 0 ? ` · доступ на ${plural(months, "месяц", "месяца", "месяцев")}` : "";
}

export function Editor({ course, startsAt }: { course: CourseForm; startsAt: string }) {
  const form = useSave(saveCourse.bind(null, course.slug));
  return (
    <form className={styles.form} onSubmit={form.onSubmit} onChange={form.touch}>
      <label>
        Название
        <input name="title" defaultValue={course.title} required maxLength={200} />
      </label>
      <label>
        Подзаголовок
        <input name="subtitle" defaultValue={course.subtitle} maxLength={500} />
      </label>
      {course.kind === "course" && (
        <>
          <label>
            Старт курса, по Москве
            <input type="datetime-local" name="startsAt" defaultValue={startsAt} />
          </label>
          <p className={styles.hint}>
            Пустое поле: курс только в записи. Занятия в расписании и дата, нарисованная на самом лендинге, отсюда не меняются.
          </p>
        </>
      )}

      {course.tariffs.map((tariff) => (
        <fieldset key={tariff.code}>
          <legend>
            Тариф «{tariff.name}»{access(tariff.period)}
            {tariff.code === course.cardTariff && " · его цена на карточке"}
          </legend>
          <input type="hidden" name="code" value={tariff.code} />
          <label>
            Название тарифа
            <input name={`name.${tariff.code}`} defaultValue={tariff.name} required maxLength={100} />
          </label>
          <label>
            Цена без скидки, ₽
            <input type="number" name={`price.${tariff.code}`} defaultValue={tariff.baseKopecks / 100} required min={1} max={1_000_000} step={1} />
          </label>
          <label>
            Что входит, по пункту на строку
            <textarea name={`features.${tariff.code}`} defaultValue={tariff.features.join("\n")} rows={5} />
          </label>
          <label className={styles.check}>
            <input type="checkbox" name={`popular.${tariff.code}`} defaultChecked={tariff.popular} />
            Отмечен как популярный
          </label>
        </fieldset>
      ))}
      <SaveBar {...form} />
    </form>
  );
}
