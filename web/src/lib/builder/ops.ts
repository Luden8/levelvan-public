// Правки страницы: ими пользуется AI, потом ими же будет пользоваться редактор мышью.
import { isBoard, onBoard } from "./board";
import type { Node, PageDoc } from "./types";
import { children } from "./validate";

export type Operation =
  /** parent: "page" — новая секция; before: перед кем поставить, иначе в конец. */
  | { op: "add"; parent: string; before?: string; node: Node }
  /** Меняет перечисленные свойства; style, tablet, phone, motion сливаются по ключам, null убирает. */
  | { op: "set"; id: string; props: Record<string, unknown> }
  | { op: "replace"; id: string; node: Node }
  | { op: "remove"; id: string }
  | { op: "move"; id: string; parent: string; before?: string };

export class OperationError extends Error {}

/** Даёт узлам без имени постоянные имена: по ним на них ссылаются правки. */
export function ensureIds(doc: PageDoc): PageDoc {
  let last = 0;
  const walk = (nodes: Node[], visit: (node: Node) => void) => {
    for (const node of nodes) {
      visit(node);
      walk(children(node), visit);
    }
  };
  const used = new Set<string>();
  walk(doc.sections, (node) => {
    const n = /^n(\d+)$/.exec(node.id ?? "");
    if (n) last = Math.max(last, Number(n[1]));
  });
  walk(doc.sections, (node) => {
    if (!node.id || used.has(node.id)) node.id = `n${++last}`;
    used.add(node.id);
  });
  return doc;
}

type Place = { list: Node[]; index: number } | { repeat: Extract<Node, { type: "repeat" }> };

function find(doc: PageDoc, id: string): { node: Node; place: Place } {
  const search = (list: Node[]): { node: Node; place: Place } | undefined => {
    for (const [index, node] of list.entries()) {
      if (node.id === id) return { node, place: { list, index } };
      if (node.type === "box") {
        const found = search(node.children ?? []);
        if (found) return found;
      }
      if (node.type === "repeat") {
        if (node.item.id === id) return { node: node.item, place: { repeat: node } };
        const found = search([node.item]);
        if (found && node.item.type === "box") return found;
      }
    }
  };
  const found = search(doc.sections);
  if (!found) throw new OperationError(`Нет узла «${id}».`);
  return found;
}

function insert(doc: PageDoc, parent: string, before: string | undefined, node: Node) {
  let list = doc.sections;
  if (parent !== "page") {
    const target = find(doc, parent).node;
    if (target.type !== "box") throw new OperationError(`В «${parent}» нельзя вкладывать: это не box.`);
    list = target.children ??= [];
  }
  const index = before ? list.findIndex((item) => item.id === before) : list.length;
  if (index < 0) throw new OperationError(`Рядом нет узла «${before}».`);
  list.splice(index, 0, node);
}

function detach(doc: PageDoc, id: string) {
  const { node, place } = find(doc, id);
  if ("repeat" in place) throw new OperationError(`«${id}» — шаблон списка: замени его (replace) или убери весь список.`);
  place.list.splice(place.index, 1);
  return node;
}

export function applyOperations(source: PageDoc, operations: Operation[]): PageDoc {
  const doc = structuredClone(source);
  for (const [i, operation] of operations.entries()) {
    try {
      switch (operation.op) {
        case "add":
          insert(doc, operation.parent, operation.before, structuredClone(operation.node));
          break;
        case "set": {
          const node = find(doc, operation.id).node as unknown as Record<string, unknown>;
          for (const [key, value] of Object.entries(operation.props ?? {})) {
            if (key === "type" || key === "id" || key === "__proto__") continue;
            if (key === "style" || key === "tablet" || key === "phone" || key === "motion") {
              const merged: Record<string, unknown> = { ...(node[key] as object), ...(value as object) };
              for (const name of Object.keys(merged)) if (merged[name] === null) delete merged[name];
              node[key] = merged;
              if (key === "motion" && !Object.keys(merged).length) delete node[key];
            } else if (value === null) delete node[key];
            else node[key] = value;
          }
          break;
        }
        case "replace": {
          const { place } = find(doc, operation.id);
          const next = { ...structuredClone(operation.node), id: operation.id };
          if ("repeat" in place) place.repeat.item = next;
          else place.list[place.index] = next;
          break;
        }
        case "remove":
          detach(doc, operation.id);
          break;
        case "move": {
          const target = operation.parent === "page" ? undefined : find(doc, operation.parent).node;
          const stays = target?.type === "box" && target.children?.some((child) => child.id === operation.id);
          let node = detach(doc, operation.id);
          // пришедшему на полотно нужно место в ячейках
          if (isBoard(target) && !stays) node = onBoard(target, node);
          insert(doc, operation.parent, operation.before, node);
          break;
        }
        default:
          throw new OperationError("Неизвестная операция.");
      }
    } catch (error) {
      throw new OperationError(`Правка ${i + 1}: ${error instanceof OperationError ? error.message : "не разобрать"}`);
    }
    // новым узлам имена нужны сразу: следующая правка может на них ссылаться
    ensureIds(doc);
  }
  return doc;
}
