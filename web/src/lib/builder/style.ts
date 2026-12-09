// Стиль узла → CSS. Данные придут от людей и AI, поэтому в CSS попадает только проверенное.
import { fontFamily } from "./fonts";
import type { Node, Shadow, Style } from "./types";

export const color = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,/%]+\)|transparent|white|black)$/i;
/** Свои пути и https без символов, которыми можно выйти из url("…"). */
export const pictureUrl = /^(\/(?!\/)|https:\/\/)[\w\-./%~:?=&]+$/;
export const border = /^\d{1,2}px (solid|dashed) (#[0-9a-f]{3,8}|rgba?\([\d\s.,]+\))$/i;
const flex = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch", between: "space-between" } as const;

const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 20000;
/** На полотне пиксель макета тянется вместе с экраном (--s), в остальных местах это обычный пиксель. */
const unit = (fluid: boolean) => (value: number) => (fluid ? `calc(${value} * var(--s))` : `${value}px`);
/** Свободно лежащее масштабируется вместе с макетом: --u — длина одного пикселя макета. */
const scaled = (value: number) => `calc(${value} * var(--u))`;

/** Тень ложится по тому, что видно: под буквами, по контуру картинки или вокруг блока. */
type Casts = "text" | "image" | "box";

const casts = (type: Node["type"], style: Style): Casts =>
  type === "image" || type === "drawing" ? "image" : type === "text" && !style.background && !style.backgroundImage && !style.gradient && !style.border ? "text" : "box";

function shadowOf(shadow: Shadow, kind: Casts, px: (value: number) => string): [property: string, value: string] | undefined {
  if (!color.test(shadow.color)) return;
  const [x, y, blur, spread] = [shadow.x, shadow.y, shadow.blur, shadow.spread].map((value) => (num(value) && value ? px(value) : "0px"));
  if (kind === "text") return ["text-shadow", `${x} ${y} ${blur} ${shadow.color}`];
  if (kind === "image") return ["filter", `drop-shadow(${x} ${y} ${blur} ${shadow.color})`];
  return ["box-shadow", `${x} ${y} ${blur} ${spread} ${shadow.color}`];
}

/** Срезанные углы. Маска, а не clip-path: тот занят анимацией «открыть шторкой». */
const bevel = (size: string) =>
  ["135deg,0 0", "225deg,100% 0", "315deg,100% 100%", "45deg,0 100%"]
    .map((corner) => corner.split(","))
    .map(([angle, at]) => `linear-gradient(${angle},#0000 calc(${size} * 0.7071),#000 0) ${at}/51% 51% no-repeat`)
    .join(",");

const borderWidth = (style: Style) => (style.border && border.test(style.border) ? parseInt(style.border) : 0);

/** Линия по срезу: обычная рамка на углах обрывается, поэтому её рисует кольцо поверх узла. */
function ring(width: number, line: string, cut: string): string {
  const inner = `calc(${cut} + ${width}px * 0.4142)`;
  const far = (value: string) => `calc(100% - ${value})`;
  const octagon = (c: string, near: string, end: string) =>
    [`${c} ${near}`, `${far(c)} ${near}`, `${end} ${c}`, `${end} ${far(c)}`, `${far(c)} ${end}`, `${c} ${end}`, `${near} ${far(c)}`, `${near} ${c}`, `${c} ${near}`].join(",");
  return `content:"";display:block;position:absolute;inset:-${width}px;background:${line};pointer-events:none;clip-path:polygon(evenodd,${octagon(cut, "0px", "100%")},${octagon(inner, `${width}px`, far(`${width}px`))})`;
}

/** Что нужно узлу из-за среза хотя бы на одной ширине. */
type Shape = {
  /** Рамку рисует кольцо. */
  ringed: boolean;
  /** Есть ещё и тень: срез уходит на подложку, иначе маска отрезала бы и тень. */
  backed: boolean;
};

function declarations(own: Style, merged: Style, fluid: boolean, type: Node["type"], shape: Shape): string[] {
  const px = unit(fluid);
  const out: string[] = [];
  const add = (property: string, value: string | false | undefined) => value && out.push(`${property}:${value}`);
  const size = (property: string, value: unknown) => num(value) && add(property, px(value));

  if (own.layout === "grid") add("display", "grid");
  else if (own.layout) {
    add("display", "flex");
    add("flex-direction", own.layout === "row" ? "row" : "column");
  }
  if (num(own.columns)) add("grid-template-columns", `repeat(${Math.min(Math.max(own.columns, 1), 24)},minmax(0,1fr))`);
  else if (Array.isArray(own.columns) && own.columns.every(num)) add("grid-template-columns", own.columns.map((part) => `minmax(0,${part}fr)`).join(" "));
  if (Array.isArray(own.rows) && own.rows.every(num)) {
    add("grid-template-rows", own.rows.map((h) => (h > 0 ? `minmax(${px(h)},auto)` : "auto")).join(" "));
    add("grid-auto-rows", `minmax(${px(40)},auto)`);
  }
  // место на полотне считается по накопленному: на телефоне часто меняется только ряд
  const placed = [own.col, own.row, own.colSpan, own.rowSpan].some((value) => value !== undefined);
  if (placed) {
    add("grid-column", `${num(merged.col) ? merged.col : "auto"} / span ${num(merged.colSpan) ? merged.colSpan : 1}`);
    add("grid-row", `${num(merged.row) ? merged.row : "auto"} / span ${num(merged.rowSpan) ? merged.rowSpan : 1}`);
    add("min-width", "0");
  }
  if (own.alignSelf) add("align-self", flex[own.alignSelf]);
  if (own.justifySelf) add("justify-self", flex[own.justifySelf]);
  size("gap", own.gap);
  if (own.align) add("align-items", flex[own.align]);
  // В сетке «по горизонтали» — это положение внутри ячейки, поэтому свойство другое.
  if ((own.justify || own.layout) && merged.justify) add(merged.layout === "grid" ? "justify-items" : "justify-content", flex[merged.justify]);
  if (own.wrap !== undefined) add("flex-wrap", own.wrap ? "wrap" : "nowrap");

  size("width", own.width);
  if (num(own.maxWidth)) {
    add("max-width", px(own.maxWidth));
    add("width", "100%");
    add("margin-inline", "auto");
  }
  size("min-height", own.minHeight);
  size("height", own.height);
  const padding = ([] as unknown[]).concat(own.padding ?? []);
  if (padding.length && padding.length <= 4 && padding.every(num)) add("padding", padding.map((v) => px(v as number)).join(" "));

  // боковые поля растут так, чтобы содержимое не было шире заданного; новые поля их перебили бы
  if (num(merged.contentWidth) && (own.contentWidth !== undefined || own.padding !== undefined)) {
    const [top = 0, side = top] = ([] as unknown[]).concat(merged.padding ?? []);
    add("padding-inline", `max(${px(num(side) ? side : 0)},calc((100% - ${px(merged.contentWidth)}) / 2))`);
  }

  if (own.background && color.test(own.background)) add("background", own.background);
  // Слои и их размер считаются по накопленному: на телефоне часто меняется только плитка.
  if (own.gradient || own.backgroundImage || own.tile !== undefined) {
    const colors = merged.gradient?.colors?.filter((c) => color.test(c));
    // Переход цветов лежит поверх картинки: так её можно затемнить под текст.
    const shade = colors && colors.length > 1 && `linear-gradient(${num(merged.gradient?.angle) ? merged.gradient.angle : 180}deg,${colors.join(",")})`;
    const picture = merged.backgroundImage && pictureUrl.test(merged.backgroundImage) && `url("${merged.backgroundImage}")`;
    add("background-image", [shade, picture].filter(Boolean).join(","));
    if (picture) {
      const tile = num(merged.tile) && merged.tile > 0 && `${px(Math.min(merged.tile, 2000))} auto`;
      // переход цветов плиткой не режется
      add("background-size", tile ? (shade ? `auto,${tile}` : tile) : "cover");
      if (tile) add("background-repeat", "repeat");
      add("background-position", "center");
    }
  }
  if (num(own.opacity)) add("opacity", String(Math.min(Math.max(own.opacity, 0), 1)));
  size("letter-spacing", own.letterSpacing);
  if (own.color && color.test(own.color)) add("color", own.color);
  if (own.accent && color.test(own.accent)) add("--accent", own.accent);
  const outlined = shape.ringed && (own.border !== undefined || own.cut !== undefined);
  const edge = outlined ? merged : own;
  if (edge.border && border.test(edge.border)) {
    // под кольцом своя рамка прозрачна: место занимает, а не видна
    const hidden = shape.ringed && !!merged.cut && edge.border.includes(" solid ");
    add("border", hidden ? `${borderWidth(edge)}px solid transparent` : edge.border);
  }
  // срез перекрывает скругление, а не стирает: вернувшись, получите прежнее
  if (own.radius !== undefined || own.cut !== undefined) size("border-radius", merged.cut ? 0 : merged.radius);
  if (own.cut !== undefined) {
    const mask = num(own.cut) && own.cut > 0 ? bevel(px(Math.min(own.cut, 200))) : "none";
    add("-webkit-mask", mask);
    add("mask", mask);
  }
  const kind = shape.backed ? "image" : casts(type, merged);
  if (own.shadow === true) add(shape.backed ? "filter" : "box-shadow", shape.backed ? "drop-shadow(0 8px 30px rgb(0 0 0 / .08))" : "0 8px 30px rgb(0 0 0 / .08)");
  else if (own.shadow === false) add(kind === "text" ? "text-shadow" : kind === "image" ? "filter" : "box-shadow", "none");
  else if (own.shadow) {
    const made = shadowOf(own.shadow, kind, px);
    if (made) add(...made);
  }
  if (num(own.glass)) {
    const blur = own.glass > 0 ? `blur(${px(Math.min(own.glass, 60))})` : "none";
    add("-webkit-backdrop-filter", blur);
    add("backdrop-filter", blur);
  }
  if (own.font) add("font-family", fontFamily(own.font));
  size("font-size", own.fontSize);
  if (num(own.fontWeight)) add("font-weight", String(own.fontWeight));
  if (num(own.lineHeight)) add("line-height", String(own.lineHeight));
  if (own.textAlign && ["left", "center", "right"].includes(own.textAlign)) add("text-align", own.textAlign);
  if (own.uppercase) add("text-transform", "uppercase");

  // Положение считается по всему накопленному: на телефоне часто меняется только x.
  if (num(merged.x)) {
    add("position", "absolute");
    add("margin", "0");
    add("left", `calc(50% + ${merged.x} * var(--u))`);
    add("top", scaled(num(merged.y) ? merged.y : 0));
    if (num(merged.w)) {
      add("width", scaled(merged.w));
      add("max-width", "none");
    }
    add("z-index", String(num(merged.z) ? merged.z : 1));
  } else if (num(own.z)) {
    add("position", "relative");
    add("z-index", String(own.z));
  }
  // в редакторе прилипшее не прилипает (--lv-pin), иначе закрывало бы то, что под ним
  if (own.sticky && !num(merged.x)) {
    add("position", "var(--lv-pin,sticky)");
    add("top", "var(--lv-pin-top,calc(var(--lv-top,0px) + var(--lv-stack,0px)))");
    // растянутому на всю высоту ряда двигаться некуда
    if (merged.height === undefined) add("height", "fit-content");
  } else if (own.sticky === false) {
    add("position", "relative");
    add("top", "auto");
  }
  if (num(own.rotate)) add("rotate", `${own.rotate}deg`);
  // Смена раскладки на узком экране не должна показывать скрытое, а hidden: false — должен.
  if (merged.hidden && (own.hidden || own.layout)) add("display", "none");
  else if (own.hidden === false && !own.layout) add("display", merged.layout === "grid" ? "grid" : merged.layout ? "flex" : "block");
  return out;
}

/** Эти свойства у узла с подложкой переезжают на неё. */
const onBack = /^(background|-webkit-mask|mask|-webkit-backdrop-filter|backdrop-filter)/;

/** Правила одного узла для трёх ширин. */
export function nodeCss(selector: string, node: Node, fluid = false): [desktop: string, tablet: string, phone: string] {
  const desktop = node.style ?? {};
  const tablet = { ...desktop, ...node.tablet };
  const phone = { ...tablet, ...node.phone };
  const any = (check: (style: Style) => unknown) => [desktop, tablet, phone].some(check);
  const cut = any((style) => style.cut);
  // картинке псевдоэлементы не положены: у неё срезается всё вместе с рамкой и тенью
  const own = node.type === "box" || node.type === "link" || node.type === "text";
  const shape: Shape = {
    ringed: !!cut && own && !!any((style) => style.border),
    backed: !!cut && own && !!any((style) => style.shadow) && !!any((style) => style.background || style.gradient || style.backgroundImage),
  };
  const px = unit(fluid);

  const rule = (style: Style | undefined, merged: Style, base: boolean) => {
    if (!style) return "";
    let body = declarations(style, merged, fluid, node.type, shape);
    let back: string[] = [];
    let line = "";
    // чтобы было к чему приложить псевдоэлементы; свободное и прилипшее уже с положением
    if (base && (shape.ringed || shape.backed) && !num(merged.x) && !merged.sticky && !num(merged.z)) body.push("position:relative");
    if (shape.backed) {
      back = body.filter((declaration) => onBack.test(declaration));
      body = body.filter((declaration) => !onBack.test(declaration));
      if (base) {
        body.push("isolation:isolate");
        back.push('content:""', "position:absolute", "z-index:-1", "border-radius:inherit");
      }
      if (base || style.border !== undefined) back.push(`inset:-${borderWidth(merged)}px`);
    }
    if (shape.ringed && (base || style.border !== undefined || style.cut !== undefined)) {
      const solid = /^\d+px solid (.+)$/.exec(merged.border && border.test(merged.border) ? merged.border : "");
      line = solid && merged.cut ? ring(borderWidth(merged), solid[1], px(Math.min(merged.cut, 200))) : "display:none";
    }
    const block = (at: string, declarations: string[]) => (declarations.length ? `${at}{${declarations.join(";")}}` : "");
    // у готового блока свой фон внутри: пусть скругляется вместе с обёрткой
    const inner = node.type === "widget" && num(style.radius) ? `${selector}>*{border-radius:inherit}` : "";
    return block(selector, body) + block(`${selector}::before`, back) + block(`${selector}::after`, line ? [line] : []) + inner;
  };
  return [rule(node.style, desktop, true), rule(node.tablet, tablet, false), rule(node.phone, phone, false)];
}
