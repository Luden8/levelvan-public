// Полотно: блок-сетка со своими колонками и рядами, где каждый элемент лежит в выбранных ячейках.
import type { Node, Style } from "./types";
import { children } from "./validate";

export type Board = Extract<Node, { type: "box" }>;

export const isBoard = (node: Node | undefined): node is Board => node?.type === "box" && Array.isArray(node.style?.rows);

/** Ширины, при которых пиксель макета равен пикселю экрана: такие же, как в предпросмотре. */
export const baseWidth = { style: 1280, tablet: 820, phone: 390 } as const;

/** Сколько экранных пикселей в пикселе макета при такой ширине страницы (то же, что --s в CSS). */
export const scaleFor = (width: number) =>
  width < 640 ? width / baseWidth.phone : width < 1024 ? width / baseWidth.tablet : Math.min(width / baseWidth.style, 1.5);

const placement = ["col", "row", "colSpan", "rowSpan", "alignSelf", "justifySelf"] as const;

const without = (style: Style | undefined, ...names: (keyof Style)[]) => {
  const next = { ...style };
  for (const name of names) delete next[name];
  return next;
};

export type Measured = { width: number; items: { id: string; x: number; y: number; w: number; h: number }[] };

/** Близкие значения считаются одной линией. */
const lines = (values: number[]) => [...values].sort((a, b) => a - b).filter((value, i, all) => i === 0 || value - all[i - 1] > 8);
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const COLUMNS = 12;

/** Обычный блок → полотно: элементы встают в ячейки там, где стояли, на телефоне — друг под другом. */
export function toBoard(node: Board, measured: Measured): Board {
  const column = measured.width / COLUMNS;
  const items = new Map(measured.items.map((item) => [item.id, item]));
  const tops = lines(measured.items.map((item) => item.y));
  const bottom = Math.max(0, ...measured.items.map((item) => item.y + item.h));
  const rows = tops.map((top, i) => Math.round((tops[i + 1] ?? bottom) - top));
  const order = [...measured.items].sort((a, b) => a.y - b.y || a.x - b.x).map((item) => item.id);
  const phoneRows = order.map((id) => {
    const child = children(node).find((c) => c.id === id);
    const item = items.get(id)!;
    // картинке на телефоне нужна своя высота, тексту хватит содержимого
    return child?.type === "image" || child?.type === "drawing" || child?.type === "interactive" ? Math.round(item.h * Math.min(1, 350 / item.w)) : 0;
  });

  const placed = children(node).map((child): Node => {
    const item = items.get(child.id!);
    if (!item) return child; // свободно лежащее остаётся где было
    const col = clamp(Math.round(item.x / column) + 1, 1, COLUMNS);
    const row = Math.max(1, tops.findLastIndex((top) => top <= item.y + 8) + 1);
    const rowSpan = Math.max(1, tops.filter((top) => top >= item.y - 8 && top < item.y + item.h - 8).length);
    return {
      ...child,
      style: { ...without(child.style, "maxWidth", "width", "height"), col, row, colSpan: clamp(Math.round(item.w / column), 1, COLUMNS + 1 - col), rowSpan },
      phone: { ...without(child.phone, "maxWidth", "width", "height"), col: 1, colSpan: COLUMNS, row: order.indexOf(child.id!) + 1, rowSpan: 1 },
    };
  });

  const flow = ["layout", "columns", "gap", "align", "justify", "wrap", "maxWidth"] as const;
  return {
    ...node,
    style: { ...without(node.style, ...flow), layout: "grid", columns: COLUMNS, rows: rows.length ? rows : [200], gap: 0 },
    tablet: without(node.tablet, ...flow),
    phone: { ...without(node.phone, ...flow), rows: phoneRows.length ? phoneRows : [200], gap: 16 },
    children: placed,
  };
}

/** Полотно → обычная колонка: место в ячейках забывается. */
export function fromBoard(node: Board): Board {
  const own = [...placement] as const;
  const clean = (child: Node): Node => ({ ...child, style: without(child.style, ...own), tablet: without(child.tablet, ...own), phone: without(child.phone, ...own) });
  const plain = { ...node };
  // замирать без свободной сетки нечему; сама дорожка остаётся
  if (plain.timeline?.pin) plain.timeline = { run: plain.timeline.run, length: plain.timeline.length };
  return {
    ...plain,
    style: { ...without(node.style, "rows", "columns"), layout: "column", gap: 16 },
    tablet: without(node.tablet, "rows", "columns", "gap"),
    phone: without(node.phone, "rows", "columns", "gap"),
    children: node.children?.map(clean),
  };
}

const end = (node: Node, phone: boolean) => {
  const style = { ...node.style, ...(phone ? { ...node.tablet, ...node.phone } : {}) };
  return (style.row ?? 1) + (style.rowSpan ?? 1);
};

const order = ["style", "tablet", "phone"] as const;

/** Что действует на этой ширине: узкая наследует от широкой. */
const merged = (node: Node, width: (typeof order)[number]): Style => Object.assign({}, node.style, width !== "style" && node.tablet, width === "phone" && node.phone);

const countOf = (style: Style) => (Array.isArray(style.columns) ? style.columns.length : (style.columns ?? COLUMNS));

/** Другое число колонок: элементы занимают прежнюю долю ширины. */
export function withColumns(board: Board, count: number, at: (typeof order)[number]): Board {
  // уже этой ширины меняются те, у которых нет своего числа колонок
  const affected: (typeof order)[number][] = [at];
  for (const width of order.slice(order.indexOf(at) + 1)) {
    if (board[width]?.columns !== undefined) break;
    affected.push(width);
  }
  const old = countOf(merged(board, at));
  const placed = board.children?.map((child) => {
    const next: Node = { ...child };
    for (const width of affected) {
      if (width !== at && child[width]?.col === undefined && child[width]?.colSpan === undefined) continue;
      const { col, colSpan } = merged(child, width);
      if (col === undefined && colSpan === undefined) continue;
      const first = clamp(Math.floor((((col ?? 1) - 1) * count) / old) + 1, 1, count);
      next[width] = { ...child[width], col: first, colSpan: clamp(Math.round(((colSpan ?? 1) * count) / old), 1, count + 1 - first) };
    }
    return next;
  });
  return { ...board, [at]: { ...board[at], columns: count }, children: placed };
}

/** Место для нового элемента: ниже всего, что уже лежит. */
export function onBoard(board: Board, node: Node): Node {
  const others = children(board);
  const row = Math.max(1, ...others.map((child) => end(child, false)));
  // ряды ниже заданных низкие (40), поэтому картинке и блоку их нужно несколько
  const rowSpan = node.type === "image" ? 8 : node.type === "box" ? 4 : node.type === "link" ? 1 : 2;
  const columns = countOf(merged(board, "style"));
  // в сцене всё на одном экране: новое кладём не под остальным, а в свободный ряд ближе к середине
  if (board.timeline?.pin) {
    const rows = board.style?.rows?.length ?? 6;
    const rowSpan = node.type === "image" ? 3 : 1;
    const free = (row: number) => others.every((child) => row + rowSpan <= (child.style?.row ?? 1) || row >= end(child, false));
    const middle = Math.max(1, Math.floor(rows / 2));
    const row = Array.from({ length: Math.max(1, rows - rowSpan + 1) }, (_, i) => i + 1).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || b - a).find(free) ?? middle;
    return {
      ...node,
      style: { ...without(node.style, "maxWidth", "width"), col: Math.floor(columns / 4) + 1, colSpan: Math.ceil(columns / 2), row, rowSpan },
      phone: { ...node.phone, col: 1, colSpan: countOf(merged(board, "phone")), row, rowSpan },
    };
  }
  return {
    ...node,
    style: { ...without(node.style, "maxWidth", "width"), col: 1, colSpan: Math.ceil(columns / (node.type === "link" ? 4 : 2)), row, rowSpan },
    phone: { ...node.phone, col: 1, colSpan: countOf(merged(board, "phone")), row: Math.max(1, ...others.map((child) => end(child, true))), rowSpan: node.type === "image" ? 5 : 1 },
  };
}

export function newBoard(heading: Node, text: Node): Node {
  return {
    type: "box",
    style: { layout: "grid", columns: COLUMNS, rows: [64, 80, 80, 80, 80, 64], gap: 0, padding: [0, 40] },
    phone: { padding: [24, 16], rows: [0, 0], gap: 12 },
    children: [
      { ...heading, style: { ...heading.style, col: 2, colSpan: 6, row: 2, rowSpan: 2 }, phone: { ...heading.phone, col: 1, colSpan: COLUMNS, row: 1, rowSpan: 1 } },
      { ...text, style: { ...text.style, col: 2, colSpan: 5, row: 4, rowSpan: 2 }, phone: { ...text.phone, col: 1, colSpan: COLUMNS, row: 2, rowSpan: 1 } },
    ],
  };
}

/** Полотно, в котором прямо лежит узел. */
export function boardOf(path: Node[]): Board | undefined {
  const parent = path.at(-2);
  return isBoard(parent) ? parent : undefined;
}
