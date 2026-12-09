// Где в дереве лежит узел и как его назвать человеку.
import { readable } from "./placeholders";
import { plain } from "./rich";
import type { Node, PageDoc, Widget } from "./types";
import { children } from "./validate";

/** Путь от секции до узла; пустой, если такого нет. */
export function pathTo(doc: PageDoc, id: string): Node[] {
  const search = (nodes: Node[]): Node[] => {
    for (const node of nodes) {
      if (node.id === id) return [node];
      const rest = search(children(node));
      if (rest.length) return [node, ...rest];
    }
    return [];
  };
  return search(doc.sections);
}

const widgets: Record<Widget, string> = {
  buy: "Кнопки покупки",
  stats: "Цифры курса",
  program: "Программа",
  lecturerReviews: "Отзывы о лекторе",
  enroll: "Тарифы и запись",
  bundle: "Курсы со скидкой",
  faq: "Вопросы и ответы",
  allReviews: "Все отзывы",
  bloggers: "Для блогеров",
};

export function kind(node: Node, top: boolean) {
  switch (node.type) {
    case "box":
      return node.timeline?.pin ? "Сцена" : top ? "Секция" : "Блок";
    case "text":
      return node.tag && node.tag !== "p" ? "Заголовок" : "Текст";
    case "image":
      return "Картинка";
    case "link":
      return node.style?.background ? "Кнопка" : "Ссылка";
    case "repeat":
      return "Список";
    case "widget":
      return widgets[node.name];
    case "drawing":
      return "Рисунок";
    case "interactive":
      return "Интерактив";
  }
}

/** Первый текст внутри: по нему человек узнаёт блок. */
function words(node: Node): string {
  // подстановки из данных — словами в [скобках], как при правке
  if (node.type === "text" || node.type === "link") return plain(readable(node.text)).replace(/\{[^}]*\}/g, "…").replace(/\s+/g, " ").trim();
  for (const child of children(node)) {
    const found = words(child);
    if (found.replace(/[…\s]/g, "")) return found;
  }
  return "";
}

export function label(node: Node, top: boolean) {
  const text = words(node);
  return `${kind(node, top)}${text ? ` «${text.length > 28 ? `${text.slice(0, 28).trimEnd()}…` : text}»` : ""}`;
}
