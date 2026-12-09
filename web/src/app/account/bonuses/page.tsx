import type { Metadata } from "next";
import { CopyLink } from "@/components/CopyLink";
import { LoyaltyScale } from "@/components/Loyalty";
import type { Rewards } from "@/lib/api";
import { date, rubles } from "@/lib/format";
import { must, requireUser } from "@/lib/session";
import { AccountNav } from "../AccountNav";
import styles from "../account.module.css";

export const metadata: Metadata = { title: "Скидки и бонусы" };

const reasons = { invite: "Друг купил по вашей ссылке", spent: "Оплата бонусами", refund: "Возврат заказа" };

export default async function BonusesPage() {
  await requireUser("/account/bonuses");
  const rewards = await must<Rewards>("/api/v1/me/rewards");
  return (
    <section className={`container ${styles.page}`}>
      <h1>Скидки и бонусы</h1>
      <AccountNav current="/account/bonuses" />

      <h2>Личная скидка</h2>
      <p className={styles.percent}>{rewards.percent}%</p>
      <p className={styles.text}>
        {rewards.nextPercent
          ? `До скидки ${rewards.nextPercent}% осталось купить на ${rubles(rewards.remaining)} ₽.`
          : "У вас максимальная личная скидка."}{" "}
        Она добавляется к акциям.
      </p>
      <LoyaltyScale current={rewards.percent} />

      <h2>Бонусы: {rubles(rewards.bonus)} ₽</h2>
      <p className={styles.text}>
        Друг, купивший курс по вашей ссылке, получает скидку {rubles(rewards.friendBonus)} ₽, а вы — столько же бонусами.
        Они спишутся при следующей покупке.
      </p>
      <CopyLink path={`/bigcourses?friend=${rewards.friendCode}`} />
      {rewards.history.length > 0 && (
        <ul className={styles.orders}>
          {rewards.history.map((entry, i) => (
            <li key={i}>
              <span>{date(entry.createdAt)}</span>
              <span>{reasons[entry.reason]}</span>
              <b>
                {entry.amount > 0 ? "+" : "−"}
                {rubles(Math.abs(entry.amount))} ₽
              </b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
