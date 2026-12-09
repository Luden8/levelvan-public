/* eslint-disable @next/next/no-img-element */
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { AllReviews } from "@/components/course/AllReviews";
import { Bloggers } from "@/components/course/Bloggers";
import { Bundle } from "@/components/course/Bundle";
import { Enroll } from "@/components/course/Enroll";
import { Faq } from "@/components/course/Faq";
import { Program } from "@/components/course/Program";
import { ReviewSlider } from "@/components/course/ReviewSlider";
import { Stats } from "@/components/course/Stats";
import { FavoriteButton } from "@/components/FavoriteButton";
import type { CourseDetail, Promo } from "@/lib/api";
import { isBoard } from "@/lib/builder/board";
import { fontFace } from "@/lib/builder/fonts";
import { keyframes, loopApart, motionCss } from "@/lib/builder/motion";
import { rubles } from "@/lib/format";
import { parse } from "@/lib/builder/rich";
import { animated, stageHeight } from "@/lib/builder/timeline";
import { nodeCss } from "@/lib/builder/style";
import type { Node, PageDoc, Source, Widget } from "@/lib/builder/types";
import { Motion } from "./Motion";
// объявления шрифтов набора: файл качается, только если шрифт на странице используется
import "./fonts.css";
import styles from "./PageView.module.css";

const FRAME_HEAD = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:"><meta name="viewport" content="width=device-width"><style>body{margin:0;font-family:system-ui,sans-serif}</style>`;

type Data = { course: CourseDetail; promo: Promo };
type Values = Record<string, unknown>;

/** {lecturer.name} → значение из данных; неизвестное остаётся пустым. */
function fill(text: string, values: Values) {
  return text.replace(/\{([a-z]+(?:\.[a-zA-Z]+)?)\}/g, (_, path: string) => {
    const value = path.split(".").reduce<unknown>((at, key) => (at && Object.hasOwn(at as Values, key) ? (at as Values)[key] : undefined), values);
    // оценку принято писать с десятыми: «5,0»
    if (typeof value === "number") return value.toLocaleString("ru-RU", { minimumFractionDigits: path.endsWith(".rating") ? 1 : 0 });
    return typeof value === "string" ? value : "";
  });
}

const colored = (text: string) =>
  parse(text).map(({ text, color }, i) => {
    if (!color) return text;
    return color === "accent" ? (
      <em key={i}>{text}</em>
    ) : (
      <span key={i} style={{ color }}>
        {text}
      </span>
    );
  });

/**
 * Тот же текст с раскраской, но слова (или буквы) по отдельности: у каждого своя очередь,
 * --k от 0 до 1. Буквы одного слова не разрываются переносом.
 */
function split(text: string, by: "words" | "letters") {
  const runs = parse(text).map((run) => ({ ...run, words: run.text.split(/(\s+)/) }));
  const count = (word: string) => (by === "letters" ? [...word].length : 1);
  const last = Math.max(1, runs.reduce((sum, run) => sum + run.words.reduce((n, word) => n + (word.trim() ? count(word) : 0), 0), 0) - 1);
  let at = 0;
  const piece = (content: string, key: number) => (
    <span key={key} className="lv-w" style={{ "--k": (at++ / last).toFixed(3) } as CSSProperties}>
      {content}
    </span>
  );
  return runs.map(({ color, words }, i) => {
    const inside = words.map((word, j) => {
      if (!word.trim()) return word;
      if (by === "words") return piece(word, j);
      return (
        <span key={j} className="lv-word">
          {[...word].map(piece)}
        </span>
      );
    });
    if (!color) return <Fragment key={i}>{inside}</Fragment>;
    return color === "accent" ? (
      <em key={i}>{inside}</em>
    ) : (
      <span key={i} style={{ color }}>
        {inside}
      </span>
    );
  });
}

/** Только свои пути, якоря и https: никаких javascript:. */
const safeUrl = (url: string) => (/^(\/(?!\/)|#|https:\/\/)/.test(url) ? url : "#");

function items(source: Source, { course }: Data): Values[] {
  if (source === "lessons") return course.lessons;
  if (source === "faq") return course.faq;
  if (source === "reviews") return course.reviews;
  return course.tariffs.map((t) => ({
    ...t,
    price: rubles(t.price.amount),
    oldPrice: rubles(t.price.baseAmount),
    features: t.features.join("\n"),
    access: t.period === -1 ? "Доступ навсегда" : t.period === 12 ? "Доступ на год" : t.period > 0 ? `Доступ на ${t.period} мес.` : "",
  }));
}

function widget(name: Widget, dark: boolean, { course, promo }: Data): ReactNode {
  const featured = course.reviews.filter((review) => review.featured);
  switch (name) {
    case "buy":
      return (
        <div className={styles.buy}>
          <a href="#fillform">Записаться на курс</a>
          <FavoriteButton slug={course.slug} title={course.title} />
          <a href="#fillform" aria-label="Купить в подарок" />
        </div>
      );
    case "stats":
      return <Stats course={course} />;
    case "program":
      return <Program course={course} dark={dark} />;
    case "lecturerReviews":
      return course.lecturer && <ReviewSlider reviews={featured} lecturer={course.lecturer} />;
    case "enroll":
      return <Enroll slug={course.slug} title={course.title} tariffs={course.tariffs} />;
    case "bundle":
      return <Bundle courses={course.bundle} promo={promo} />;
    case "faq":
      return <Faq items={course.faq} />;
    case "allReviews":
      return <AllReviews reviews={course.reviews.filter((review) => !review.featured)} />;
    case "bloggers":
      return <Bloggers course={course} />;
  }
}

export function PageView({ doc, ...data }: { doc: PageDoc } & Data) {
  const css: [string[], string[], string[]] = [[], [], []];
  const values: Values = { course: data.course, lecturer: data.course.lecturer ?? {} };
  let count = 0;
  const moving: string[] = [];
  let live = false; // есть ли что оживлять скриптом
  const faces = new Set<string>(); // загруженные шрифты
  // Кнопки «Записаться» ведут к тарифам, даже если якорь блоку не задали.
  const anchored = JSON.stringify(doc).includes('"anchor":"fillform"');

  // fluid: узел лежит на полотне, его размеры тянутся вместе с экраном
  // card: номер карточки в списке
  const render = (node: Node, scope: Values, key: number, fluid = false, card?: number, top = false): ReactNode => {
    const board = isBoard(node);
    const inner = fluid || board;
    const name = `lvp-${count++}`;
    // Два класса: стиль из макета должен побеждать общий класс узла.
    nodeCss(`.${styles.canvas} .${name}`, node, inner).forEach((rule, i) => css[i].push(rule));
    const selector = `.${styles.canvas} .${name}`;
    const timeline = top && node.type === "box" ? node.timeline : undefined;
    const pinned = !!(timeline?.pin && board);
    const sticky = [node.style, node.tablet, node.phone].some((style) => style?.sticky);
    // действиями управляет GreenSock в браузере: сюда он получает только их список
    const acts = animated(node);
    const by = node.type === "text" && node.motion?.by && (acts || node.motion.enter) ? node.motion.by : undefined;
    if (by) css[0].push(`.${styles.canvas} .${name} .lv-w,.${styles.canvas} .${name} .lv-word{display:inline-block}.${styles.canvas} .${name} .lv-word{white-space:nowrap}`);
    if (node.motion) {
      if (acts) {
        const { enter, loop, scroll, hover, ...rest } = node.motion;
        moving.push(motionCss(`.${styles.canvas}`, `.${name}`, rest, card !== undefined));
        moving.push(loopApart(`.${styles.canvas}`, `.${name}`, node.motion));
      } else moving.push(motionCss(`.${styles.canvas}`, `.${name}`, node.motion, card !== undefined));
    }
    const widths = [node.style, node.tablet, node.phone];
    for (const own of widths) {
      const face = own?.font && fontFace(own.font);
      if (face) faces.add(face);
    }
    const played = acts
      ? JSON.stringify({
          w: widths.map((own) => (own?.actions || own?.mask || own?.rotate !== undefined ? { actions: own.actions, mask: own.mask, rotate: own.rotate } : 0)),
          by,
          stagger: node.motion?.stagger,
        })
      : undefined;
    // то, что до начала спрятано или сдвинуто, не должно мелькнуть до запуска скрипта
    const waits = widths.some((own) => own?.actions?.some((action) => action.from && (action.from.opacity === 0 || action.from.crop === 100)));
    if (pinned) (["style", "tablet", "phone"] as const).forEach((width, i) => css[i].push(`${selector}{--lv-h:${stageHeight(node, width)}}`));
    // прилипшие карточки встают лесенкой, чтобы было видно стопку; секция — вплотную к верху
    if (sticky) css[0].push(`${selector}{--lv-stack:${card !== undefined ? 16 + card * 14 : top ? 0 : 24}px}`);
    live ||= !!(timeline || acts || sticky || node.motion);
    // data-n и data-kind: по ним редактор понимает, на что показали мышью и куда можно положить
    const common = { id: node.anchor?.replace(/[^\w-]/g, "") || undefined, "data-n": node.id, "data-kind": node.type, "data-motion": node.motion && !acts ? JSON.stringify(node.motion) : undefined, "data-sticky": sticky || undefined, "data-act": played, "data-wait": waits || undefined, "data-timeline": timeline ? (pinned ? "pin" : timeline.run) : undefined, "data-length": timeline?.length };
    switch (node.type) {
      case "box": {
        const element = (
          <div key={key} {...common} data-board={board || undefined} data-stage={pinned || undefined} className={`${styles.box} ${board ? styles.board : ""} ${pinned ? styles.stage : ""} ${name}`}>
            {node.children?.map((child, i) => render(child, scope, i, inner))}
          </div>
        );
        if (!pinned) return element;
        // высокая дорожка даёт прокрутке ход, а сама сцена стоит на экране
        return (
          <div key={key} data-scene className={styles.track} style={{ "--lv-length": timeline!.length } as CSSProperties}>
            {element}
          </div>
        );
      }
      case "text": {
        const Tag = node.tag ?? "p";
        return (
          <Tag key={key} {...common} className={`${styles.text} ${name}`}>
            {by ? split(fill(node.text, scope), by) : colored(fill(node.text, scope))}
          </Tag>
        );
      }
      case "image":
        return <img key={key} {...common} className={`${styles.image} ${name}`} src={safeUrl(fill(node.src, scope))} alt={fill(node.alt ?? "", scope)} />;
      case "link":
        return (
          <a key={key} {...common} className={`${styles.link} ${name}`} href={safeUrl(node.href)}>
            {fill(node.text, scope)}
          </a>
        );
      case "repeat":
        return (
          <div key={key} {...common} className={`${styles.box} ${name}`}>
            {items(node.source, data)
              .slice(0, node.limit)
              .map((item, i) => (
                <Fragment key={i}>{render(node.item, { ...scope, item, index: i + 1 }, i, inner, i)}</Fragment>
              ))}
          </div>
        );
      case "widget":
        return (
          <div key={key} {...common} id={common.id ?? (node.name === "enroll" && !anchored ? "fillform" : undefined)} className={`${styles.box} ${name}`}>
            {widget(node.name, !!node.dark, data)}
          </div>
        );
      case "drawing":
        // Как картинка SVG безопасен: скрипты и внешние ссылки в нём не работают.
        return <img key={key} {...common} className={`${styles.image} ${name}`} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(node.svg)}`} alt={node.alt ?? ""} />;
      case "interactive":
        // sandbox без allow-same-origin: у вставки нет ни кук, ни страницы; CSP закрывает сеть.
        return <iframe key={key} {...common} className={`${styles.frame} ${name}`} title={node.title ?? "Интерактив"} sandbox="allow-scripts" srcDoc={`${FRAME_HEAD}${node.html}`} />;
    }
  };

  const body = data.course && doc.sections.map((section, i) => render(section, values, i, false, undefined, true));
  const [desktop, tablet, phone] = css.map((rules) => rules.join(""));
  return (
    <div className={styles.page} data-lv-page>
      <style dangerouslySetInnerHTML={{ __html: `${[...faces].join("")}${desktop}@container (max-width:1023px){${tablet}}@container (max-width:639px){${phone}}${moving.length ? keyframes + moving.join("") : ""}` }} />
      <div className={styles.canvas}>{body}</div>
      {live && <Motion />}
    </div>
  );
}
