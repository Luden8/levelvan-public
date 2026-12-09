// Только для сервера. Загруженные картинки и шрифты: файлы в web/.uploads, в хранилище переедут на этапе 4.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export type Media = { url: string; title: string; slug: string; width: number; height: number };

export const mediaTypes = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" } as const;
const fontTypes = { woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" } as const;

/** Загруженный шрифт: адрес файла и как его называть в списке. */
export type OwnFont = { url: string; title: string };

/** Тип узнаём по содержимому: имени файла и тому, что прислал браузер, верить нельзя. */
function extension(bytes: Buffer): keyof typeof mediaTypes | null {
  const at = (from: number, to: number) => bytes.subarray(from, to).toString("latin1");
  if (at(0, 3) === "\xff\xd8\xff") return "jpg";
  if (at(0, 8) === "\x89PNG\r\n\x1a\n") return "png";
  if (at(0, 4) === "RIFF" && at(8, 12) === "WEBP") return "webp";
  if (at(0, 6) === "GIF87a" || at(0, 6) === "GIF89a") return "gif";
  return null;
}

// Папка названа прямо в каждом пути: иначе сборщик Next втягивает в сборку весь проект.
const file = (name: string) => path.join(process.cwd(), ".uploads", name);

async function index<T>(name: string): Promise<T[]> {
  try {
    return JSON.parse(await readFile(file(name), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export const listMedia = () => index<Media>("index.json");
export const listFonts = () => index<OwnFont>("fonts.json");

let queue: Promise<unknown> = Promise.resolve();

/** Кладёт файл под отпечатком содержимого и ставит его первым в свой список. */
async function keep<T extends { url: string }>(list: string, name: string, bytes: Buffer, item: T) {
  await mkdir(path.join(process.cwd(), ".uploads"), { recursive: true });
  await writeFile(file(name), bytes);
  const next = queue
    .catch(() => {})
    .then(async () => {
      const others = (await index<T>(list)).filter((other) => other.url !== item.url);
      await writeFile(file(`${list}.tmp`), JSON.stringify([item, ...others]));
      await rename(file(`${list}.tmp`), file(list));
    });
  queue = next;
  await next;
  return item;
}

const nameOf = (bytes: Buffer, ext: string) => `${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}.${ext}`;

/** null: это не шрифт. Тип тоже узнаём по содержимому. */
export async function saveFont(bytes: Buffer, title: string): Promise<OwnFont | null> {
  const head = bytes.subarray(0, 4).toString("latin1");
  const ext = head === "wOF2" ? "woff2" : head === "wOFF" ? "woff" : head === "OTTO" ? "otf" : head === "\x00\x01\x00\x00" ? "ttf" : null;
  if (!ext) return null;
  const name = nameOf(bytes, ext);
  return keep("fonts.json", name, bytes, { url: `/builder-media/${name}`, title });
}

/** null: это не картинка из разрешённых. */
export async function saveMedia(bytes: Buffer, about: Omit<Media, "url">): Promise<Media | null> {
  const ext = extension(bytes);
  if (!ext) return null;
  const name = nameOf(bytes, ext);
  return keep("index.json", name, bytes, { url: `/builder-media/${name}`, ...about });
}

export async function readMedia(name: string) {
  const types = { ...mediaTypes, ...fontTypes };
  const ext = /^[a-f0-9]{32}\.(jpg|png|webp|gif|woff2|woff|ttf|otf)$/.exec(name)?.[1] as keyof typeof types | undefined;
  if (!ext) return null;
  try {
    return { bytes: await readFile(file(name)), type: types[ext] };
  } catch {
    return null;
  }
}
