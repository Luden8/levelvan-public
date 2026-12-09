import styles from "./Stars.module.css";

export function Stars({ value }: { value: number }) {
  return (
    <span className={styles.stars} role="img" aria-label={`Оценка ${value} из 5`}>
      {"★".repeat(value)}
      <span>{"★".repeat(Math.max(0, 5 - value))}</span>
    </span>
  );
}
