import styles from "./Faq.module.css";

export function Faq({ items }: { items: { question: string; answer: string }[] }) {
  return (
    <section className={styles.faq}>
      <h2>Вопросы и ответы</h2>
      {items.map((item) => (
        <details key={item.question}>
          <summary>{item.question}</summary>
          <p>{item.answer}</p>
        </details>
      ))}
    </section>
  );
}
