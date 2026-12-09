import Link from "next/link";
import { moderateReview } from "@/app/admin-actions";
import { requireAdmin } from "@/lib/admin";
import type { MemberReview } from "@/lib/api";
import { date } from "@/lib/format";
import { must } from "@/lib/session";
import styles from "../admin.module.css";
import { ActionButton } from "../Confirm";

const tabs = [
  ["new", "Новые"],
  ["published", "Опубликованные"],
  ["rejected", "Отклонённые"],
] as const;

export default async function AdminReviewsPage({ searchParams }: PageProps<"/admin/reviews">) {
  await requireAdmin("/admin/reviews");
  const raw = (await searchParams).status;
  const status = tabs.find(([value]) => value === raw)?.[0] ?? "new";
  const { items } = await must<{ items: MemberReview[] }>(`/api/v1/admin/reviews?status=${status}`);
  return (
    <>
      <h1>Отзывы</h1>
      <nav className={styles.pages} aria-label="Состояние отзывов">
        {tabs.map(([value, title]) => (
          <Link key={value} href={`/admin/reviews?status=${value}`} aria-current={value === status ? "page" : undefined}>
            {title}
          </Link>
        ))}
      </nav>
      {items.length === 0 && <p>Здесь пусто.</p>}
      <ul className={styles.records}>
        {items.map((r) => (
          <li key={r.id}>
            <p>
              <b>{"★".repeat(r.rating)}</b> · {r.subject}
              {r.lecture > 0 && `, лекция ${r.lecture}`} · {r.author} ({r.email}) · {date(r.createdAt)}
              {r.private && " · просили не публиковать"}
            </p>
            <p>{r.text || "Только оценка, без текста."}</p>
            <div className={styles.actions}>
              {status !== "published" && !r.private && r.text && <ActionButton label="Опубликовать" run={moderateReview.bind(null, r.id, "published")} />}
              {status !== "rejected" && <ActionButton label={status === "published" ? "Снять с сайта" : "Отклонить"} run={moderateReview.bind(null, r.id, "rejected")} />}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
