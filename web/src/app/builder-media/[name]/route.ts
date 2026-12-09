// Отдача загруженных картинок. Имя — отпечаток содержимого, поэтому кешируется навсегда.
import { readMedia } from "@/lib/builder/media";

export async function GET(_request: Request, { params }: RouteContext<"/builder-media/[name]">) {
  const media = await readMedia((await params).name);
  if (!media) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(media.bytes), {
    headers: { "Content-Type": media.type, "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
