import { requireAdmin } from "@/lib/admin";
import { date } from "@/lib/format";
import { must } from "@/lib/session";
import styles from "../admin.module.css";

type Mail = { id: number; to: string; subject: string; body: string; createdAt: string; sentAt: string | null; error: string };

export default async function AdminMailsPage() {
  await requireAdmin("/admin/mails");
  const { items } = await must<{ items: Mail[] }>("/api/v1/admin/mails");
  return (
    <>
      <h1>Письма</h1>
      <p className={styles.hint}>Последние 100. Пока почтовый сервер не подключён, письма никуда не уходят.</p>
      <ul className={styles.records}>
        {items.map((mail) => (
          <li key={mail.id}>
            <details>
              <summary>
                <b>{mail.subject}</b> · {mail.to} · {date(mail.createdAt)} ·{" "}
                {mail.sentAt ? "отправлено" : mail.error ? `ошибка: ${mail.error}` : "ждёт отправки"}
              </summary>
              <pre>{mail.body}</pre>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
