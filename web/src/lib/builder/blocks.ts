// Добавить, скопировать, удалить: какие операции за этим стоят и как выглядит новое.
import { isBoard, newBoard, onBoard } from "./board";
import { newScene } from "./timeline";
import type { Operation } from "./ops";
import { pathTo } from "./tree";
import type { Node, PageDoc, Widget } from "./types";
import { children } from "./validate";

export type Kind = "scene" | "board" | "section" | "box" | "heading" | "text" | "button" | "image" | Widget;

export const elementKinds: [Kind, string][] = [
  ["section", "Секция"],
  ["board", "Свободная секция"],
  ["scene", "Сцена"],
  ["box", "Блок"],
  ["heading", "Заголовок"],
  ["text", "Текст"],
  ["button", "Кнопка"],
  ["image", "Картинка"],
];

export const widgetKinds: [Widget, string][] = [
  ["buy", "Кнопки покупки"],
  ["stats", "Цифры курса"],
  ["program", "Программа"],
  ["enroll", "Тарифы и запись"],
  ["faq", "Вопросы и ответы"],
  ["lecturerReviews", "Отзывы о лекторе"],
  ["allReviews", "Все отзывы"],
  ["bundle", "Курсы со скидкой"],
];

/** Что можно поставить отдельной полосой страницы. */
export const sectionKinds: [Kind, string][] = [...elementKinds.filter(([what]) => what === "section" || what === "board" || what === "scene"), ...widgetKinds];

/** Тексты новых элементов: если остались, перед публикацией предупредим. */
export const leftovers = ["Новая секция", "Новый заголовок", "Новый текст. Дважды щёлкните, чтобы изменить.", "Текст блока", "Первая мысль появляется при прокрутке", "А вторая сменяет её"];
const [newSection, newHeading, newText, newBlock, firstThought, secondThought] = leftovers;

const text = (value: string): Node => ({ type: "text", text: value, style: { fontSize: 17, lineHeight: 1.5 } });
const heading = (value: string): Node => ({
  type: "text",
  tag: "h2",
  text: value,
  style: { fontSize: 40, fontWeight: 700 },
  tablet: { fontSize: 32 },
  phone: { fontSize: 24 },
});
const section = (...nodes: Node[]): Node => ({ type: "box", style: { layout: "column", gap: 16, padding: [64, 40] }, phone: { padding: [40, 16] }, children: nodes });

function create(kind: Kind, src: string): Node {
  switch (kind) {
    case "section":
      return section(heading(newSection));
    case "board":
      return newBoard(heading(newHeading), text(newText));
    case "scene":
      return newScene(heading(newHeading), text(firstThought), text(secondThought));
    case "box":
      return { type: "box", style: { layout: "column", gap: 8, padding: 24, background: "#fff2c7", radius: 12, color: "#111111" }, children: [text(newBlock)] };
    case "heading":
      return heading(newHeading);
    case "text":
      return text(newText);
    case "button":
      return { type: "link", text: "Записаться на курс", href: "#fillform", style: { width: 260, padding: [14, 24], background: "#ffc000", color: "#111111", radius: 4, fontWeight: 500, textAlign: "center" } };
    case "image":
      return { type: "image", src, style: { maxWidth: 600 } };
    default:
      return { type: "widget", name: kind };
  }
}

const walk = (node: Node, visit: (node: Node) => void) => {
  visit(node);
  children(node).forEach((child) => walk(child, visit));
};

/** Имена даём сразу: новое нужно выделить, не дожидаясь сервера. */
function named(doc: PageDoc, node: Node) {
  let last = 0;
  doc.sections.forEach((root) => walk(root, (n) => (last = Math.max(last, Number(/^n(\d+)$/.exec(n.id ?? "")?.[1] ?? 0)))));
  walk(node, (n) => (n.id = `n${++last}`));
  return node;
}

/** Соседи узла и он сам среди них. */
function around(doc: PageDoc, path: Node[]) {
  const node = path.at(-1)!;
  const parent = path.at(-2);
  const list = !parent ? doc.sections : parent.type === "box" ? children(parent) : null;
  return { parent: parent?.id ?? "page", list, next: list?.[list.indexOf(node) + 1]?.id };
}

export type Edit = { operation: Operation; select: string };

/** Эти блоки сами себе секция: внутри чужой их зажали бы поля. */
const fullWidth: Kind[] = ["enroll", "faq", "allReviews", "bundle"];
/** А это всегда новая секция. */
const sections: Kind[] = ["section", "board", "scene"];

/** Новое кладётся в выделенный блок, рядом с выделенным элементом или новой секцией в конец. */
export function addition(doc: PageDoc, selected: string, kind: Kind, src = ""): Edit {
  let path = pathTo(doc, selected);
  const isWidget = widgetKinds.some(([name]) => name === kind);
  // в шаблон списка готовым блокам нельзя: они повторились бы в каждой карточке
  const list = path.findIndex((node) => node.type === "repeat");
  if (isWidget && list >= 0) path = path.slice(0, list + 1);

  let parent = "page";
  let before: string | undefined;
  let node = create(kind, src);
  if (sections.includes(kind) || fullWidth.includes(kind)) {
    before = path.length ? around(doc, path.slice(0, 1)).next : undefined;
  } else if (path.at(-1)?.type === "box") {
    parent = path.at(-1)!.id!;
  } else if (path.length) {
    // шаблон списка рядом ничего не принимает: поднимаемся к самому списку
    if (path.at(-2)?.type === "repeat") path = path.slice(0, -1);
    ({ parent, next: before } = around(doc, path));
  }
  if (parent === "page" && !sections.includes(kind) && !isWidget) node = section(node);
  const into = parent === "page" ? undefined : pathTo(doc, parent).at(-1);
  if (isBoard(into)) node = onBoard(into, node);
  node = named(doc, node);
  // выделяем то, что просили, а не обёртку-секцию
  const inside = node.type === "box" && parent === "page" && !sections.includes(kind) && kind !== "box" ? node.children![0] : node;
  return { operation: { op: "add", parent, before, node }, select: inside.id! };
}

/** Новая полоса страницы перед секцией before (или в конце). */
export function sectionAt(doc: PageDoc, before: string | undefined, kind: Kind, src = ""): Edit {
  const bare = sections.includes(kind) || fullWidth.includes(kind);
  const node = named(doc, bare ? create(kind, src) : section(create(kind, src)));
  const chosen = bare ? node : children(node)[0];
  return { operation: { op: "add", parent: "page", before, node }, select: chosen.id! };
}

export function copying(doc: PageDoc, id: string): Edit | null {
  const path = pathTo(doc, id);
  if (!path.length) return null;
  const { parent, list, next } = around(doc, path);
  if (!list) return null;
  const node = structuredClone(path.at(-1)!);
  walk(node, (n) => delete n.anchor);
  // на полотне копия встаёт под оригиналом, а не поверх него
  if (isBoard(path.at(-2))) for (const style of [node.style, node.phone]) if (style?.row) style.row += style.rowSpan ?? 1;
  return { operation: { op: "add", parent, before: next, node: named(doc, node) }, select: node.id! };
}

export function removal(doc: PageDoc, id: string): Edit | null {
  const path = pathTo(doc, id);
  if (!path.length || !around(doc, path).list) return null;
  return { operation: { op: "remove", id }, select: path.at(-2)?.id ?? "" };
}
