"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { brand } from "@/config/brand";
import { categoryColors } from "@/config/categories";
import type { Category } from "@/lib/api";
import { AuthButton } from "./modals/AuthButton";
import { openSearch } from "./modals/open";
import { BurgerIcon, CartIcon, ChevronIcon, CoursesIcon, GiftIcon, RecordingsIcon, SearchIcon, TimetableIcon } from "./icons";
import styles from "./Header.module.css";

const catalog = [
  { href: "/bigcourses", label: "Онлайн-курсы", Icon: CoursesIcon },
  { href: "/recordings", label: "Видеозаписи", Icon: RecordingsIcon },
  { href: "/timetable", label: "Расписание", Icon: TimetableIcon },
];

const sections = [
  { href: "/gift", label: "В подарок", Icon: GiftIcon },
  { href: "/page/corporate", label: "Компаниям" },
  { href: "/lecturers", label: "Лекторы" },
];

type Props = { categories: Category[]; userName: string | null; cartCount: number };

export function Header({ categories, userName, cartCount }: Props) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);

  const cart = (
    <Link href="/cart" className={styles.icon} aria-label={`Корзина, курсов: ${cartCount}`}>
      <CartIcon />
      {cartCount > 0 && <span className={styles.badge}>{cartCount}</span>}
    </Link>
  );
  const account = userName ? (
    <Link href="/account" className={styles.signin}>
      {userName.split(" ")[0]}
    </Link>
  ) : (
    <AuthButton className={styles.signin}>Войти</AuthButton>
  );

  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link href="/" className={styles.logo}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-header.svg" alt={brand.name} width={120} height={64} />
        </Link>

        <nav className={styles.menu} aria-label="Основное меню">
          <div className={styles.dropdown}>
            <Link href="/bigcourses" className={styles.menuLink}>
              Курсы
              <ChevronIcon size={18} />
            </Link>
            <ul>
              {catalog.map(({ href, label, Icon }) => (
                <li key={href}>
                  <Link href={href} onClick={(e) => e.currentTarget.blur()}>
                    <Icon />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {sections.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className={styles.menuLink}>
              {Icon && <Icon size={16} />}
              {label}
            </Link>
          ))}
        </nav>

        <div className={styles.tools}>
          <button type="button" className={styles.icon} aria-label="Поиск по курсам" onClick={openSearch}>
            <SearchIcon />
          </button>
          {cart}
          {account}
        </div>

        <button type="button" className={styles.burger} aria-expanded={open} aria-controls="mobile-menu" aria-label="Меню" onClick={() => setOpen(!open)}>
          <BurgerIcon />
        </button>
      </div>

      <div id="mobile-menu" className={styles.mobile} hidden={!open}>
        <div className={styles.mobileTop}>
          {account}
          {cart}
        </div>
        <form action="/search" className={styles.mobileSearch} role="search">
          <SearchIcon size={16} />
          <input type="search" name="query" required placeholder="Поиск" aria-label="Поиск" />
        </form>
        <nav aria-label="Мобильное меню">
          {[...catalog, ...sections].map(({ href, label, Icon }) => (
            <Link key={href} href={href} onClick={() => setOpen(false)}>
              {href === "/gift" && Icon && <Icon size={16} />}
              {label}
            </Link>
          ))}
        </nav>
        <p className={styles.contacts}>
          <a href={brand.telegram}>Телеграм</a>
          <a href={`mailto:${brand.email}`}>{brand.email}</a>
          <a href={`tel:${brand.phone.replace(/[^+\d]/g, "")}`}>{brand.phone}</a>
        </p>
      </div>

      <nav className={styles.categories} aria-label="Темы">
        {categories.filter((c) => !c.hidden).map((category) => (
          <Link
            key={category.slug}
            href={`/category/${category.slug}`}
            aria-current={pathname === `/category/${category.slug}` ? "page" : undefined}
            style={{ "--hover": categoryColors[category.slug] } as React.CSSProperties}
          >
            {category.name}
          </Link>
        ))}
      </nav>
    </header>
  );
}
