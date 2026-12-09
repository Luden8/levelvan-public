// Только для сервера. Просьба менеджера → правки → проверка → новая версия черновика.
import type { CourseDetail } from "@/lib/api";
import { listMedia } from "../media";
import { applyOperations, OperationError } from "../ops";
import { addVersion, currentDoc, loadDraft, updateDraft, type DraftKey } from "../store";
import type { PageDoc } from "../types";
import { validateDoc } from "../validate";
import { ask, ModelError } from "./model";
import { buildRequest, pictures, SYSTEM } from "./prompt";

/** Выдуманный адрес картинки — это дыра на странице. */
function unknownPictures(doc: PageDoc, course: CourseDetail, available: Map<string, string>) {
  return [...pictures([doc], course).keys()].filter((url) => !available.has(url)).map((url) => `Картинки «${url}» нет в списке доступных.`);
}

export async function assist(key: DraftKey, course: CourseDetail, request: string, selected: string) {
  const draft = await loadDraft(key);
  const doc = currentDoc(draft);
  const available = pictures(draft.versions.map((v) => v.doc), course);
  for (const media of (await listMedia()).filter((item) => item.slug === key.slug).slice(0, 40)) {
    available.set(media.url, `загружено менеджером: «${media.title}», ${media.width}×${media.height}`);
  }
  const prompt = buildRequest({ course, doc, available, chat: draft.chat, selected, request });

  let correction = "";
  for (let attempt = 0; ; attempt++) {
    const { reply, operations } = await ask(SYSTEM, prompt + correction);
    let next = doc;
    let errors: string[];
    try {
      next = applyOperations(doc, operations);
      errors = [...validateDoc(next), ...unknownPictures(next, course, available)];
    } catch (error) {
      if (!(error instanceof OperationError)) throw error;
      errors = [error.message];
    }
    if (!errors.length) {
      return updateDraft(key, (fresh) => {
        if (JSON.stringify(currentDoc(fresh)) !== JSON.stringify(doc)) throw new ModelError("Пока AI работал, страницу изменили. Повторите просьбу.");
        fresh.chat.push({ role: "user", text: request }, { role: "assistant", text: reply });
        if (operations.length) addVersion(fresh, next, request);
      });
    }
    console.warn("ai edit rejected", errors);
    if (attempt >= 2) throw new ModelError("AI не смог внести правку без ошибок. Попробуйте описать иначе или по частям.");
    correction = `\n\nТвой прошлый ответ не прошёл проверку, страница не изменена. Твои правки: ${JSON.stringify(operations).slice(0, 40_000)}\nОшибки:\n${errors.join("\n")}\nПришли исправленный полный список правок. Менеджер об этой попытке не знает: в reply о ней не упоминай.`;
  }
}
