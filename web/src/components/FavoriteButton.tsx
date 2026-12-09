"use client";

import { openAuth } from "@/components/modals/open";
import { useFavorites } from "./Favorites";
import styles from "./FavoriteButton.module.css";

export function FavoriteButton({ slug, title }: { slug: string; title: string }) {
  const favorites = useFavorites();
  const on = favorites.has(slug);
  return (
    <div className={styles.wrap}>
      <button
        type="button"
        aria-pressed={on}
        aria-label={`${on ? "Убрать из избранного" : "В избранное"}: «${title}»`}
        onClick={() => (favorites.guest ? openAuth("login", location.pathname) : favorites.set(slug, !on))}
      >
        <svg viewBox="0 0 24 22" width="24" height="22" aria-hidden="true">
          <path d="M12 21S1 14.4 1 7a6 6 0 0 1 11-3.3A6 6 0 0 1 23 7c0 7.4-11 14-11 14Z" fill="currentColor" />
        </svg>
      </button>
    </div>
  );
}
