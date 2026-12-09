import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PayForm } from "@/components/PayForm";
import type { Order } from "@/lib/api";
import { rubles } from "@/lib/format";
import { call, requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Оплата" };

export default async function PayPage({ params }: PageProps<"/pay/[id]">) {
  const { id } = await params;
  await requireUser(`/pay/${id}`);
  const res = await call<Order>(`/api/v1/orders/${encodeURIComponent(id)}`);
  if (!res.ok) {
    if (res.status === 404) notFound();
    throw new Error(`API order: HTTP ${res.status}`);
  }
  if (res.data.status !== "pending") redirect("/account");
  return <PayForm orderId={res.data.id} total={rubles(res.data.total)} />;
}
