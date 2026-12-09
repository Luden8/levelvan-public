import Link from "next/link";
import styles from "./account.module.css";

const sections = [
  ["/account", "Мои курсы"],
  ["/account/favorites", "Избранное"],
  ["/account/recommendations", "Рекомендации"],
  ["/account/bonuses", "Скидки и бонусы"],
] as const;

export function AccountNav({ current }: { current: (typeof sections)[number][0] }) {
  return (
    <nav className={styles.nav} aria-label="Разделы кабинета">
      {sections.map(([href, title]) => (
        <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>
          {title}
        </Link>
      ))}
    </nav>
  );
}
