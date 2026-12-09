import { redirect } from "next/navigation";
import { safeNext } from "@/lib/session";

// Вход живёт в окне поверх страницы; старые ссылки на /login ведут туда.
export default async function Page({ searchParams }: PageProps<"/login">) {
  redirect(`/?auth=login&next=${encodeURIComponent(safeNext((await searchParams).next))}`);
}
