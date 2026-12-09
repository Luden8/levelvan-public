import { AddToCart } from "@/components/CartForms";
import { PriceTag } from "@/components/PriceTag";
import type { CourseDetail } from "@/lib/api";
import styles from "./RecordingBuy.module.css";

export function RecordingBuy({ course }: { course: CourseDetail }) {
  const tariff = course.tariffs[0];
  if (!tariff) return null;
  return (
    <div id="buy" className={styles.buy}>
      <p className={styles.label}>стоимость</p>
      <PriceTag price={tariff.price} large />
      <AddToCart courseSlug={course.slug} tariffCode={tariff.code} />
      <p>Сразу после оплаты откроется доступ к записи в личном кабинете.</p>
    </div>
  );
}
