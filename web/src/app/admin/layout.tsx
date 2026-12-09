import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import styles from "./admin.module.css";

export const metadata: Metadata = { title: "Управление сайтом", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin("/admin");
  return (
    <div className={`container ${styles.page}`}>
      <nav aria-label="Разделы управления">
        <Link href="/admin">Курсы и цены</Link>
        <Link href="/admin/promo">Акция</Link>
        <Link href="/admin/belts">Подборки</Link>
        <Link href="/admin/lessons">Уроки</Link>
        <Link href="/admin/orders">Заказы</Link>
        <Link href="/admin/promocodes">Промокоды</Link>
        <Link href="/admin/reviews">Отзывы</Link>
        <Link href="/admin/mails">Письма</Link>
      </nav>
      {children}
    </div>
  );
}
