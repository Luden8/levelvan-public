import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { FavoritesProvider } from "@/components/Favorites";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { AuthModal } from "@/components/modals/AuthModal";
import { SearchModal } from "@/components/modals/SearchModal";
import { PromoBar } from "@/components/PromoBar";
import { brand } from "@/config/brand";
import { getCategories, getPromo } from "@/lib/api";
import { call, getCart, getUser } from "@/lib/session";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: `${brand.name}: ${brand.tagline}`, template: `%s | ${brand.name}` },
  description: brand.tagline,
};

const unavailable =
  <T,>(fallback: T) =>
  (error: unknown) => {
    console.error("header data unavailable", error);
    return fallback;
  };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Рендер только на запрос: иначе .catch ниже перехватит служебный сигнал Next при сборке.
  await connection();
  // Без этих данных шапка живёт; ошибку API покажет сама страница.
  const [categories, user, cart, promo] = await Promise.all([
    getCategories().catch(unavailable([])),
    getUser().catch(unavailable(null)),
    getCart().catch(unavailable(null)),
    getPromo().catch(unavailable(null)),
  ]);
  const favorites = user
    ? await call<{ slugs: string[] }>("/api/v1/me/favorites")
        .then((res) => (res.ok ? res.data.slugs : []))
        .catch(unavailable([] as string[]))
    : null;
  return (
    <html lang="ru" data-scroll-behavior="smooth">
      <body>
        <Header categories={categories} userName={user?.name ?? null} cartCount={cart?.items.length ?? 0} />
        <FavoritesProvider slugs={favorites}>
          <main>{children}</main>
        </FavoritesProvider>
        <Suspense>
          <AuthModal loggedIn={!!user} />
          <SearchModal />
        </Suspense>
        <Footer />
        {promo && <PromoBar promo={promo} courses={cart?.items.filter((i) => i.course.kind === "course").length ?? 0} />}
      </body>
    </html>
  );
}
