// Лендинги курсов: блоки Tilda, перенесённые tools/import. Только для сервера.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";

export type Slot = "course_stats_app" | "review_slider_app" | "course-program" | "how_course_works_app" | "enroll_course_app";
export type Segment =
  | { html: string }
  | { slot: Slot; theme: string }
  | { slot: "faq"; theme: string; items: { question: string; answer: string }[] };
export type Landing = {
  attrs: Record<string, string>;
  css: string;
  shared: string[];
  libs: string[];
  segments: Segment[];
  /** Вкладки: из каждого ряда виден блок с номером active, кнопки в menus переключают. */
  tabs?: { menus: string[]; rows: string[][]; active: number };
};

const inflate = promisify(gunzip);

// Тот же шаблон, что в tools/import/images.mjs.
const TILDA = /(?:https?:)?(?:\\?\/){2}(?:[\w-]+\.tildacdn\.com|(?:admin\.)?levelvan\.ru)(?:\\?\/)(?:\\\/|[^"'<>\s\\&()]|&(?!quot;))*?\.(?:png|jpe?g|jfif|webp|svg|gif|woff2?)(?![\w.])/gi;

let copies: Promise<Record<string, string>> | undefined;

/** Локальные копии картинок; пусто, пока их не скачали (тогда грузятся с CDN Tilda). */
function localCopies() {
  copies ??= readFile(path.join(process.cwd(), "public/landing-media/manifest.json"), "utf8").then(
    (text) => JSON.parse(text) as Record<string, string>,
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      copies = undefined; // скачают позже — заметим без перезапуска
      return {};
    },
  );
  return copies;
}

/** Подставляет локальные копии вместо адресов CDN. */
export async function useLocalImages(text: string) {
  const local = await localCopies();
  return text.replace(TILDA, (url) => local[url] ?? url);
}

export async function unpack<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse((await inflate(await readFile(file))).toString("utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function withLocalImages<T extends Landing>(landing: T): Promise<T> {
  return {
    ...landing,
    css: await useLocalImages(landing.css),
    segments: await Promise.all(landing.segments.map(async (s) => ("html" in s ? { html: await useLocalImages(s.html) } : s))),
  };
}

/** null: у курса нет своего лендинга. */
export async function readLanding(slug: string): Promise<Landing | null> {
  if (!/^[\w-]+$/.test(slug)) return null;
  const landing = await unpack<Landing>(path.join(process.cwd(), "src/content/landings", `${slug}.json.gz`));
  return landing && withLocalImages(landing);
}
