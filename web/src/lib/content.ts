// Перенесённые контентные страницы (tools/import/pages.mjs). Только для сервера.
import path from "node:path";
import { unpack, useLocalImages, withLocalImages, type Landing } from "./landing";

export type LegacyContent = { kind: "legacy"; title: string; css: "main" | "product"; html: string };
export type TildaContent = Landing & { kind: "tilda"; title: string; extra?: string[] };

/** null: такой страницы нет. */
export async function readContent(url: string): Promise<LegacyContent | TildaContent | null> {
  if (!/^[\w-]+(\/[\w-]+)*$/.test(url)) return null;
  const file = path.join(process.cwd(), "src/content/pages", `${url.replace(/\//g, "__")}.json.gz`);
  const content = await unpack<LegacyContent | TildaContent>(file);
  if (!content) return null;
  if (content.kind === "tilda") return withLocalImages(content);
  return { ...content, html: await useLocalImages(content.html) };
}
