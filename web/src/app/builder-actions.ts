"use server";

import { requireAdmin } from "@/lib/admin";
import { getCourse } from "@/lib/api";
import { assist } from "@/lib/builder/ai/assist";
import { changeEffects, MAX_EFFECTS, readRecipe } from "@/lib/builder/effects";
import { ModelError } from "@/lib/builder/ai/model";
import { applyOperations, OperationError, type Operation } from "@/lib/builder/ops";
import type { Effect } from "@/lib/builder/timeline";
import { addVersion, currentDoc, loadDraft, updateDraft, validKey, type Draft, type DraftKey } from "@/lib/builder/store";
import type { PageDoc } from "@/lib/builder/types";
import { validateDoc } from "@/lib/builder/validate";
import { draftView, stampOf, type DraftView } from "@/lib/builder/view";
import type { Publication } from "@/lib/builder/published";
import { call } from "@/lib/session";

export type Result = { view?: DraftView; error?: string };

// Действия сервера вызываются кем угодно, поэтому права проверяются в каждом.
async function run(key: DraftKey, change: () => Promise<Draft>): Promise<Result> {
  await requireAdmin(`/admin/builder/${key.slug}`);
  if (!validKey(key)) return { error: "Такой страницы нет." };
  try {
    return { view: draftView(await change()) };
  } catch (error) {
    if (error instanceof ModelError) return { error: error.message };
    console.error("builder action failed", error);
    return { error: "Не получилось. Подробности в журнале сервера." };
  }
}

export async function askAi(key: DraftKey, request: string, selected: string) {
  return run(key, async () => {
    const text = String(request).trim();
    if (!text || text.length > 4000) throw new ModelError("Напишите просьбу (не длиннее 4000 знаков).");
    const course = await getCourse(key.slug);
    if (!course) throw new ModelError("Такого курса нет.");
    return assist(key, course, text, /^n\d+$/.test(selected) ? selected : "");
  });
}

const step = (key: DraftKey, by: -1 | 1) =>
  run(key, () =>
    updateDraft(key, (draft) => {
      const to = draft.current + by;
      if (to < 0 || to >= draft.versions.length) return;
      const { note } = draft.versions[by < 0 ? draft.current : to];
      draft.current = to;
      const short = note.length > 70 ? `${note.slice(0, 70).trimEnd()}…` : note;
      draft.chat.push({ role: "note", text: `${by < 0 ? "Отменено" : "Возвращено"}: ${short}` });
    }),
  );

export async function undo(key: DraftKey) {
  return step(key, -1);
}

export async function redo(key: DraftKey) {
  return step(key, 1);
}

export async function clearPage(key: DraftKey) {
  return run(key, () =>
    updateDraft(key, (draft) => {
      draft.versions = [...draft.versions.slice(0, draft.current + 1), { doc: { sections: [] }, note: "Чистый лист" }];
      draft.current = draft.versions.length - 1;
      draft.chat.push({ role: "note", text: "Начали с чистого листа" });
    }),
  );
}

const notes = { set: "правка", add: "добавление", remove: "удаление", move: "перемещение", replace: "замена" };

/** Ручная правка: те же операции, что у AI, с той же проверкой и отменой. */
export async function editPage(key: DraftKey, operation: Operation) {
  return run(key, () =>
    updateDraft(key, (draft) => {
      const doc = currentDoc(draft);
      let next: PageDoc;
      try {
        next = applyOperations(doc, [operation]);
      } catch (error) {
        if (!(error instanceof OperationError)) throw error;
        throw new ModelError(`Не сохранено. ${error.message}`);
      }
      const errors = validateDoc(next);
      if (errors.length) throw new ModelError(`Не сохранено: ${errors[0]}`);
      if (JSON.stringify(next) !== JSON.stringify(doc)) addVersion(draft, next, notes[operation.op]);
    }),
  );
}

/** Что стоит на сайте: когда выложено и отпечаток документа. */
export type Published = { at: string; stamp: string };

type PublishResult = { published?: Published; error?: string };

async function toSite(key: DraftKey, change: () => Promise<PublishResult>): Promise<PublishResult> {
  await requireAdmin(`/admin/builder/${key.slug}`);
  if (!validKey(key)) return { error: "Такой страницы нет." };
  try {
    return await change();
  } catch (error) {
    console.error("publish failed", error);
    return { error: "Не получилось, на сайте всё по-прежнему. Подробности в журнале сервера." };
  }
}

/** Публикуется ровно то, что человек видел: stamp не даёт выложить изменившееся. */
export async function publish(key: DraftKey, stamp: string) {
  return toSite(key, async () => {
    const doc = currentDoc(await loadDraft(key));
    if (stampOf(doc) !== stamp) return { error: "Черновик изменился. Обновите страницу, посмотрите и опубликуйте ещё раз." };
    const errors = validateDoc(doc);
    if (errors.length) return { error: `Опубликовать нельзя: ${errors[0]}` };
    const res = await call<Publication>(`/api/v1/admin/pages/${key.slug}`, { method: "PUT", body: { doc } });
    if (!res.ok) return { error: res.code === "invalid_doc" ? "Пустую или слишком большую страницу опубликовать нельзя." : "API не принял страницу." };
    return { published: { at: res.data.publishedAt, stamp: stampOf(res.data.doc) } };
  });
}

export async function unpublish(key: DraftKey) {
  return toSite(key, async () => {
    const res = await call(`/api/v1/admin/pages/${key.slug}`, { method: "DELETE" });
    return res.ok ? {} : { error: "Не получилось снять страницу." };
  });
}

type EffectsResult = { effects?: Effect[]; error?: string };

async function shelf(change: (list: Effect[]) => Effect[]): Promise<EffectsResult> {
  await requireAdmin("/admin");
  try {
    return { effects: await changeEffects(change) };
  } catch (error) {
    if (error instanceof ModelError) return { error: error.message };
    console.error("effects failed", error);
    return { error: "Не получилось сохранить эффект. Подробности в журнале сервера." };
  }
}

export async function saveEffect(name: string, recipe: unknown) {
  return shelf((list) => {
    const clean = readRecipe(recipe);
    if (!clean) throw new ModelError("Такой эффект сохранить нельзя.");
    if (list.length >= MAX_EFFECTS) throw new ModelError("Своих эффектов уже слишком много: уберите лишние.");
    return [{ id: crypto.randomUUID(), name: String(name).trim().slice(0, 40) || "Мой эффект", ...clean }, ...list];
  });
}

export async function removeEffect(id: string) {
  return shelf((list) => list.filter((effect) => effect.id !== id));
}
