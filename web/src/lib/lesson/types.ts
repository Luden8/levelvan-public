// Урок /pcontent как набор блоков. Те же поля в api/internal/lessons.
// Поля с суффиксом html — разметка внутри блока, API чистит её по белому списку.

/** eager — картинка первого экрана, грузится сразу. */
export type Picture = { src: string; alt: string; caption: string; badge: string; eager: boolean };

export type Block =
  | { type: "text"; html: string }
  | { type: "heading"; html: string }
  | { type: "key"; html: string }
  /** Вставка курса внутри раздела; обычно она стоит между разделами (course.after). */
  | { type: "offer" }
  | { type: "quote"; html: string; cite: string; long: boolean }
  | {
      type: "gallery";
      layout: "single" | "rows" | "strip";
      intro: string;
      pictures: Picture[];
      /** Общая подпись под всеми картинками. */
      captionHtml: string;
    };

export type Section = {
  /** Заголовок; пуст у уроков без оглавления. */
  title: string;
  /** Короткое название в оглавлении. */
  toc: string;
  blocks: Block[];
};

/** id не меняется при правках: на него ссылаются слова в тексте. */
export type Term = { id: number; name: string; definition: string };

export type Option = { html: string; right: boolean; reply: string };

export type Question = {
  /** Номер раздела, где искать ответ; 0 — без раздела. */
  section: number;
  by: string;
  /** Картинки и ролики к вопросу, как есть. */
  mediaHtml: string;
  text: string;
  options: Option[];
};

/** Курс по теме: плашка в шапке, вставка в тексте, блок в конце и полоса на телефоне. */
export type Course = {
  path: string;
  title: string;
  text: string;
  /** «7 лекций». */
  meta: string;
  /** После какого раздела стоит вставка; 0 — без неё. */
  after: number;
};

export type Person = { name: string; photo: string; role: string };

/** Часть блока автора, своя у каждого урока: какие курсы под ним показаны. */
export type Card = {
  /** «Автор статьи» или «Автор статьи и лектор курса». */
  label: string;
  coursesTitle: string;
  courses: { path: string; title: string; meta: string }[];
  coauthors: Person[];
};

export type Lesson = {
  /** «серия/часть», как в адресе /pcontent/…. */
  path: string;
  title: string;
  crumbs: string[];
  leadHtml: string;
  authorId: string;
  /** Что стоит в подписи после имени автора: должность или соавтор. */
  byline: string;
  card: Card;
  minutes: number;
  /** Пометка 18+. */
  adult: boolean;
  /** «Главное за минуту». */
  summary: string[];
  sections: Section[];
  terms: Term[];
  quiz: Question[];
  course: Course | null;
  published: boolean;
};

/** Автор, общий для всех своих уроков. */
export type Author = Person & {
  /** Номер на /lecturer/…; у авторов без страницы — их имя. */
  id: string;
  /** Есть ли страница лектора. */
  linked: boolean;
  stats: string[];
  quotes: { text: string; source: string }[];
};
