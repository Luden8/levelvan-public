"use client";

import { createContext, useContext, useState } from "react";
import { toggleFavorite } from "@/app/member-actions";

type Favorites = { guest: boolean; has: (slug: string) => boolean; set: (slug: string, on: boolean) => Promise<boolean> };

const Context = createContext<Favorites>({ guest: true, has: () => false, set: async () => false });

export const useFavorites = () => useContext(Context);

/** `slugs` равен null у гостя. Состояние общее: один товар бывает на странице дважды. */
export function FavoritesProvider({ slugs, children }: { slugs: string[] | null; children: React.ReactNode }) {
  // Свои нажатия поверх того, что пришло с сервера.
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const value: Favorites = {
    guest: slugs === null,
    has: (slug) => changed[slug] ?? slugs?.includes(slug) ?? false,
    set: async (slug, on) => {
      setChanged((c) => ({ ...c, [slug]: on }));
      const ok = await toggleFavorite(slug, on).catch(() => false);
      if (!ok) setChanged((c) => ({ ...c, [slug]: !on }));
      return ok;
    },
  };
  return <Context value={value}>{children}</Context>;
}
