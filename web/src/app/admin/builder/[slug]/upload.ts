// Картинка перед отправкой: крупную уменьшаем, из фото убираем служебные данные (там бывает геометка).
import type { Media, OwnFont } from "@/lib/builder/media";

const MAX_SIDE = 2400;

async function prepare(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("Не получилось прочитать картинку. Подходят JPG, PNG, WebP и GIF.");
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  // GIF не трогаем: перерисовка убила бы анимацию
  if (file.type === "image/gif" || (scale === 1 && file.type !== "image/jpeg")) return { blob: file as Blob, width: bitmap.width, height: bitmap.height };
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  return { blob: await canvas.convertToBlob({ type: "image/webp", quality: 0.9 }), width, height };
}

export async function upload(file: File, slug: string): Promise<Media> {
  const { blob, width, height } = await prepare(file);
  const form = new FormData();
  form.set("file", blob, "image");
  form.set("title", file.name);
  form.set("slug", slug);
  form.set("width", String(width));
  form.set("height", String(height));
  return send(form, "Не получилось загрузить картинку.");
}

export function uploadFont(file: File): Promise<OwnFont> {
  const form = new FormData();
  form.set("kind", "font");
  form.set("file", file);
  form.set("title", file.name);
  return send(form, "Не получилось загрузить шрифт.");
}

async function send(form: FormData, failure: string) {
  const response = await fetch("/builder-media", { method: "POST", body: form });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? failure);
  return data;
}
