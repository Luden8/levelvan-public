// Только для сервера. Черновики с историей: файлы в web/.drafts, в базу переедут на этапе 4.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { modernize } from "./legacy";
import { ensureIds } from "./ops";
import { getPublication } from "./published";
import type { PageDoc } from "./types";

export type Message = { role: "user" | "assistant" | "note"; text: string };
export type Draft = { versions: { doc: PageDoc; note: string }[]; current: number; chat: Message[] };

export type DraftKey = { slug: string; variant: string };

export const validKey = ({ slug, variant }: DraftKey) => /^[\w-]{1,80}$/.test(slug) && /^\w{0,20}$/.test(variant);
const name = ({ slug, variant }: DraftKey) => `${slug}${variant ? `.${variant}` : ""}.json`;
// Папки названы прямо в каждом пути: иначе сборщик Next втягивает в сборку весь проект.
const drafts = (file: string) => path.join(process.cwd(), ".drafts", file);
const parse = async <T>(text: Promise<string>) =>
  text.then(
    (value) => JSON.parse(value) as T,
    (error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    },
  );

/** Нет черновика — берём то, что на сайте, потом заготовку из репозитория, потом чистый лист. */
export async function loadDraft(key: DraftKey): Promise<Draft> {
  const saved = await parse<Draft>(readFile(drafts(name(key)), "utf8"));
  if (saved) return { ...saved, versions: saved.versions.map((version) => ({ ...version, doc: modernize(version.doc) })) };
  const published = key.variant ? null : (await getPublication(key.slug))?.doc;
  const template = published ?? (await parse<PageDoc>(readFile(path.join(process.cwd(), "src/content/builder", name(key)), "utf8")));
  const doc = ensureIds(modernize(structuredClone(template) ?? { sections: [] }));
  return { versions: [{ doc, note: "Начало" }], current: 0, chat: [] };
}

const queue = new Map<string, Promise<unknown>>();

/** Изменения одного черновика идут по очереди, чтобы не затирать друг друга. */
export function updateDraft(key: DraftKey, change: (draft: Draft) => void): Promise<Draft> {
  const id = name(key);
  const next = (queue.get(id) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const draft = await loadDraft(key);
      change(draft);
      draft.chat = draft.chat.slice(-60);
      // ручные правки мелкие и частые: короткая история быстро вытеснила бы сборку AI
      const extra = draft.versions.length - 200;
      if (extra > 0) {
        draft.versions.splice(0, extra);
        draft.current -= extra;
      }
      await mkdir(path.join(process.cwd(), ".drafts"), { recursive: true });
      await writeFile(drafts(`${id}.tmp`), JSON.stringify(draft));
      await rename(drafts(`${id}.tmp`), drafts(id));
      return draft;
    });
  queue.set(id, next);
  return next;
}

export const currentDoc = (draft: Draft) => draft.versions[draft.current].doc;

/** Новая версия отрезает то, что было отменено. */
export function addVersion(draft: Draft, doc: PageDoc, note: string) {
  draft.versions = [...draft.versions.slice(0, draft.current + 1), { doc, note }];
  draft.current = draft.versions.length - 1;
}
