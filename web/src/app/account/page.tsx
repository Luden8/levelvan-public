import type { Metadata } from "next";
import Link from "next/link";
import { logout } from "@/app/auth-actions";
import { Cover } from "@/components/Cover";
import type { MyCourse, Order } from "@/lib/api";
import { date, plural, rubles, statusLabel } from "@/lib/format";
import { must, requireUser } from "@/lib/session";
import { AccountNav } from "./AccountNav";
import styles from "./account.module.css";

export const metadata: Metadata = { title: "Личный кабинет" };

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const user = await requireUser("/account");
  const [{ items: courses }, { items: orders }] = await Promise.all([
    must<{ items: MyCourse[] }>("/api/v1/me/courses"),
    must<{ items: Order[] }>("/api/v1/me/orders"),
  ]);
  const paid = orders.filter((order) => order.status !== "pending");
  const pending = orders.find((order) => order.status === "pending" && order.lines.every((line) => !courses.some((c) => c.course.slug === line.courseSlug)));
  const justPaid = (await searchParams).paid === "1";

  return (
    <section className={`container ${styles.page}`}>
      <header>
        <div>
          <h1>{user.name}</h1>
          <p>{user.email}</p>
        </div>
        {user.admin && (
          <Link href="/admin" className={styles.underline}>
            Управление сайтом
          </Link>
        )}
        <form action={logout}>
          <button type="submit" className={styles.link}>
            Выйти
          </button>
        </form>
      </header>

      <AccountNav current="/account" />

      {justPaid && (
        <p className={styles.notice} role="status">
          Оплата прошла. Курсы уже в кабинете.
        </p>
      )}
      {pending && (
        <p className={styles.notice}>
          Есть неоплаченный заказ на {rubles(pending.total)} ₽. <Link href={`/pay/${pending.id}`}>Оплатить</Link>
        </p>
      )}

      <h2>Мои курсы</h2>
      {courses.length === 0 ? (
        <p>
          Пока курсов нет. <Link href="/bigcourses" className={styles.underline}>Выбрать курс</Link>
        </p>
      ) : (
        <ul className={styles.courses}>
          {courses.map(({ course, tariffName, completed }) => (
            <li key={course.slug}>
              <Link href={`/account/courses/${course.slug}`}>
                <Cover course={course} className={styles.cover} />
                <div>
                  <h3>{course.title}</h3>
                  <p>
                    {tariffName} · {statusLabel(course.status, course.startsAt)}
                  </p>
                  <progress value={completed} max={course.lessonsCount} />
                  <p>
                    {completed} из {plural(course.lessonsCount, "лекции", "лекций", "лекций")}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {paid.length > 0 && (
        <>
          <h2>Покупки</h2>
          <ul className={styles.orders}>
            {paid.map((order) => (
              <li key={order.id}>
                <span>{date(order.paidAt!)}</span>
                <span>
                  {order.lines.map((line) => (line.previousTariff ? `${line.title}: тариф «${line.tariffName}»` : line.title)).join(", ")}
                  {order.status === "refunded" && " — возврат"}
                </span>
                <b>{rubles(order.total)} ₽</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
