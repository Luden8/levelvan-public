// Раскраска слов в поле правки: выделил мышью — нажал цвет.
import { parse, serialize, type Run } from "@/lib/builder/rich";

export const paintCss = `.lv-paint{position:absolute;z-index:1003;display:flex;align-items:center;gap:6px;padding:7px 10px;border-radius:10px;background:#fff;box-shadow:0 4px 18px rgb(0 0 0/.3);font:12px system-ui,sans-serif;color:#555;white-space:nowrap}
.lv-paint button{width:22px;height:22px;padding:0;border:1px solid #ccc;border-radius:50%;cursor:pointer}
.lv-paint button.lv-plain{width:auto;padding:0 8px;border-radius:6px;background:#fff;color:#111;font:12px system-ui,sans-serif}
.lv-paint input{width:26px;height:24px;padding:0;border:0;background:none;cursor:pointer}`;

const palette = [
  ["#ffffff", "Белый"],
  ["#000000", "Чёрный"],
  ["#777777", "Серый"],
  ["#ffc000", "Жёлтый"],
  ["#c8324f", "Красный"],
  ["#2a6f4b", "Зелёный"],
  ["#2f5fd0", "Синий"],
];

function show(field: HTMLElement, runs: Run[], accent: string) {
  field.replaceChildren(
    ...runs.map((run) => {
      if (!run.color) return document.createTextNode(run.text);
      const span = document.createElement("span");
      span.dataset.c = run.color;
      span.style.color = run.color === "accent" ? accent : run.color;
      span.textContent = run.text;
      return span;
    }),
  );
}

/** Что сейчас набрано в поле, с цветами. */
export function read(field: HTMLElement): Run[] {
  const runs: Run[] = [];
  const walk = (node: globalThis.Node, color?: string) => {
    if (node.nodeType === 3) runs.push({ text: node.textContent!.replace(/ /g, " "), color });
    else if (node.nodeName === "BR") runs.push({ text: "\n", color });
    else node.childNodes.forEach((child) => walk(child, (node as HTMLElement).dataset?.c ?? color));
  };
  field.childNodes.forEach((child) => walk(child));
  return runs;
}

/** Номера букв, которые выделены в поле. */
function chosen(field: HTMLElement): [number, number] | null {
  const selection = getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (range.collapsed || !field.contains(range.commonAncestorContainer)) return null;
  const before = document.createRange();
  before.selectNodeContents(field);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  return [start, start + range.toString().length];
}

function select(field: HTMLElement, from: number, to: number) {
  const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let at = 0;
  let started = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const next = at + node.textContent!.length;
    if (!started && from < next) {
      range.setStart(node, from - at);
      started = true;
    }
    if (started && to <= next) {
      range.setEnd(node, to - at);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
      return;
    }
    at = next;
  }
}

/** Кладёт в поле цветной текст и рисует над ним палитру. */
export function paint(field: HTMLElement, source: string, accent: string, withPalette: boolean) {
  show(field, parse(source), accent);
  if (!withPalette) return null;
  const bar = document.createElement("div");
  bar.className = "lv-paint";
  bar.append("Цвет выделенных слов:");
  let last: [number, number] | null = null;
  const remember = () => (last = chosen(field) ?? last);
  document.addEventListener("selectionchange", remember);

  const apply = (color: string | undefined) => {
    const range = chosen(field) ?? last;
    if (!range) return;
    const letters = read(field).flatMap((run) => [...Array(run.text.length)].map((_, i) => ({ text: run.text[i], color: run.color })));
    for (let i = range[0]; i < range[1] && i < letters.length; i++) letters[i].color = color;
    show(field, parse(serialize(letters)), accent);
    field.focus();
    select(field, ...range);
  };
  const button = (title: string, color: string | undefined, className = "") => {
    const element = document.createElement("button");
    element.type = "button";
    element.title = title;
    element.setAttribute("aria-label", title);
    element.className = className;
    if (className) element.textContent = title;
    else element.style.background = color!;
    element.addEventListener("click", () => apply(color));
    bar.append(element);
  };
  for (const [color, title] of palette) button(title, color);
  const own = document.createElement("input");
  own.type = "color";
  own.title = "Свой цвет";
  own.setAttribute("aria-label", "Свой цвет");
  own.addEventListener("change", () => apply(own.value));
  bar.append(own);
  button("Обычный", undefined, "lv-plain");
  document.body.append(bar);
  return {
    bar,
    /** Открыт выбор своего цвета: поле на это время теряет фокус, но правка не закончена. */
    picking: () => document.activeElement === own,
    remove: () => {
      document.removeEventListener("selectionchange", remember);
      bar.remove();
    },
  };
}
