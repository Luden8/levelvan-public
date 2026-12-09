import type { Metadata } from "next";
import Link from "next/link";
import { removeFromCart } from "@/app/shop-actions";
import { CheckoutButton, PromocodeForm } from "@/components/CartForms";
import { Cover } from "@/components/Cover";
import { AuthButton } from "@/components/modals/AuthButton";
import { rubles, statusLabel } from "@/lib/format";
import { getCart, getUser } from "@/lib/session";
import styles from "./cart.module.css";

export const metadata: Metadata = { title: "Корзина" };

export default async function CartPage() {
  const [cart, user] = await Promise.all([getCart(), getUser()]);

  if (!cart || cart.items.length === 0) {
    return (
      <section className={`container ${styles.empty}`}>
        <h1>В корзине пока пусто</h1>
        <Link href="/bigcourses" className="btn">
          Выбрать курс
        </Link>
      </section>
    );
  }

  const owned = cart.items.some((item) => item.owned);

  return (
    <section className={`container ${styles.layout}`}>
      <div>
        <h1>Ваш заказ</h1>
        <ul className={styles.items}>
          {cart.items.map((item) => (
            <li key={item.course.slug}>
              <Cover course={item.course} className={styles.cover} />
              <div className={styles.info}>
                <Link href={item.course.path}>{item.course.title}</Link>
                <p>
                  Тариф «{item.tariffName}» · {statusLabel(item.course.status, item.course.startsAt)}
                </p>
                {item.owned && <p className={styles.warning}>Этот курс уже есть в вашем кабинете. Уберите его из корзины.</p>}
                <form action={removeFromCart}>
                  <input type="hidden" name="courseSlug" value={item.course.slug} />
                  <button type="submit" aria-label={`Убрать «${item.course.title}»`}>
                    убрать
                  </button>
                </form>
              </div>
              <p className={styles.price}>
                {rubles(item.price.amount)} ₽{item.price.discountPercent > 0 && <s>{rubles(item.price.baseAmount)}</s>}
              </p>
            </li>
          ))}
        </ul>
      </div>

      <aside className={styles.summary}>
        <PromocodeForm applied={cart.promocode} />
        {cart.promoIdle && (
          <p className={styles.login} role="status">
            Промокод не суммируется со скидкой акции, а она выгоднее.
          </p>
        )}
        <dl>
          <div>
            <dt>Товары на сумму</dt>
            <dd>{rubles(cart.subtotal)} ₽</dd>
          </div>
          {cart.saleDiscount > 0 && (
            <div>
              <dt>Скидка распродажи</dt>
              <dd>−{rubles(cart.saleDiscount)} ₽</dd>
            </div>
          )}
          {cart.promoDiscount > 0 && (
            <div>
              <dt>Промокод</dt>
              <dd>−{rubles(cart.promoDiscount)} ₽</dd>
            </div>
          )}
          {cart.loyaltyDiscount > 0 && (
            <div>
              <dt>Личная скидка {cart.loyaltyPercent}%</dt>
              <dd>−{rubles(cart.loyaltyDiscount)} ₽</dd>
            </div>
          )}
          {cart.friendDiscount > 0 && (
            <div>
              <dt>Скидка от друга</dt>
              <dd>−{rubles(cart.friendDiscount)} ₽</dd>
            </div>
          )}
          {cart.bonusSpent > 0 && (
            <div>
              <dt>Бонусы</dt>
              <dd>−{rubles(cart.bonusSpent)} ₽</dd>
            </div>
          )}
          <div className={styles.total}>
            <dt>Итого</dt>
            <dd data-testid="total">{rubles(cart.total)} ₽</dd>
          </div>
        </dl>
        {owned ? (
          <p className={styles.warning}>Чтобы продолжить, уберите уже купленные курсы.</p>
        ) : user ? (
          <CheckoutButton />
        ) : (
          <>
            <AuthButton mode="register" next="/cart" className="btn">
              Зарегистрироваться и оплатить
            </AuthButton>
            <p className={styles.login}>
              Уже есть аккаунт? <AuthButton next="/cart">Войдите</AuthButton>
            </p>
          </>
        )}
      </aside>
    </section>
  );
}
