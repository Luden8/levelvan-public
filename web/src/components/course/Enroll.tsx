"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { addToCartWithPromocode, type ShopState } from "@/app/shop-actions";
import { FavoriteButton } from "@/components/FavoriteButton";
import { brand } from "@/config/brand";
import type { Tariff } from "@/lib/api";
import { rubles } from "@/lib/format";
import styles from "./Enroll.module.css";

const periodLabel = (period: number) => (period === -1 ? "доступ навсегда" : period === 12 ? "доступ на год" : `доступ на ${period} мес.`);

/** Одна карточка на название тарифа; сроки доступа переключаются внутри неё. */
function TariffCard({ slug, variants, title }: { slug: string; variants: Tariff[]; title: string }) {
  const [index, setIndex] = useState(0);
  const [promo, setPromo] = useState(false);
  const [note, setNote] = useState("");
  const [state, action, pending] = useActionState<ShopState, FormData>(addToCartWithPromocode, { error: "" });
  const tariff = variants[index];
  const popular = variants.some((v) => v.popular);

  return (
    <article className={popular ? styles.popular : undefined}>
      {popular && <p className={styles.badge}>Популярный выбор</p>}
      <h3>{tariff.name}</h3>
      <div className={styles.favorite}>
        <FavoriteButton slug={slug} title={title} />
      </div>
      <ul>
        {tariff.features.map((feature) => (
          <li key={feature} className={/Плюс/.test(feature) ? styles.plus : undefined}>
            {feature}
          </li>
        ))}
      </ul>

      {variants.length > 1 && (
        <div className={styles.periods} role="radiogroup" aria-label="Срок доступа">
          {variants.map((variant, i) => (
            <button key={variant.code} type="button" role="radio" aria-checked={i === index} onClick={() => setIndex(i)}>
              {periodLabel(variant.period)}
            </button>
          ))}
        </div>
      )}

      <div className={styles.price} data-testid="tariff-price">
        {tariff.price.discountPercent > 0 && (
          <p>
            <s>{rubles(tariff.price.baseAmount)}</s>
            <span>—{tariff.price.discountPercent}%</span>
          </p>
        )}
        <strong>{rubles(tariff.price.amount)} ₽</strong>
      </div>

      <form action={action}>
        <input type="hidden" name="courseSlug" value={slug} />
        <input type="hidden" name="tariffCode" value={tariff.code} />
        {promo ? (
          <input name="code" className={styles.code} placeholder="Промокод" aria-label="Промокод" maxLength={40} autoFocus />
        ) : (
          <button type="button" className={styles.small} onClick={() => setPromo(true)}>
            Ввести промокод
          </button>
        )}
        <Link href="/loyalty" className={styles.loyalty}>
          Узнайте о скидках по программе лояльности
        </Link>
        <p className={styles.parts}>
          <b>долями</b> 4 платежа по {rubles(Math.floor(tariff.price.amount / 400) * 100)} ₽
        </p>
        <button type="submit" className={styles.buy} disabled={pending}>
          Купить
        </button>
        <button type="button" className={styles.gift} onClick={() => setNote("Подарки ещё не перенесены.")}>
          Купить в подарок
        </button>
        <p className={styles.note} role="status">
          {state.error || note}
        </p>
      </form>
    </article>
  );
}

export function Enroll({ slug, title, tariffs }: { slug: string; title: string; tariffs: Tariff[] }) {
  const groups = Map.groupBy(tariffs, (tariff) => tariff.name);
  return (
    <section className={styles.enroll}>
      <h2>Записаться на курс</h2>
      <div className={styles.cards}>
        {[...groups].map(([name, variants]) => (
          <TariffCard key={name} slug={slug} title={title} variants={variants} />
        ))}
      </div>
      <a className={styles.telegram} href={brand.telegram} target="_blank" rel="noreferrer">
        Задать вопрос в телеграм
      </a>
    </section>
  );
}
