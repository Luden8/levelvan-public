import type { NextConfig } from "next";

// Адреса разделов повторяют оригинал, чтобы ссылки и поисковая выдача не сломались.
const practicums = {
  1: "holland",
  5: "impressionism",
  6: "lubov",
  7: "perovserov",
  9: "modern",
  11: "archmoscow",
  13: "picasso",
  17: "byzantinum",
  18: "icons",
  21: "photohistory",
  24: "european-art",
  25: "interiorstyles",
  26: "howtoread",
  27: "istorijakino",
};

const config: NextConfig = {
  poweredByHeader: false,
  // служебный значок режима разработки закрывал кнопки редактора
  devIndicators: false,
  async redirects() {
    return [
      { source: "/courses", destination: "/bigcourses", permanent: true },
      { source: "/courses/144", destination: "/courses/orthodoxycourse", permanent: true },
      // Практикумы открываются и по номеру.
      ...Object.entries(practicums).map(([id, alias]) => ({ source: `/edu/${id}`, destination: `/edu/${alias}`, permanent: true })),
      // Их форма отзыва о практикуме: у нас она на самой странице практикума.
      ...Object.entries(practicums).map(([id, alias]) => ({ source: `/account/reviewEdu/${id}`, destination: `/edu/${alias}`, permanent: false })),
      // Интерактивные версии уроков (серия-номер) гостю не открываются: как на
      // действующем сайте, ведут на подписку. Практикумы под /edu не задеты.
      { source: "/edu/:series([\\w-]+-\\d+)/:rest*", destination: "/plus", permanent: false },
    ];
  },
};

export default config;
