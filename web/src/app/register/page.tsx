import { redirect } from "next/navigation";
import { safeNext } from "@/lib/session";

// Вход живёт в окне поверх страницы; старые ссылки на /register ведут туда.
export default async function Page({ searchParams }: PageProps<"/register">) {
  redirect(`/?auth=register&next=${encodeURIComponent(safeNext((await searchParams).next))}`);
}
