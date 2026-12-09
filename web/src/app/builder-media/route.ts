// Загрузка картинки или шрифта в конструктор. Только администратор и только со своей же страницы.
import { saveFont, saveMedia } from "@/lib/builder/media";
import { getUser } from "@/lib/session";

const LIMIT = 8 * 1024 * 1024;
const FONT_LIMIT = 2 * 1024 * 1024;
const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || new URL(origin).host !== host) return fail(403, "Загружать можно только из конструктора.");
  if (!(await getUser())?.admin) return fail(403, "Нужен вход администратора.");
  // размер проверяем до чтения тела
  if (!(Number(request.headers.get("content-length")) <= LIMIT + 4096)) return fail(413, "Картинка больше 8 МБ.");

  const form = await request.formData();
  const upload = form.get("file");
  if (!(upload instanceof File) || upload.size > LIMIT) return fail(400, "Нет файла.");
  const title = String(form.get("title") ?? "").replace(/[\r\n<>]/g, " ").slice(0, 80);
  if (form.get("kind") === "font") {
    const font = upload.size <= FONT_LIMIT ? await saveFont(Buffer.from(await upload.arrayBuffer()), title.replace(/\.\w+$/, "") || "Свой шрифт") : null;
    return font ? Response.json(font) : fail(415, "Подходят шрифты WOFF2, WOFF, TTF и OTF до 2 МБ.");
  }
  const size = (name: string) => Math.min(Math.max(Math.round(Number(form.get(name)) || 0), 0), 20000);
  const media = await saveMedia(Buffer.from(await upload.arrayBuffer()), {
    title: title || "картинка",
    slug: String(form.get("slug") ?? "").replace(/[^\w-]/g, "").slice(0, 80),
    width: size("width"),
    height: size("height"),
  });
  return media ? Response.json(media) : fail(415, "Подходят только JPG, PNG, WebP и GIF.");
}
