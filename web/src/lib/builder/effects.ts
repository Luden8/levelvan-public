// Только для сервера. Мои эффекты: одна полка на все курсы, файлом рядом с черновиками
// (в своей папке, чтобы не совпасть с черновиком курса). В базу переедет вместе с ними.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { triggerFor, whens, type Effect, type Recipe } from "./timeline";
import { action } from "./validate";

export const MAX_EFFECTS = 60;

const folder = () => path.join(process.cwd(), ".drafts", "library");
const file = (name = "effects.json") => path.join(process.cwd(), ".drafts", "library", name);

/** Приходит из браузера, поэтому берём только то, что разрешено, и ничего сверх. */
export function readRecipe(value: unknown): Recipe | null {
  const { when, actions, mask, by, stagger } = (value ?? {}) as Recipe;
  if (!Object.hasOwn(whens, when) || !Array.isArray(actions) || !actions.length || actions.length > 20) return null;
  if (!actions.every((one) => action(one) && (one.on ?? "main") === triggerFor(when) && one.source === undefined)) return null;
  if (mask !== undefined && !["left", "bottom", "window", "circle"].includes(mask)) return null;
  if (by !== undefined && by !== "words" && by !== "letters") return null;
  return { when, actions, ...(mask ? { mask } : {}), ...(by ? { by } : {}), ...(stagger === true ? { stagger } : {}) };
}

export const listEffects = (): Promise<Effect[]> =>
  readFile(file(), "utf8").then(
    (text) => JSON.parse(text) as Effect[],
    (error) => {
      if (error.code === "ENOENT") return [];
      throw error;
    },
  );

let queue: Promise<unknown> = Promise.resolve();

/** Изменения идут по очереди, чтобы не затирать друг друга. */
export function changeEffects(change: (list: Effect[]) => Effect[]): Promise<Effect[]> {
  const next = queue
    .catch(() => {})
    .then(async () => {
      const list = change(await listEffects());
      await mkdir(folder(), { recursive: true });
      await writeFile(file("effects.json.tmp"), JSON.stringify(list));
      await rename(file("effects.json.tmp"), file());
      return list;
    });
  queue = next;
  return next;
}
