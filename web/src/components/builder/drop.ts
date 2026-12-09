// Куда упадёт перетаскиваемый элемент. Считается по тому, что видно на странице.

export type Drop = { parent: string; before?: string; line: { x: number; y: number; w: number; h: number } };

const id = (el: Element) => el.getAttribute("data-n")!;
const kind = (el: Element) => el.getAttribute("data-kind");
export const nodeParent = (el: Element) => el.parentElement?.closest<HTMLElement>("[data-n]") ?? null;
/** Секция-сцена лежит в своей дорожке: соседей ищут уровнем выше. */
export const outer = (el: Element) => (el.parentElement?.hasAttribute("data-scene") ? el.parentElement : el);
const inner = (el: Element | null) => (el?.hasAttribute("data-scene") ? el.firstElementChild : el);
export const nextNode = (el: Element) => inner(outer(el).nextElementSibling);

export const isFree = (el: Element) => getComputedStyle(el).position === "absolute";
const elements = ["text", "image", "link", "drawing"];

/** Шаблон списка: из него нельзя выносить и в него нельзя заносить, там свои подстановки. */
const template = (container: Element | null) => container?.closest('[data-kind="repeat"]')?.getAttribute("data-n") ?? "";

const sideBySide = (container: Element) => {
  const style = getComputedStyle(container);
  if (style.display === "flex") return style.flexDirection.startsWith("row");
  return style.display === "grid" && style.gridTemplateColumns.split(" ").length > 1;
};

/** Перед соседом или после него — смотря с какой стороны мышь. */
function beside(target: Element, x: number, y: number): Drop {
  const container = nodeParent(target);
  const horizontal = !!container && sideBySide(container);
  const box = target.getBoundingClientRect();
  const after = horizontal ? x > box.left + box.width / 2 : y > box.top + box.height / 2;
  let next: Element | null = after ? nextNode(target) : target;
  while (next && !next.hasAttribute("data-n")) next = nextNode(next);
  const line = horizontal
    ? { x: (after ? box.right : box.left) - 2, y: box.top, w: 4, h: box.height }
    : { x: box.left, y: (after ? box.bottom : box.top) - 2, w: box.width, h: 4 };
  return { parent: container ? id(container) : "page", before: next ? id(next) : undefined, line };
}

/** Внутрь блока: рядом с ближайшим к мыши ребёнком, в пустой — просто внутрь. */
function into(container: Element, dragged: Element, x: number, y: number): Drop {
  const distance = (el: Element) => {
    const box = el.getBoundingClientRect();
    return Math.hypot(x - (box.left + box.width / 2), y - (box.top + box.height / 2));
  };
  const near = [...container.children].filter((child) => child.hasAttribute("data-n") && child !== dragged && !isFree(child)).sort((a, b) => distance(a) - distance(b))[0];
  if (near) return beside(near, x, y);
  const box = container.getBoundingClientRect();
  return { parent: id(container), line: { x: box.left, y: box.top, w: box.width, h: box.height } };
}

function find(dragged: Element, hit: Element, x: number, y: number) {
  // секции только меняются местами между собой
  if (!nodeParent(dragged)) {
    let section = hit;
    while (nodeParent(section)) section = nodeParent(section)!;
    return section === dragged ? null : beside(section, x, y);
  }
  let sibling: Element | null = hit;
  while (sibling && nodeParent(sibling) !== nodeParent(dragged)) sibling = nodeParent(sibling);
  const small = elements.includes(kind(dragged) ?? "");
  // блоки меняются местами с соседями; мелкий элемент можно и положить в соседний блок
  if (sibling && !(small && kind(sibling) === "box")) return beside(sibling, x, y);
  if (kind(hit) !== "box") return beside(hit, x, y);
  const box = hit.getBoundingClientRect();
  const edge = nodeParent(hit) && (y - box.top < 10 || box.bottom - y < 10);
  return edge ? beside(hit, x, y) : into(hit, dragged, x, y);
}

export function dropAt(dragged: Element, x: number, y: number): Drop | null {
  const hit = document
    .elementsFromPoint(x, y)
    .map((el) => el.closest("[data-n]"))
    .find((el) => el && !isFree(el));
  if (!hit || hit.closest(`[data-n="${id(dragged)}"]`)) return null;
  const drop = find(dragged, hit, x, y);
  if (!drop || drop.before === id(dragged)) return null;

  const parent = nodeParent(dragged);
  if (parent) {
    const container = drop.parent === "page" ? null : document.querySelector(`[data-n="${drop.parent}"]`);
    if (!container || kind(container) !== "box" || container.closest(`[data-n="${id(dragged)}"]`) || template(container) !== template(parent)) return null;
  }
  // на полотне порядок не важен: элемент встанет вниз, а дальше его тянут по ячейкам
  const board = document.querySelector(`[data-n="${drop.parent}"][data-board]`);
  if (board && board !== parent) {
    const box = board.getBoundingClientRect();
    return { parent: drop.parent, line: { x: box.left, y: box.top, w: box.width, h: box.height } };
  }
  // то же самое место — двигать нечего
  const here = parent ? id(parent) : "page";
  const next = nextNode(dragged)?.getAttribute("data-n") ?? undefined;
  return drop.parent === here && drop.before === next ? null : drop;
}
