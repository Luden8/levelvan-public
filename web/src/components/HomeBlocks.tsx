/* eslint-disable @next/next/no-img-element */
import { SubscribeForm } from "./SubscribeForm";
import styles from "./HomeBlocks.module.css";

const facts = [
  { icon: "bf-lecturer", note: "Только проверенные лекторы", text: "29 тысяч отзывов на лекции и практикумы" },
  { icon: "bf-like", note: "Вам понравится", text: "4,9 из 5,0 средний рейтинг лекции" },
  { icon: "bf-many", note: "Есть из чего выбрать", text: "До 10 разных вебинаров в день" },
];

export function AboutBlock() {
  return (
    <section className={`${styles.about} ${styles.box}`}>
      <div className={styles.motto}>
        <p className={styles.label}>образовательный проект level one</p>
        <h2>Начните разбираться в сложных темах</h2>
        <p className={styles.with}>с самыми вдохновляющими экспертами</p>
      </div>
      <ul>
        {facts.map((fact) => (
          <li key={fact.icon}>
            <img src={`/media/blocks/${fact.icon}.webp`} alt="" width={53} height={53} />
            <div>
              <p>{fact.note}</p>
              <strong>{fact.text}</strong>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SubscribeBlock() {
  return (
    <section className={`${styles.subscribe} ${styles.box}`}>
      <div className={styles.text}>
        <p className={styles.label}>подписка</p>
        <h2>Подборки новых тем</h2>
        <p>
          Пишем два раза в неделю. В письмах рассказываем о скидках и о том, куда стоит сходить прямо сейчас. Даем
          полезные лайфхаки, знакомим с лекторами и форматами обучения.
        </p>
        <SubscribeForm />
      </div>
      <img src="/media/blocks/sbsc-culture.webp" alt="" width={307} height={307} loading="lazy" />
    </section>
  );
}
