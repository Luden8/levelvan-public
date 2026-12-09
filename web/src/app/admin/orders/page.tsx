import Link from "next/link";
import { refundOrder } from "@/app/admin-actions";
import { requireAdmin } from "@/lib/admin";
import type { Order } from "@/lib/api";
import { date, rubles } from "@/lib/format";
import { must } from "@/lib/session";
import styles from "../admin.module.css";
import { ActionButton } from "../Confirm";

type List = { items: (Order & { email: string })[]; total: number; pages: number };

const statuses = { pending: "не оплачен", paid: "оплачен", refunded: "возвращён" };

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  await requireAdmin("/admin/orders");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const page = Math.max(1, Number(params.page) || 1);
  const list = await must<List>(`/api/v1/admin/orders?${new URLSearchParams({ q, page: String(page) })}`);
  const link = (n: number) => `/admin/orders?${new URLSearchParams({ q, page: String(n) })}`;

  return (
    <>
      <h1>Заказы</h1>
      <form className={styles.search} role="search">
        <input type="search" name="q" defaultValue={q} placeholder="Почта покупателя" aria-label="Найти заказ" />
        <button type="submit" className="btn">
          Найти
        </button>
      </form>
      <p className={styles.hint}>Найдено: {list.total}</p>
      <ul className={styles.records}>
        {list.items.map((order) => (
          <li key={order.id}>
            <p>
              <b>{rubles(order.total)} ₽</b> · {statuses[order.status]} · {date(order.createdAt)} · {order.email}
            </p>
            <p>{order.lines.map((l) => `${l.title} («${l.tariffName}»)`).join(", ")}</p>
            {order.status === "paid" && <ActionButton label="Вернуть деньги" ask="Точно вернуть и закрыть доступ?" run={refundOrder.bind(null, order.id)} />}
          </li>
        ))}
      </ul>
      {list.pages > 1 && (
        <nav className={styles.pages} aria-label="Страницы списка">
          {page > 1 && <Link href={link(page - 1)}>← Назад</Link>}
          <span>
            {page} из {list.pages}
          </span>
          {page < list.pages && <Link href={link(page + 1)}>Дальше →</Link>}
        </nav>
      )}
    </>
  );
}
