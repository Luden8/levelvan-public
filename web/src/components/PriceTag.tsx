import type { Price } from "@/lib/api";
import { rubles } from "@/lib/format";
import styles from "./PriceTag.module.css";

export function PriceTag({ price, large = false }: { price: Price; large?: boolean }) {
  const discounted = price.discountPercent > 0;
  return (
    <div className={large ? styles.large : styles.row}>
      <span className={styles.amount}>{rubles(price.amount)} ₽</span>
      {discounted && (
        <>
          <span className={styles.percent}>−{price.discountPercent}%</span>
          <s className={styles.base}>{rubles(price.baseAmount)}</s>
        </>
      )}
    </div>
  );
}
