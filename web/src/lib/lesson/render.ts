// Разметка урока, как на действующем сайте: те же классы и атрибуты, на которых стоят
// article.css и runtime.js. Один код на страницу, предпросмотр в админке и сверку с
// оригиналом (tools/import/lessons-check.mjs запускает этот файл прямо в Node, поэтому
// здесь только `import type`).
import type { Author, Block, Card, Lesson, Question } from "./types";

const esc = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function plural(n: number, one: string, few: string, many: string) {
  const [d, h] = [n % 10, n % 100];
  return `${n} ${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
}

const svg = (name: string, size: number, shape: string) =>
  `<svg class="mx-i mx-i-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;

const CLOCK = svg("clock", 16, '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>');
const LIST = svg("list", 16, '<path d="M9 7h11M9 12h11M9 17h11"/><path d="M4.5 7h.01M4.5 12h.01M4.5 17h.01"/>');
const RIGHT = svg("right", 18, '<path d="M5 12h14M13 6l6 6-6 6"/>');
const CHECK = svg("check", 14, '<path d="M5 12.5l4.5 4.5L19 7.5"/>');
const CROSS = svg("cross", 14, '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>');

/** Оглавление, прогресс и «Главное за минуту» есть у уроков с разделами. */
export const isRich = (lesson: Lesson) => lesson.summary.length > 0 || lesson.sections.some((s) => s.title);

function gallery(block: Extract<Block, { type: "gallery" }>) {
  const strip = block.layout === "strip";
  const cells = block.pictures
    .map((p, i) => {
      const badge = p.badge ? `<span class="mx-gal__badge" aria-hidden="true">${esc(p.badge)}</span>` : "";
      const lazy = p.eager ? "" : ' loading="lazy"';
      const caption = p.caption ? `<p class="mx-gal__cap">${esc(p.caption)}</p>` : "";
      return `<div class="mx-gal__cell${strip && i === 0 ? " is-current" : ""}"><button type="button" class="mx-gal__pic" data-mx-zoom><img src="${esc(p.src)}" alt="${esc(p.alt)}"${lazy} decoding="async">${badge}</button>${caption}</div>`;
    })
    .join("");
  const n = block.pictures.length;
  const bar = strip
    ? `<div class="mx-gal__bar"><span class="mx-gal__count" aria-live="polite"><span data-mx-gal-n>1</span> из ${n}</span><span class="mx-gal__nav"><button type="button" class="mx-gal__arrow" data-mx-gal-step="-1" aria-label="Предыдущая картинка" disabled>‹</button><button type="button" class="mx-gal__arrow" data-mx-gal-step="1" aria-label="Следующая картинка">›</button></span></div><div class="mx-gal__thumbs">${block.pictures
        .map(
          (p, i) =>
            `<button type="button" class="mx-gal__thumb" data-mx-gal-go="${i}" aria-label="Картинка ${i + 1}" aria-current="${i === 0}"><img src="${esc(p.src)}" alt="" loading="lazy" decoding="async"></button>`,
        )
        .join("")}</div>`
    : "";
  const intro = block.intro ? `<p class="mx-gal__intro">${esc(block.intro)}</p>` : "";
  const caption = block.captionHtml ? `<figcaption class="mx-gal__text" data-mx-gal-text>${block.captionHtml}</figcaption>` : "";
  return `<figure class="mx-gal mx-gal--${block.layout}" data-mx-gal="${block.layout}">${intro}<div class="mx-gal__cells">${cells}</div>${bar}${caption}</figure>`;
}

function blockHtml(block: Block, offer: string) {
  switch (block.type) {
    case "offer":
      return offer;
    case "text":
      return `<div class="mx-text">${block.html}</div>`;
    case "heading":
      return `<h3 class="mx-h3">${block.html}</h3>`;
    case "key":
      return `<aside class="mx-key"><p class="mx-key__label">Коротко</p>${block.html}</aside>`;
    case "quote":
      return `<blockquote class="mx-quote${block.long ? " mx-quote--long" : ""}">${block.html}${block.cite ? `<cite>${esc(block.cite)}</cite>` : ""}</blockquote>`;
    case "gallery":
      return gallery(block);
  }
}

function question(lesson: Lesson, q: Question, i: number) {
  const section = q.section ? lesson.sections[q.section - 1] : undefined;
  const from = section ? ` data-sec="mx-s${q.section}" data-sec-n="${q.section}" data-sec-name="${esc(section.title)}"` : "";
  const options = q.options
    .map(
      (o) =>
        `<button type="button" class="mx-opt" data-ok="${o.right ? 1 : 0}"><span class="mx-opt__mark" aria-hidden="true">${CHECK}${CROSS}</span><span>${o.html}</span></button>`,
    )
    .join("");
  const replies = q.options.map((o, j) => (o.reply ? `<p class="mx-fb" data-i="${j}" hidden>${esc(o.reply)}</p>` : "")).join("");
  const by = q.by ? `<p class="mx-q__by">${esc(q.by)}</p>` : "";
  return `<div class="mx-q" data-mx-q="${i}"${from}>${by}<h3 class="mx-q__text">${esc(q.text)}</h3>${q.mediaHtml}<div class="mx-q__opts" role="group" aria-label="Варианты ответа">${options}</div><div aria-live="polite">${replies}</div></div>`;
}

function lecturer(author: Author, card: Card) {
  const link = `/lecturer/${esc(author.id)}`;
  const stats = author.stats.length ? `<p class="mx-lect__stats">${author.stats.map((s) => `<span>${esc(s)}</span>`).join("")}</p>` : "";
  const image = author.photo ? `<img src="${esc(author.photo)}" alt="" width="112" height="112" loading="lazy">` : "";
  const photo = !image
    ? ""
    : author.linked
      ? `<a class="mx-lect__photo" href="${link}" data-goal="pcontent_lecturer" tabindex="-1" aria-hidden="true">${image}</a>`
      : `<span class="mx-lect__photo" aria-hidden="true">${image}</span>`;
  const name = author.linked ? `<a href="${link}" data-goal="pcontent_lecturer">${esc(author.name)}</a>` : esc(author.name);
  const role = author.role ? `<p class="mx-lect__role">${esc(author.role)}</p>` : "";
  const quotes = author.quotes.length
    ? `<div class="mx-lect__quotes">${author.quotes.map((q) => `<figure class="mx-lect__q"><blockquote>${esc(q.text)}</blockquote><figcaption>${esc(q.source)}</figcaption></figure>`).join("")}</div>`
    : "";
  const courses = card.courses.length
    ? `<p class="mx-lect__sub">${esc(card.coursesTitle || "Курсы автора")}</p><div class="mx-lcards">${card.courses.map((c) => `<a class="mx-lcard" href="${esc(c.path)}" data-goal="pcontent_author_course"><span class="mx-lcard__t">${esc(c.title)}</span><span class="mx-lcard__m">${esc(c.meta)}</span></a>`).join("")}</div>`
    : "";
  const all = author.linked ? `<a class="mx-arrow" href="${link}" data-goal="pcontent_lecturer">Все курсы ${RIGHT}</a>` : "";
  const coauthors = card.coauthors
    .map(
      (p) =>
        `<div class="mx-lect__co"><p class="mx-label">Соавтор статьи</p><div class="mx-lect__head">${p.photo ? `<span class="mx-lect__photo" aria-hidden="true"><img src="${esc(p.photo)}" alt="" width="72" height="72" loading="lazy"></span>` : ""}<h3>${esc(p.name)}</h3></div>${p.role ? `<p class="mx-lect__role">${esc(p.role)}</p>` : ""}</div>`,
    )
    .join("");
  const label = card.coauthors.length ? "Авторы статьи" : "Автор статьи";
  return `<section class="mx-lect" aria-label="${label}"><p class="mx-label">${esc(card.label || "Автор статьи")}</p><div class="mx-lect__head">${photo}<div><h2>${name}</h2>${stats}</div></div>${role}${quotes}${courses}${all}${coauthors}</section>`;
}

const ABOUT = `<section class="mx-about" aria-label="О Level One"><p class="mx-label">Образовательный проект Level One</p><h2>Level One — точка входа в сложные темы</h2><p class="mx-about__text">Level One — онлайн-лекторий. Мы помогаем разобраться в сложных темах: истории, искусстве, философии, музыке и не только. Лекции проходят вживую онлайн, лектору можно задать вопрос, а у каждого курса есть чат с участниками и лектором.</p><div class="mx-about__facts"><p><b>4,9 из 5</b><span>средняя оценка лекций</span></p><p><b>30 тысяч</b><span>отзывов слушателей</span></p><p><b>Вживую</b><span>лекции идут онлайн, лектору можно задать вопрос</span></p></div><a class="mx-arrow" href="/bigcourses" data-goal="pcontent_all_courses">Все курсы Level One ${RIGHT}</a></section>`;

/** Всё содержимое `<div class="mx" data-mx-article>`. */
export function renderLesson(lesson: Lesson, author: Author | null) {
  const { course, summary, sections, terms, quiz } = lesson;
  const rich = isRich(lesson);
  const titled = sections.filter((s) => s.title).length;
  const counts = [titled && plural(titled, "раздел", "раздела", "разделов"), quiz.length && plural(quiz.length, "вопрос", "вопроса", "вопросов")].filter(Boolean);

  const name = !author
    ? ""
    : author.linked
      ? `<a href="/lecturer/${esc(author.id)}" data-goal="pcontent_lecturer">${esc(author.name)}</a>`
      : esc(author.name);
  const byline = author ? `<span>Текст: ${name}${esc(lesson.byline)}</span>` : "";
  const meta = [
    byline,
    lesson.minutes ? `<span>${CLOCK} ${lesson.minutes} мин чтения</span>` : "",
    counts.length ? `<span>${LIST} ${counts.join(", ")}</span>` : "",
    lesson.adult ? '<span class="mx-age" title="Для читателей старше 18 лет">18+</span>' : "",
  ].join(" ");
  const crumbs = lesson.crumbs.map(esc).join(' <span aria-hidden="true">·</span>');
  const heroCourse = course
    ? `<p class="mx-hcourse"><span class="mx-hcourse__t">Курс по теме — «${esc(course.title)}»</span> <a class="mx-hcourse__a" href="${esc(course.path)}" data-goal="pcontent_course_hero">Посмотреть программу ${RIGHT}</a></p>`
    : "";
  const hero = `<div class="mx-hero"><div class="mx-hero__in"><p class="mx-crumbs">${crumbs}</p><h1>${esc(lesson.title)}</h1>${lesson.leadHtml ? `<div class="mx-lead">${lesson.leadHtml}</div>` : ""}<p class="mx-meta">${meta}</p>${heroCourse}</div></div>`;

  const offer = course
    ? `<aside class="mx-offer" data-mx-mid aria-label="Курс по теме"><p class="mx-offer__label"><span class="mx-label">Курс по теме</span>${course.meta ? `<span class="mx-offer__meta">${esc(course.meta)}</span>` : ""}</p><p class="mx-offer__title">${esc(course.title)}</p>${course.text ? `<p class="mx-offer__text">${esc(course.text)}</p>` : ""}<a class="mx-arrow" href="${esc(course.path)}" data-goal="pcontent_course_mid">Посмотреть программу ${RIGHT}</a></aside>`
    : "";
  const prose = sections
    .map((s, i) => {
      const id = s.title ? ` id="mx-s${i + 1}"` : "";
      const title = s.title ? `<h2>${esc(s.title)}</h2>` : "";
      return `<section class="mx-sec"${id}>${title}${s.blocks.map((b) => blockHtml(b, offer)).join("")}</section>${course?.after === i + 1 ? offer : ""}`;
    })
    .join("");

  const termList = terms.length
    ? `<section class="mx-terms" id="mx-terminy" aria-labelledby="mx-terminy-h"><h2 id="mx-terminy-h">Термины из статьи</h2><dl class="mx-terms__list">${terms.map((t) => `<div class="mx-terms__item" data-term-def="mx-term-${t.id}"><dt id="mx-term-${t.id}">${esc(t.name)}</dt><dd>${esc(t.definition)}</dd></div>`).join("")}</dl></section>`
    : "";
  const test = quiz.length
    ? `<section class="mx-quiz" id="mx-proverka"><h2>Проверьте себя</h2><p class="mx-quiz__intro">После каждого ответа покажем объяснение.</p>${quiz.map((q, i) => question(lesson, q, i)).join("")}<div class="mx-quiz__score" data-mx-score hidden><p>Верных ответов: <span data-mx-right>0</span> из ${quiz.length}.</p><div class="mx-reread" data-mx-reread hidden><p class="mx-reread__t">Стоит перечитать</p><ul></ul></div></div></section>`
    : "";

  const end = course
    ? `<section class="mx-course" data-mx-end aria-label="Курс по теме"><p class="mx-label">Курс по теме</p><h2 class="mx-course__title">${esc(course.title)}</h2>${course.text ? `<p class="mx-course__text">${esc(course.text)}</p>` : ""}${course.meta ? `<p class="mx-course__meta">${esc(course.meta)}</p>` : ""}<a class="mx-btn" href="${esc(course.path)}" data-goal="pcontent_course_end">Посмотреть программу ${RIGHT}</a></section>`
    : "";
  const body = `<div class="mx-body"><div data-mx-body><article class="mx-prose">${prose}</article>${termList}${test}</div>${end}${author ? lecturer(author, lesson.card) : ""}${ABOUT}</div>`;

  let now = "";
  let rail = "";
  let top = "";
  if (rich) {
    const links = [
      summary.length ? '<li><a href="#mx-glavnoe" data-mx-scroll="mx-glavnoe">Главное за минуту</a></li>' : "",
      ...sections.map((s, i) => (s.title ? `<li><a href="#mx-s${i + 1}" data-mx-scroll="mx-s${i + 1}">${esc(s.toc || s.title)}</a></li>` : "")),
      terms.length
        ? `<li><a href="#mx-terminy" data-mx-scroll="mx-terminy" data-mx-label="Термины"><span>Термины<span class="mx-toc__n"> · ${terms.length}</span></span></a></li>`
        : "",
      quiz.length ? '<li><a href="#mx-proverka" data-mx-scroll="mx-proverka">Проверьте себя</a></li>' : "",
    ].join("");
    now = `<p class="mx-now"><span class="mx-now__sec" data-mx-current>${esc(lesson.title)}</span><span class="mx-now__r"><span data-mx-pct>0%</span><a href="#mx-toc" data-mx-scroll="mx-toc">Оглавление</a></span></p>`;
    rail = `<aside class="mx-rail"><nav class="mx-toc" id="mx-toc" aria-label="Оглавление"><p class="mx-toc__head"><span class="mx-toc__title">Оглавление</span><span class="mx-toc__pct">Прочитано <span data-mx-pct>0%</span></span></p><div class="mx-toc__bar" aria-hidden="true"></div><ol>${links}</ol></nav></aside>`;
    top = summary.length
      ? `<section class="mx-summary" id="mx-glavnoe"><h2>Главное за минуту</h2><ul class="mx-dash">${summary.map((s) => `<li>${s}</li>`).join("")}</ul></section>`
      : "";
  }

  const bar = course
    ? `<div class="mx-bar" data-mx-bar hidden aria-label="Курс по теме"><p class="mx-bar__t">Курс по теме: <b>${esc(course.title)}</b></p><a class="mx-btn mx-btn--sm" href="${esc(course.path)}" data-goal="pcontent_course_bar">Программа</a><button class="mx-bar__x" type="button" data-mx-bar-close aria-label="Скрыть">×</button></div>`
    : "";

  return `${hero}${now}<div class="mx-grid${rich ? "" : " mx-grid--plain"}">${rail}${top}${body}</div>${bar}`;
}
