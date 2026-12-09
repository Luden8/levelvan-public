// Проверка документа страницы. Тексты ошибок читает AI и по ним исправляется.
import { isFont } from "./fonts";
import { motionNames } from "./motion";
import { border, color, pictureUrl } from "./style";
import type { Node, PageDoc } from "./types";

const widgets = ["buy", "stats", "program", "lecturerReviews", "enroll", "bundle", "faq", "allReviews", "bloggers"];
const sources = ["lessons", "tariffs", "faq", "reviews"];
const oneOf =
  (...values: unknown[]) =>
  (v: unknown) =>
    values.includes(v);
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 20000;
const bool = (v: unknown) => typeof v === "boolean";
const whole = (max: number) => (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max;
const text =
  (max: number) =>
  (v: unknown): v is string =>
    typeof v === "string" && v.length <= max;
const isColor = (v: unknown) => typeof v === "string" && color.test(v);
const picture = (v: unknown) => typeof v === "string" && (pictureUrl.test(v) || /^\{[a-z]+\.[a-zA-Z]+\}$/.test(v));
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

const within = (min: number, max: number) => (v: unknown) => num(v) && (v as number) >= min && (v as number) <= max;
const poseRules: Record<string, (v: unknown) => boolean> = {
  x: within(-300, 300),
  y: within(-300, 300),
  scale: within(0, 10),
  rotate: within(-1080, 1080),
  opacity: within(0, 1),
  blur: within(0, 60),
  crop: within(0, 100),
  color: isColor,
  background: isColor,
};
const pose = (v: unknown) => object(v) && Object.entries(v).every(([name, value]) => Object.hasOwn(poseRules, name) && poseRules[name](value));
const actionRules: Record<string, (v: unknown) => boolean> = {
  on: oneOf("click", "hover"),
  source: text(40),
  at: within(0, 30),
  long: within(0.05, 30),
  from: pose,
  to: pose,
  ease: oneOf("out", "smooth", "back", "elastic", "bounce", "linear"),
  repeat: oneOf("yoyo", "restart"),
};
export const action = (v: unknown) =>
  object(v) && typeof v.at === "number" && typeof v.long === "number" && Object.entries(v).every(([name, value]) => Object.hasOwn(actionRules, name) && actionRules[name](value));
const timeline = (v: unknown) =>
  object(v) && oneOf("view", "scroll")(v.run) && within(1, 30)(v.length) && (v.pin === undefined || bool(v.pin)) && Object.keys(v).every((name) => ["run", "length", "pin"].includes(name));

const shadowRules: Record<string, (v: unknown) => boolean> = { x: within(-200, 200), y: within(-200, 200), blur: within(0, 300), spread: within(-100, 100), color: isColor };
const shadow = (v: unknown) =>
  bool(v) || (object(v) && typeof v.color === "string" && Object.entries(v).every(([name, value]) => Object.hasOwn(shadowRules, name) && shadowRules[name](value)));

const styleRules: Record<string, (v: unknown) => boolean> = {
  layout: oneOf("column", "row", "grid"),
  columns: (v) => num(v) || (Array.isArray(v) && v.length > 0 && v.length <= 24 && v.every((n) => num(n) && n > 0 && n <= 100)),
  rows: (v) => Array.isArray(v) && v.length > 0 && v.length <= 60 && v.every((n) => num(n) && n >= 0 && n <= 5000),
  col: whole(24),
  row: whole(100),
  colSpan: whole(24),
  rowSpan: whole(100),
  alignSelf: oneOf("start", "center", "end", "stretch"),
  justifySelf: oneOf("start", "center", "end", "stretch"),
  gap: num,
  align: oneOf("start", "center", "end", "stretch"),
  justify: oneOf("start", "center", "end", "between", "stretch"),
  wrap: bool,
  width: num,
  maxWidth: num,
  contentWidth: num,
  minHeight: num,
  height: num,
  padding: (v) => num(v) || (Array.isArray(v) && v.length > 0 && v.length <= 4 && v.every(num)),
  background: isColor,
  gradient: (v) => object(v) && Array.isArray(v.colors) && v.colors.length >= 2 && v.colors.length <= 6 && v.colors.every(isColor) && (v.angle === undefined || num(v.angle)),
  backgroundImage: (v) => typeof v === "string" && pictureUrl.test(v),
  opacity: num,
  letterSpacing: num,
  color: isColor,
  accent: isColor,
  border: (v) => typeof v === "string" && border.test(v),
  radius: num,
  cut: within(0, 200),
  tile: within(0, 2000),
  shadow,
  glass: within(0, 60),
  font: isFont,
  fontSize: num,
  fontWeight: oneOf(100, 200, 300, 400, 500, 600, 700, 800, 900),
  lineHeight: num,
  textAlign: oneOf("left", "center", "right"),
  uppercase: bool,
  x: num,
  y: num,
  w: num,
  rotate: num,
  z: num,
  hidden: bool,
  sticky: bool,
  actions: (v) => Array.isArray(v) && v.length <= 20 && v.every(action),
  mask: oneOf("left", "bottom", "window", "circle"),
};

const motionRules: Record<string, (v: unknown) => boolean> = {
  enter: oneOf(...Object.keys(motionNames.enter)),
  loop: oneOf(...Object.keys(motionNames.loop)),
  scroll: oneOf(...Object.keys(motionNames.scroll)),
  hover: oneOf(...Object.keys(motionNames.hover)),
  speed: oneOf(...Object.keys(motionNames.speed)),
  delay: (v) => num(v) && (v as number) >= 0 && (v as number) <= 10,
  duration: (v) => num(v) && (v as number) >= 0.1 && (v as number) <= 5,
  by: oneOf("words", "letters"),
  stagger: bool,
};

const common: Record<string, (v: unknown) => boolean> = {
  type: () => true,
  id: text(40),
  style: object,
  tablet: object,
  phone: object,
  motion: object,
  anchor: (v) => typeof v === "string" && /^[\w-]{1,40}$/.test(v),
};

type Fields = Record<string, [check: (v: unknown) => boolean, required?: boolean]>;
const fields: Record<Node["type"], Fields> = {
  box: { children: [Array.isArray], timeline: [timeline] },
  text: { text: [text(4000), true], tag: [oneOf("h1", "h2", "h3", "p")] },
  image: { src: [picture, true], alt: [text(300)] },
  link: { text: [text(300), true], href: [(v) => typeof v === "string" && /^(\/(?!\/)|#|https:\/\/)/.test(v), true] },
  repeat: { source: [oneOf(...sources), true], limit: [num], item: [object, true] },
  widget: { name: [oneOf(...widgets), true], dark: [bool] },
  drawing: { svg: [(v) => text(60_000)(v) && /^\s*<svg[\s>]/.test(v) && v.includes('xmlns="http://www.w3.org/2000/svg"'), true], alt: [text(300)] },
  interactive: { html: [text(60_000), true], title: [text(200)] },
};

export const children = (node: Node): Node[] => (node.type === "box" ? (node.children ?? []) : node.type === "repeat" ? [node.item] : []);

export function validateDoc(doc: PageDoc): string[] {
  const errors: string[] = [];
  let count = 0;
  const ids = new Set<string>();
  const visit = (node: unknown, where: string, depth: number) => {
    if (errors.length > 20) return;
    if (!object(node) || !Object.hasOwn(fields, String(node.type))) return errors.push(`${where}: неизвестный тип узла`);
    const at = typeof node.id === "string" ? `${node.type} ${node.id}` : `${where} (${node.type})`;
    if (++count > 800) return errors.push("Слишком много узлов на странице.");
    if (depth > 12) return errors.push(`${at}: слишком глубокая вложенность`);
    if (typeof node.id === "string") {
      if (ids.has(node.id)) errors.push(`${at}: повторяющийся id`);
      ids.add(node.id);
    }
    const own = fields[node.type as Node["type"]];
    for (const [key, value] of Object.entries(node)) {
      const check = Object.hasOwn(common, key) ? common[key] : Object.hasOwn(own, key) ? own[key][0] : undefined;
      if (!check) errors.push(`${at}: нет такого свойства «${key}»`);
      else if (!check(value)) errors.push(`${at}: неверное значение «${key}»`);
    }
    for (const [key, [, required]] of Object.entries(own)) {
      if (required && node[key] === undefined) errors.push(`${at}: не хватает «${key}»`);
    }
    for (const width of ["style", "tablet", "phone"]) {
      const style = node[width];
      if (!object(style)) continue;
      for (const [key, value] of Object.entries(style)) {
        if (!Object.hasOwn(styleRules, key)) errors.push(`${at}: нет стиля «${key}»`);
        else if (!styleRules[key](value)) errors.push(`${at}: неверный ${width}.${key} = ${JSON.stringify(value).slice(0, 80)}`);
      }
    }
    if (node.type === "box" && object(node.timeline)) {
      if (depth > 0) errors.push(`${at}: timeline бывает только у секции верхнего уровня`);
      if (node.timeline.pin && (node.timeline.run !== "scroll" || !(object(node.style) && Array.isArray(node.style.rows)))) {
        errors.push(`${at}: timeline.pin бывает только с run "scroll" и у секции-полотна (style.rows)`);
      }
    }
    if (object(node.motion) && node.motion.by && node.type !== "text") errors.push(`${at}: motion.by бывает только у текста`);
    if (object(node.motion)) {
      for (const [key, value] of Object.entries(node.motion)) {
        if (!Object.hasOwn(motionRules, key)) errors.push(`${at}: нет такого движения «${key}»`);
        else if (!motionRules[key](value)) errors.push(`${at}: неверный motion.${key} = ${JSON.stringify(value).slice(0, 80)}`);
      }
      if (node.motion.loop && node.motion.scroll) errors.push(`${at}: motion.loop и motion.scroll вместе нельзя, оставь одно`);
    }
    if (node.type === "box" && Array.isArray(node.children)) node.children.forEach((child, i) => visit(child, `${at} → ${i}`, depth + 1));
    if (node.type === "repeat") visit(node.item, `${at} → item`, depth + 1);
  };
  if (!Array.isArray(doc.sections)) return ["Нет списка секций."];
  doc.sections.forEach((section, i) => visit(section, `секция ${i + 1}`, 0));
  if (JSON.stringify(doc).length > 600_000) errors.push("Страница стала слишком большой.");
  return errors;
}
