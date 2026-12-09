// Рисует линии полотна в предпросмотре и принимает мышь: перенос по ячейкам, растягивание, линии.
import { scaleFor } from "@/lib/builder/board";

type Tracks = { starts: number[]; ends: number[]; step: number };
type Area = { col: number; row: number; colSpan: number; rowSpan: number };
type Gesture =
  | { kind: "move"; item: HTMLElement; from: Area; grab: { col: number; row: number }; area: Area }
  | { kind: "resize"; item: HTMLElement; from: Area; side: string; area: Area }
  | { kind: "column" | "row"; index: number; at: number };

export const overlayCss = `.lv-board{position:fixed;inset:0;z-index:999;pointer-events:none}
.lv-board i{position:fixed;display:block}
.lv-v{width:0;border-left:1px dashed rgb(98 86 245/.55)}.lv-h{height:0;border-top:1px dashed rgb(98 86 245/.55)}
.lv-area-now{background:rgb(98 86 245/.16);outline:2px solid #6256f5}
.lv-board b{position:fixed;display:block;pointer-events:auto;box-sizing:border-box}
.lv-size{width:11px;height:11px;margin:-6px 0 0 -6px;border:2px solid #6256f5;border-radius:2px;background:#fff}
.lv-line-col{width:12px;height:20px;margin-left:-6px;cursor:col-resize}.lv-line-row{width:20px;height:12px;margin-top:-6px;cursor:row-resize}
.lv-line-col::after,.lv-line-row::after{content:"";position:absolute;inset:3px;border-radius:3px;background:#6256f5}
.lv-guide{background:#6256f5}`;

const sides: [string, number, number, string][] = [
  ["nw", 0, 0, "nwse"], ["n", 0.5, 0, "ns"], ["ne", 1, 0, "nesw"], ["e", 1, 0.5, "ew"],
  ["se", 1, 1, "nwse"], ["s", 0.5, 1, "ns"], ["sw", 0, 1, "nesw"], ["w", 0, 0.5, "ew"],
];

export const boardOfItem = (element: Element) => (element.parentElement?.hasAttribute("data-board") ? element.parentElement : null);

function tracks(board: Element) {
  const style = getComputedStyle(board);
  const box = board.getBoundingClientRect();
  const px = (value: string) => parseFloat(value) || 0;
  const scale = scaleFor(board.closest("[data-lv-page]")?.clientWidth ?? innerWidth);
  const make = (list: string, origin: number, gap: number): Tracks => {
    const starts: number[] = [];
    const ends: number[] = [];
    let at = origin;
    for (const size of list === "none" ? [] : list.split(" ").map(px)) {
      starts.push(at);
      ends.push(at + size);
      at += size + gap;
    }
    return { starts, ends, step: 40 * scale + gap };
  };
  return {
    box,
    scale,
    x: make(style.gridTemplateColumns, box.left + px(style.borderLeftWidth) + px(style.paddingLeft), px(style.columnGap)),
    y: make(style.gridTemplateRows, box.top + px(style.borderTopWidth) + px(style.paddingTop), px(style.rowGap)),
  };
}

/** В какой по счёту дорожке (с 1) лежит точка; ниже последней ряды продолжаются. */
function cell(t: Tracks, point: number, endless: boolean) {
  const found = t.ends.findIndex((end) => point < end);
  if (found >= 0) return found + 1;
  const last = t.ends.at(-1) ?? 0;
  return endless ? t.ends.length + 1 + Math.floor((point - last) / t.step) : Math.max(1, t.ends.length);
}

const startOf = (t: Tracks, index: number) => t.starts[index - 1] ?? (t.ends.at(-1) ?? 0) + (index - 1 - t.ends.length) * t.step;
const endOf = (t: Tracks, index: number) => t.ends[index - 1] ?? startOf(t, index) + t.step;

function areaOf(board: Element, item: Element): Area {
  const style = getComputedStyle(item);
  const grid = tracks(board);
  const box = item.getBoundingClientRect();
  const read = (start: string, end: string, t: Tracks, from: number, to: number) => {
    const first = parseInt(start, 10) || cell(t, from + 1, true);
    const span = /span (\d+)/.exec(end)?.[1];
    return [first, span ? Number(span) : Math.max(1, cell(t, to - 1, true) - first + 1)];
  };
  const [col, colSpan] = read(style.gridColumnStart, style.gridColumnEnd, grid.x, box.left, box.right);
  const [row, rowSpan] = read(style.gridRowStart, style.gridRowEnd, grid.y, box.top, box.bottom);
  return { col, row, colSpan, rowSpan };
}

/** preview — показать итог сразу, не дожидаясь, пока сервер перерисует страницу. */
export function createOverlay(tell: (type: string, data: object) => void, current: () => Element | null, preview: (css: string) => void) {
  const root = document.createElement("div");
  root.className = "lv-board";
  document.body.append(root);
  let gesture: Gesture | null = null;
  let drawn = "";
  let frame = 0;

  const draw = () => {
    const selected = current();
    const board = gesture && "item" in gesture ? boardOfItem(gesture.item) : (selected?.closest("[data-board]") ?? null);
    if (!board) {
      if (drawn) root.innerHTML = drawn = "";
      return;
    }
    const grid = tracks(board);
    const { box, x, y } = grid;
    const out: string[] = [];
    const place = (tag: string, className: string, left: number, top: number, extra = "") =>
      out.push(`<${tag} class="${className}" style="left:${left}px;top:${top}px;${extra}"></${tag}>`);
    for (const edge of new Set([...x.starts, ...x.ends])) place("i", "lv-v", edge, box.top, `height:${box.height}px`);
    for (const edge of new Set([...y.starts, ...y.ends])) place("i", "lv-h", box.left, edge, `width:${box.width}px`);
    for (let i = 0; i < x.ends.length - 1; i++) place("b", "lv-line-col", (x.ends[i] + x.starts[i + 1]) / 2, Math.max(box.top, 0), `" data-column="${i}`);
    y.ends.forEach((end, i) => place("b", "lv-line-row", box.left, end, `" data-row="${i}`));

    const item = gesture && "item" in gesture ? gesture.item : selected && boardOfItem(selected) ? selected : null;
    if (item) {
      const area = gesture && "area" in gesture ? gesture.area : areaOf(board, item);
      const left = startOf(x, area.col);
      const top = startOf(y, area.row);
      const width = endOf(x, area.col + area.colSpan - 1) - left;
      const height = endOf(y, area.row + area.rowSpan - 1) - top;
      if (gesture) place("i", "lv-area-now", left, top, `width:${width}px;height:${height}px`);
      for (const [side, fx, fy, cursor] of sides) place("b", "lv-size", left + width * fx, top + height * fy, `cursor:${cursor}-resize" data-side="${side}`);
    }
    if (gesture?.kind === "column") place("i", "lv-guide", gesture.at - 1, box.top, `width:2px;height:${box.height}px`);
    if (gesture?.kind === "row") place("i", "lv-guide", box.left, gesture.at - 1, `height:2px;width:${box.width}px`);
    const html = out.join("");
    if (html !== drawn) root.innerHTML = drawn = html;
  };
  const loop = () => {
    draw();
    frame = requestAnimationFrame(loop);
  };
  loop();

  return {
    contains: (target: EventTarget | null) => root.contains(target as Node),
    show: (visible: boolean) => (root.style.display = visible ? "" : "none"),
    get busy() {
      return !!gesture;
    },
    /** Нажали на ручку: растягивание элемента или перенос линии. */
    down(event: MouseEvent) {
      const handle = event.target as HTMLElement;
      const selected = current();
      const { side, column, row } = handle.dataset;
      if (side && selected && boardOfItem(selected)) {
        const from = areaOf(boardOfItem(selected)!, selected);
        gesture = { kind: "resize", item: selected as HTMLElement, side, from, area: from };
      } else if (column !== undefined) gesture = { kind: "column", index: Number(column), at: event.clientX };
      else if (row !== undefined) gesture = { kind: "row", index: Number(row), at: event.clientY };
    },
    /** Перенос элемента полотна по ячейкам: начинается обычным перетаскиванием. */
    startMove(item: HTMLElement, x: number, y: number) {
      const board = boardOfItem(item)!;
      const grid = tracks(board);
      const from = areaOf(board, item);
      gesture = { kind: "move", item, from, area: from, grab: { col: cell(grid.x, x, false) - from.col, row: cell(grid.y, y, true) - from.row } };
    },
    move(x: number, y: number) {
      if (!gesture) return;
      if (!("item" in gesture)) {
        gesture.at = gesture.kind === "column" ? x : y;
        return;
      }
      const grid = tracks(boardOfItem(gesture.item)!);
      const { from } = gesture;
      const count = grid.x.ends.length;
      const atCol = cell(grid.x, x, false);
      const atRow = Math.max(1, cell(grid.y, y, true));
      if (gesture.kind === "move") {
        gesture.area = { ...from, col: Math.min(Math.max(atCol - gesture.grab.col, 1), Math.max(1, count - from.colSpan + 1)), row: Math.max(1, atRow - gesture.grab.row) };
        return;
      }
      const area = { ...from };
      const lastCol = from.col + from.colSpan - 1;
      const lastRow = from.row + from.rowSpan - 1;
      if (gesture.side.includes("e")) area.colSpan = Math.max(1, atCol - from.col + 1);
      if (gesture.side.includes("s")) area.rowSpan = Math.max(1, atRow - from.row + 1);
      if (gesture.side.includes("w")) {
        area.col = Math.min(atCol, lastCol);
        area.colSpan = lastCol - area.col + 1;
      }
      if (gesture.side.includes("n")) {
        area.row = Math.min(atRow, lastRow);
        area.rowSpan = lastRow - area.row + 1;
      }
      gesture.area = area;
    },
    up() {
      const done = gesture;
      gesture = null;
      if (!done) return;
      if (done.kind === "move" || done.kind === "resize") {
        const id = done.item.getAttribute("data-n")!;
        if (JSON.stringify(done.area) === JSON.stringify(done.from)) return;
        const { col, row, colSpan, rowSpan } = done.area;
        preview(`[data-n="${id}"]{grid-column:${col} / span ${colSpan}!important;grid-row:${row} / span ${rowSpan}!important}`);
        tell("lv-place", { id, area: done.area });
        return;
      }
      const board = current()?.closest("[data-board]");
      if (!board) return;
      const { x, y, scale } = tracks(board);
      const id = board.getAttribute("data-n")!;
      if (done.kind === "row") {
        const height = Math.round(Math.max(8, done.at - y.starts[done.index]) / scale);
        const heights = y.ends.map((end, i) => (i === done.index ? height * scale : end - y.starts[i]));
        preview(`[data-n="${id}"]{grid-template-rows:${heights.map((h) => `${h}px`).join(" ")}!important}`);
        tell("lv-row", { id, index: done.index, height });
        return;
      }
      const widths = x.ends.map((end, i) => end - x.starts[i]);
      const pair = widths[done.index] + widths[done.index + 1];
      const left = Math.min(Math.max(done.at - x.starts[done.index], 20), pair - 20);
      widths[done.index] = left;
      widths[done.index + 1] = pair - left;
      preview(`[data-n="${id}"]{grid-template-columns:${widths.map((w) => `${w}px`).join(" ")}!important}`);
      const average = widths.reduce((sum, w) => sum + w, 0) / widths.length;
      tell("lv-columns", { id, columns: widths.map((w) => Math.min(100, Math.max(0.05, Math.round((w / average) * 100) / 100))) });
    },
    cancel() {
      gesture = null;
    },
    /** Размеры детей обычного блока — из них получается полотно. */
    measure(block: Element) {
      const style = getComputedStyle(block);
      const box = block.getBoundingClientRect();
      const px = (value: string) => parseFloat(value) || 0;
      const scale = scaleFor(block.closest("[data-lv-page]")?.clientWidth ?? innerWidth);
      const left = box.left + px(style.paddingLeft);
      const top = box.top + px(style.paddingTop);
      return {
        width: (box.width - px(style.paddingLeft) - px(style.paddingRight)) / scale,
        items: [...block.children]
          .filter((child) => child.hasAttribute("data-n") && !["absolute", "fixed"].includes(getComputedStyle(child).position) && getComputedStyle(child).display !== "none")
          .map((child) => {
            const r = child.getBoundingClientRect();
            return { id: child.getAttribute("data-n")!, x: (r.left - left) / scale, y: (r.top - top) / scale, w: r.width / scale, h: r.height / scale };
          }),
      };
    },
    destroy() {
      cancelAnimationFrame(frame);
      root.remove();
    },
  };
}
