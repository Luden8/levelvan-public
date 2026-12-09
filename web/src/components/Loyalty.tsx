import styles from "@/app/account/account.module.css";
import { rubles } from "@/lib/format";

// Ступени те же, что в api/internal/shop: нужны и гостю, у которого своих данных нет.
export const LEVELS = [
  [2, 1],
  [3, 3001],
  [4, 7001],
  [5, 12001],
  [6, 22001],
  [7, 37001],
  [8, 57001],
  [9, 85001],
  [10, 130001],
] as const;

export function LoyaltyScale({ current }: { current: number }) {
  return (
    <ol className={styles.scale}>
      {LEVELS.map(([percent, from]) => (
        <li key={percent} aria-current={percent === current ? "true" : undefined}>
          <b>−{percent}%</b>
          от {rubles(from * 100)} ₽
        </li>
      ))}
    </ol>
  );
}
