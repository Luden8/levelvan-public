import type { Metadata } from "next";
import { ResetForm } from "./ResetForm";

// Токен из письма не должен уйти с адресом на другие сайты или в поиск.
export const metadata: Metadata = { title: "Новый пароль", referrer: "no-referrer", robots: { index: false, follow: false } };

export default async function ResetPage({ searchParams }: PageProps<"/password/reset">) {
  const { token } = await searchParams;
  return <ResetForm token={typeof token === "string" ? token : ""} />;
}
