import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/app/account/account.module.css";
import { LoyaltyScale } from "@/components/Loyalty";
import { AuthButton } from "@/components/modals/AuthButton";
import type { Rewards } from "@/lib/api";
import { getUser, must } from "@/lib/session";

export const metadata: Metadata = { title: "Программа лояльности Level One" };

export default async function LoyaltyPage() {
  const rewards = (await getUser()) ? await must<Rewards>("/api/v1/me/rewards") : null;
  return (
    <section className={`container ${styles.page}`}>
      <h1>Программа лояльности Level One</h1>
      <p className={styles.text}>Ваша скидка растет с вашими знаниями. С каждой покупкой на Level One увеличивается ваш бонус.</p>
      {rewards ? (
        <p className={styles.text}>
          Ваша текущая скидка — <b>{rewards.percent}%</b>.{" "}
          <Link href="/account/bonuses" className={styles.underline}>
            Подробнее
          </Link>
        </p>
      ) : (
        <p className={styles.text}>
          <AuthButton next="/loyalty">Войдите</AuthButton>, чтобы увидеть вашу личную скидку.
        </p>
      )}
      <LoyaltyScale current={rewards?.percent ?? 0} />
      <p className={styles.text}>При первой покупке вы получаете скидку 2%, максимальная — 10%.</p>
      <p className={styles.text}>Личная скидка суммируется с акциями.</p>
    </section>
  );
}
