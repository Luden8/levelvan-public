import { requireAdmin } from "@/lib/admin";
import { must } from "@/lib/session";
import styles from "../admin.module.css";
import { PromoForm, type Promocode } from "./PromoForm";

export default async function AdminPromocodesPage() {
  await requireAdmin("/admin/promocodes");
  const { items } = await must<{ items: Promocode[] }>("/api/v1/admin/promocodes");
  return (
    <>
      <h1>Промокоды</h1>
      <p className={styles.hint}>
        Промокод не складывается со скидкой акции: покупателю достаётся то, что выгоднее. Удалить код нельзя, только выключить.
      </p>
      {items.map((promo) => (
        <PromoForm key={promo.code} promo={promo} />
      ))}
      <PromoForm />
    </>
  );
}
