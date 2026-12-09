import type { Metadata } from "next";
import styles from "@/app/account/account.module.css";
import { CopyLink } from "@/components/CopyLink";
import { AuthButton } from "@/components/modals/AuthButton";
import type { Rewards } from "@/lib/api";
import { getUser, must } from "@/lib/session";

export const metadata: Metadata = { title: "Реферальная программа Level One" };

export default async function ReferralPage() {
  const rewards = (await getUser()) ? await must<Rewards>("/api/v1/me/rewards") : null;
  return (
    <section className={`container ${styles.page}`}>
      <h1>Пригласите друга</h1>
      <p className={styles.text}>
        Проходить курсы с друзьями веселее и эффективнее. При оплате по вашей ссылке друг получит скидку 700 ₽ на курс, а вы —
        700 ₽, которые сможете потратить на следующие курсы и лекции.
      </p>
      {rewards ? (
        <CopyLink path={`/bigcourses?friend=${rewards.friendCode}`} />
      ) : (
        <p className={styles.text}>
          Чтобы получить свою ссылку, <AuthButton next="/referral">войдите в личный кабинет</AuthButton>.
        </p>
      )}
    </section>
  );
}
