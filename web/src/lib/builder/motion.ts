// Движение элементов: названия для меню и CSS, которым оно сделано. Всё из готовых наборов,
// поэтому ничего чужого в CSS не попадает. Что уже видно на экране, отмечает components/builder/Motion.tsx.
//
// Чтобы эффекты складывались, каждый берёт свои свойства: появление и наведение — translate, scale
// и filter, постоянное движение и прокрутка — transform (поэтому вместе их нельзя).
import type { Motion } from "./types";

export const motionNames = {
  enter: { fade: "Проявиться", up: "Снизу", down: "Сверху", left: "Слева", right: "Справа", zoom: "Увеличиться", blur: "Из дымки", wipe: "Шторкой" },
  loop: { float: "Парит", pulse: "Пульсирует", sway: "Качается", spin: "Вращается" },
  scroll: { slow: "Отстаёт", fast: "Обгоняет", grow: "Растёт", turn: "Поворачивается", slide: "Едет вбок", reveal: "Проявляется" },
  hover: { lift: "Приподнимается", grow: "Увеличивается", glow: "Светится", bright: "Светлеет" },
  speed: { slow: "Медленно", fast: "Быстро" },
} as const;

const enters: Record<NonNullable<Motion["enter"]>, string> = {
  fade: "opacity:0",
  up: "opacity:0;translate:0 48px",
  down: "opacity:0;translate:0 -48px",
  left: "opacity:0;translate:-64px 0",
  right: "opacity:0;translate:64px 0",
  zoom: "opacity:0;scale:.82",
  blur: "opacity:0;filter:blur(14px)",
  // не до нуля: полностью обрезанный элемент браузер считает ещё не показавшимся
  wipe: "opacity:0;clip-path:inset(0 99% 0 0)",
};

/** Длительность в секундах, ход и кадры. */
const loops: Record<NonNullable<Motion["loop"]>, [number, string, string]> = {
  float: [4.5, "ease-in-out", "50%{transform:translateY(-14px)}"],
  pulse: [3, "ease-in-out", "50%{transform:scale(1.05)}"],
  sway: [4, "ease-in-out", "0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}"],
  spin: [18, "linear", "to{transform:rotate(1turn)}"],
};

/** --lv-p идёт от -1 (элемент только показался снизу) до 1 (уходит вверх); k — сила. */
const scrolls: Record<NonNullable<Motion["scroll"]>, (k: number) => string> = {
  slow: (k) => `transform:translateY(calc(var(--lv-p,0) * ${80 * k}px))`,
  fast: (k) => `transform:translateY(calc(var(--lv-p,0) * ${-80 * k}px))`,
  grow: (k) => `transform:scale(calc(1 + var(--lv-p,0) * ${0.15 * k}))`,
  turn: (k) => `transform:rotate(calc(var(--lv-p,0) * ${20 * k}deg))`,
  slide: (k) => `transform:translateX(calc(var(--lv-p,0) * ${-80 * k}px))`,
  reveal: (k) => `filter:opacity(clamp(0,calc((var(--lv-p,0) + 1) * ${3 / k}),1))`,
};

const hovers: Record<NonNullable<Motion["hover"]>, string> = {
  lift: "translate:0 -6px;box-shadow:0 14px 34px rgb(0 0 0/.18)",
  grow: "scale:1.04",
  glow: "box-shadow:0 0 30px var(--accent)",
  bright: "filter:brightness(1.15)",
};

export const keyframes = [
  ...Object.entries(enters).map(([name, from]) => `@keyframes lv-in-${name}{from{${from}}${name === "wipe" ? "to{clip-path:inset(0)}" : ""}}`),
  ...Object.entries(loops).map(([name, [, , frames]]) => `@keyframes lv-${name}{${frames}}`),
  "@keyframes lv-apart-float{50%{translate:0 -14px}}@keyframes lv-apart-pulse{50%{scale:1.05}}@keyframes lv-apart-sway{0%,100%{rotate:-3deg}50%{rotate:3deg}}@keyframes lv-apart-spin{to{rotate:1turn}}",
].join("");

const round = (value: number) => Math.round(value * 100) / 100;
const within = (value: unknown, min: number, max: number, otherwise: number) => (typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(value, min), max) : otherwise);
const pace = (motion: Motion) => (motion.speed === "slow" ? 1.8 : motion.speed === "fast" ? 0.55 : 1);

/** Сколько длится появление. */
export const seconds = (motion: Motion) => within(motion.duration, 0.1, 5, round(0.8 * pace(motion)));

/**
 * Постоянное движение у элемента с действиями: отдельными свойствами translate, scale и rotate,
 * чтобы складываться с transform, который пишет GreenSock.
 */
export function loopApart(canvas: string, name: string, motion: Motion) {
  if (!motion.loop || !loops[motion.loop]) return "";
  const [long, ease] = loops[motion.loop];
  return `@media (prefers-reduced-motion:no-preference){html:not([data-lv-picking]) ${canvas} ${name}{animation:lv-apart-${motion.loop} ${round(long * pace(motion))}s ${ease} infinite}}`;
}

/**
 * Правила одного узла. card — это карточка списка: по очереди идут её копии, а не вложенное.
 * В редакторе (data-lv-picking) всё стоит на месте, кроме показа по просьбе (data-play).
 */
export function motionCss(canvas: string, name: string, motion: Motion, card = false) {
  const at = (tail = "") => `html:not([data-lv-picking]) ${canvas} ${name}${tail},html ${canvas} ${name}[data-play]${tail}`;
  const slow = motion.speed === "slow";
  const fast = motion.speed === "fast";
  const time = pace(motion);
  const delay = within(motion.delay, 0, 10, 0);
  const keys = motion.enter && enters[motion.enter] ? `lv-in-${motion.enter}` : "";
  const long = seconds(motion);
  const words = !!(keys && motion.by);
  // по словам: половину времени слова вступают друг за другом, половину выходит последнее
  const each = round(words ? long / 2 : long);
  const spread = words ? ` + var(--k,0) * ${round(long / 2)}s` : "";
  const ease = "cubic-bezier(.2,.7,.2,1)";

  const loop = motion.loop && loops[motion.loop] && `lv-${motion.loop} ${round(loops[motion.loop][0] * time)}s ${loops[motion.loop][1]} ${delay}s infinite`;
  const staggered = !!(motion.stagger && keys && !words);
  const children = staggered && !card;
  // на чём висит появление: на самом узле, на вложенных или на словах
  const tail = words ? " .lv-w" : children ? ">*" : "";
  const nth = (i: number) => (i === 12 ? ":nth-child(n+12)" : `:nth-child(${i})`);

  const moving: string[] = [];
  if (loop) moving.push(`${at()}{animation:${loop}}`);
  if (keys) {
    const enter = `${keys} ${each}s ${ease} ${delay}s backwards paused`;
    const own = !tail && loop ? `${enter},${loop}` : enter;
    moving.push(`${at(tail)}{animation:${own}}`, `${at(`[data-seen]${tail}`)}{animation-play-state:running}`);
    if (words) moving.push(`${at(tail)}{animation-delay:calc(${delay}s${spread})}`);
    if (staggered) {
      for (let i = 2; i <= 12; i++) moving.push(`${at(children ? `>*${nth(i)}` : nth(i))}{animation-delay:${round(delay + (i - 1) * 0.12)}s}`);
    }
  }
  if (motion.scroll && scrolls[motion.scroll]) moving.push(`${at()}{${scrolls[motion.scroll](slow ? 0.5 : fast ? 2 : 1)}}`);

  const rules: string[] = [];
  if (moving.length) rules.push(`@media (scripting:enabled) and (prefers-reduced-motion:no-preference){${moving.join("")}}`);
  if (motion.hover && hovers[motion.hover]) {
    rules.push(`@media (hover:hover){${at()}{transition:translate .25s,scale .25s,box-shadow .25s,filter .25s}${at(":hover")}{${hovers[motion.hover]}}}`);
  }
  return rules.join("");
}
