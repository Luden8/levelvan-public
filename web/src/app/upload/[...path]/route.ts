// Сюда попадают только файлы, которых нет в public/upload (в том числе добавленные
// после запуска). Переадресация, а не проксирование: наши cookie чужому серверу не уходят.
import { originalUrl } from "@/lib/lesson/media";

export async function GET(request: Request) {
  const { pathname } = new URL(request.url);
  const target = originalUrl(pathname);
  // На самом levelvan.ru переадресация вернулась бы сюда же.
  const host = (request.headers.get("host") ?? "").split(":")[0];
  if (new URL(target).hostname === host) return new Response("Not found", { status: 404 });
  return Response.redirect(target, 302);
}
