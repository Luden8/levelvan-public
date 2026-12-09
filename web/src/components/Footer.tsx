/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { brand } from "@/config/brand";
import { SubscribeForm } from "./SubscribeForm";
import styles from "./Footer.module.css";

const links = [
  { href: "/bigcourses", label: "Курсы" },
  { href: "/lecturers", label: "Лекторы" },
  { href: "/gift", label: "В подарок" },
  { href: "/page/vacancy", label: "Вакансии" },
  { href: "/page/vacancy#lektors", label: "Стать лектором" },
  { href: "/agreement", label: "Пользовательское соглашение" },
];

const social = [
  { href: brand.telegram, label: "Телеграм", icon: "telegram" },
  { href: brand.vk, label: "ВКонтакте", icon: "vk" },
  { href: brand.youtube, label: "Youtube", icon: "youtube" },
];

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.body}>
        <div className={styles.grid}>
          <div className={styles.about}>
            <Link href="/" className={styles.logo} aria-label={brand.name} />
            <p>
              По вопросам обращайтесь&nbsp;на
              <br />
              <a href={`mailto:${brand.email}`}>{brand.email}</a>
              <br />
              Или по телефону
              <br />
              <a href={`tel:${brand.phone.replace(/[^+\d]/g, "")}`}>{brand.phone}</a>
            </p>
          </div>
          <nav className={styles.links} aria-label="Меню в подвале">
            <h4>{brand.name}</h4>
            {links.map((link) => (
              <Link key={link.href} href={link.href}>
                {link.label}
              </Link>
            ))}
          </nav>
          <div className={styles.social}>
            <h4>Мы в соцсетях</h4>
            {social.map((item) => (
              <a key={item.icon} href={item.href} target="_blank" rel="noreferrer" aria-label={item.label}>
                <img src={`/brand/${item.icon}.svg`} alt="" width={18} height={18} />
                <span>{item.label}</span>
              </a>
            ))}
          </div>
          <div className={styles.subscribe}>
            <h4>Подписка</h4>
            <p>Узнавайте о новых курсах и лекциях первым</p>
            <SubscribeForm compact />
          </div>
        </div>
      </div>
    </footer>
  );
}
