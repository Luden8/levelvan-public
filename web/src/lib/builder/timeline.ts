// Анимация действиями. У элемента список действий «с такого-то момента столько-то длиться: было → стало».
// Основные действия идут по дорожке секции (по появлению или по прокрутке), отдельные — по щелчку
// и под мышью. Играет их GreenSock (components/builder/timelines.ts), здесь только расчёты.
//
// «Было» и «стало» хранят отличия от обычного вида. Действие трогает только названные свойства:
// начинает с «было» (не названо — с того, чем элемент стал до этого) и приходит в «стало»
// (не названо — в обычный вид).
import type { Action, Ease, Mask, Node, Pose, Style, Timeline, Trigger } from "./types";
import { children } from "./validate";

type Box = Extract<Node, { type: "box" }>;
const order = ["style", "tablet", "phone"] as const;
export type Width = (typeof order)[number];

export const MAX_LENGTH = 30;
export const MAX_ACTIONS = 20;

export const props = ["x", "y", "scale", "rotate", "opacity", "blur", "crop", "color", "background"] as const;
export type Prop = (typeof props)[number];
/** Обычный вид; цвета у каждого элемента свои. */
export const usual: Pose = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blur: 0, crop: 0 };

/** Характер движения: название и то же самое для GreenSock. */
export const eases: Record<Ease, [string, string]> = {
  out: ["Мягко", "power3.out"],
  smooth: ["Плавно", "power1.inOut"],
  back: ["С перелётом", "back.out(1.7)"],
  elastic: ["Пружина", "elastic.out(1, 0.5)"],
  bounce: ["Отскок", "bounce.out"],
  linear: ["Ровно", "none"],
};

export const masks: Record<Mask, string> = { left: "Слева", bottom: "Снизу", window: "Окном из середины", circle: "Кругом" };

export const round = (value: number) => Math.round(value * 20) / 20;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export const triggerOf = (action: Action): Trigger => action.on ?? "main";

/** Действия элемента на этой ширине: узкая наследует от широкой. */
export const actionsOf = (node: Node, width: Width): Action[] =>
  (width === "phone" && node.phone?.actions) || (width !== "style" && node.tablet?.actions) || node.style?.actions || [];

export const maskOf = (node: Node, width: Width): Mask => (width === "phone" && node.phone?.mask) || (width !== "style" && node.tablet?.mask) || node.style?.mask || "left";

export const animated = (node: Node) => order.some((width) => node[width]?.actions?.length);

export const sorted = (actions: Action[]) => actions.toSorted((a, b) => a.at - b.at);

const touched = (action: Action) => props.filter((prop) => action.from?.[prop] !== undefined || action.to?.[prop] !== undefined);

/** Каким элемент виден до и после действия номер index (номер — в списке всех действий по началу). */
export function states(actions: Action[], index: number): { from: Pose; to: Pose } {
  const list = sorted(actions);
  let now: Pose = {};
  for (let i = 0; i <= index && i < list.length; i++) {
    if (list[index] && triggerOf(list[i]) !== triggerOf(list[index])) continue;
    const from: Pose = { ...now, ...list[i].from };
    const to: Pose = { ...now };
    for (const prop of touched(list[i])) Object.assign(to, { [prop]: list[i].to?.[prop] ?? usual[prop] });
    if (i === index) return { from: { ...usual, ...from }, to: { ...usual, ...to } };
    now = to;
  }
  return { from: usual, to: usual };
}

/** Что действие делает, словами: так подписаны полоски. */
export function title(action: Action): string {
  const from = action.from ?? {};
  const to = action.to ?? {};
  if (from.opacity === 0) {
    const how = from.y ? (from.y > 0 ? " снизу" : " сверху") : from.x ? (from.x < 0 ? " слева" : " справа") : from.scale !== undefined ? ", увеличиваясь" : from.blur ? " из дымки" : "";
    return `Появиться${how}`;
  }
  if (from.crop) return "Открыться";
  if (to.opacity === 0) return "Исчезнуть";
  const has = (...names: Prop[]) => names.some((name) => from[name] !== undefined || to[name] !== undefined);
  const parts = [
    has("x", "y") && "Переехать",
    has("scale") && ((to.scale ?? 1) >= (from.scale ?? 1) ? "Увеличить" : "Уменьшить"),
    has("rotate") && "Повернуть",
    has("color", "background") && "Перекрасить",
    has("blur") && "Размыть",
    has("opacity") && "Прозрачность",
    has("crop") && "Скрыть",
  ].filter(Boolean);
  return parts.length ? parts.join(" + ") : "Пока без изменений";
}

// ---- готовые появления

export const appearances = {
  fade: ["Проявиться", { opacity: 0 }],
  up: ["Всплыть", { opacity: 0, y: 6 }],
  left: ["Слева", { opacity: 0, x: -6 }],
  right: ["Справа", { opacity: 0, x: 6 }],
  zoom: ["Увеличиться", { opacity: 0, scale: 0.8 }],
  blur: ["Из дымки", { opacity: 0, blur: 14 }],
  wipe: ["Шторкой", { crop: 100 }],
} as const satisfies Record<string, readonly [string, Pose]>;
export type Appearance = keyof typeof appearances;

export const appearance = (kind: Appearance, at: number, long = 0.6): Action => ({ at: round(at), long, from: { ...appearances[kind][1] }, ease: "out" });

const arrival = (action: Action) => action.from?.opacity === 0 || !!action.from?.crop;

// ---- куски секции

/** Куски секции, из которых состоит дорожка: обёртки и колонки без фона раскрываются. */
export function parts(section: Node): Node[] {
  if (section.type !== "box") return [section];
  const kids = section.children ?? [];
  if (kids.length === 1 && kids[0].type === "box") return parts(kids[0]);
  // на свободной сетке порядок — как читают: по рядам, затем по колонкам
  const ordered = section.style?.rows ? kids.toSorted((a, b) => (a.style?.row ?? 99) - (b.style?.row ?? 99) || (a.style?.col ?? 1) - (b.style?.col ?? 1)) : kids;
  return ordered.flatMap((child) =>
    child.type === "box" && !child.style?.background && !child.style?.backgroundImage && (child.children?.length ?? 0) > 1 ? child.children! : [child],
  );
}

const inside = (node: Node): Node[] => children(node).flatMap((child) => [child, ...inside(child)]);

/** Строки дорожки: куски секции и всё с действиями, что лежит глубже них или вне их. */
export function rows(section: Node): Node[] {
  const out = parts(section);
  for (const node of [section, ...inside(section)]) if (animated(node) && !out.includes(node)) out.push(node);
  return out;
}

/** Насколько хвост очереди (слова, буквы, вложенные) выходит за действие. */
export const tail = (node: Node) => {
  if (node.motion?.by) return 0.6;
  if (!node.motion?.stagger) return 0;
  const count = node.type === "repeat" ? (node.limit ?? 6) : node.type === "box" ? (node.children?.length ?? 1) : 1;
  return 0.15 * (clamp(count, 1, 12) - 1);
};

/** Где кончается последнее действие секции. */
export const endOf = (section: Node, width: Width = "style", trigger: Trigger = "main") =>
  Math.max(
    0,
    ...[section, ...inside(section)].flatMap((node) =>
      actionsOf(node, width)
        .filter((action) => triggerOf(action) === trigger)
        .map((action) => action.at + action.long + tail(node)),
    ),
  );

/** Длина не короче нынешней, в которую помещается всё на любой ширине. */
export const fit = (section: Node, length: number, pin?: boolean) => {
  const end = Math.max(...order.map((width) => endOf(section, width))) - 0.001;
  return clamp(Math.max(length, pin ? Math.ceil(end) : Math.ceil(end * 2) / 2), 1, MAX_LENGTH);
};

// ---- правка

/** Меняет узлы внутри секции; дорожка появляется и растягивается, если действиям нужно место. */
export function inSection(section: Box, ids: string[], change: (node: Node, index: number) => Node): Box {
  const walk = (node: Node): Node => {
    let next = node;
    if (next.type === "box" && next.children) next = { ...next, children: next.children.map(walk) };
    else if (next.type === "repeat") next = { ...next, item: walk(next.item) };
    const index = ids.indexOf(node.id!);
    return index < 0 ? next : change(next, index);
  };
  const result = walk(section) as Box;
  const main = [result, ...inside(result)].some((node) => order.some((width) => node[width]?.actions?.some((action) => !action.on)));
  if (!result.timeline && !main) return result;
  const timeline: Timeline = result.timeline ?? { run: "view", length: 1.5 };
  return { ...result, timeline: { ...timeline, length: fit(result, timeline.length, timeline.pin) } };
}

/** Записывает действия на эту ширину. */
export const withActions = (node: Node, width: Width, actions: Action[], mask?: Mask): Node => ({
  ...node,
  [width]: { ...node[width], actions: sorted(actions).slice(0, MAX_ACTIONS), ...(mask ? { mask } : {}) },
});

/** С какого момента ставить новое действие: после своих, а если своих нет — после всех остальных. */
function nextAt(section: Node, node: Node, width: Width, trigger: Trigger) {
  const own = actionsOf(node, width).filter((action) => triggerOf(action) === trigger);
  if (own.length) return round(Math.max(...own.map((action) => action.at + action.long)));
  return trigger === "main" ? round(Math.min(endOf(section, width), MAX_LENGTH - 1)) : 0;
}

export type NewAction = Appearance | "change" | "vanish";

/**
 * Даёт элементам действие. Появление заменяет прежнее появление; «изменить» — пустое действие,
 * у которого «Стало» зададут на странице. oneByOne — каждый следующий чуть позже.
 */
export function addAction(section: Box, ids: string[], kind: NewAction, width: Width, trigger: Trigger, oneByOne = false): Box {
  const starts: number[] = [];
  for (const node of [section, ...inside(section)]) if (ids.includes(node.id!)) starts.push(nextAt(section, node, width, trigger));
  // нескольким сразу — общее начало
  const common = ids.length > 1 ? Math.max(0, ...starts) : (starts[0] ?? 0);
  return inSection(section, ids, (node, index) => {
    const old = actionsOf(node, width);
    const arrives = kind !== "change" && kind !== "vanish";
    const before = arrives ? old.find((action) => triggerOf(action) === trigger && arrival(action)) : undefined;
    const at = round((before?.at ?? common) + (oneByOne ? index * 0.15 : 0));
    const base: Action = arrives ? appearance(kind, at, before?.long) : kind === "vanish" ? { at, long: 0.5, to: { opacity: 0 }, ease: "smooth" } : { at, long: 0.8, ease: "out" };
    const action: Action = trigger === "main" ? base : { ...base, on: trigger };
    return withActions(node, width, [...old.filter((a) => a !== before), action], kind === "wipe" ? "left" : undefined);
  });
}

/** Два края полоски: так их называют на дорожке, в панели и на странице. */
export const edges = { from: "в начале", to: "в конце" } as const;
/** Какой край открыть, когда щёлкнули по полоске: тот, где что-то задано. */
export const edgeOf = (action: Action): "from" | "to" => (action.to || !action.from ? "to" : "from");
/** Отметка на дорожке: секунды, а у прокрутки — доля пути. */
export const mark = (time: number, length: number, scroll: boolean) =>
  scroll ? `${Math.round((time / length) * 100)}%` : `${String(Math.round(time * 100) / 100).replace(".", ",")} с`;

/** Свойства «в начале» или «в конце»; null убирает свойство. */
export function setPose(action: Action, side: "from" | "to", change: { [P in Prop]?: Pose[P] | null }): Action {
  const pose: Record<string, unknown> = { ...action[side] };
  for (const [name, value] of Object.entries(change)) {
    if (value === null || value === undefined) delete pose[name];
    else pose[name] = value;
  }
  const next = { ...action, [side]: pose as Pose };
  if (!Object.keys(pose).length) delete next[side];
  return next;
}

/** Снимает с узла все действия на всех ширинах и очередь. Вложенных не трогает. */
export function unact(node: Node): Node {
  const next = { ...node };
  for (const width of order) {
    if (!next[width]?.actions && !next[width]?.mask) continue;
    const style: Style = { ...next[width] };
    delete style.actions;
    delete style.mask;
    next[width] = style;
  }
  if (next.motion) {
    const motion = { ...next.motion };
    for (const key of ["enter", "delay", "duration", "by", "stagger"] as const) delete motion[key];
    if (Object.keys(motion).length) next.motion = motion;
    else delete next.motion;
  }
  return next;
}

function strip(node: Node): Node {
  const next = unact(node);
  if (next.type === "box" && next.children) next.children = next.children.map(strip);
  if (next.type === "repeat") next.item = strip(next.item);
  return next;
}

export function clearTimeline(section: Box): Box {
  const next = strip(section) as Box;
  delete next.timeline;
  // обычное движение самой секции остаётся
  if (section.motion && !animated(section)) next.motion = section.motion;
  return next;
}

// ---- вся секция в один щелчок

export const presets = [
  ["words", "Заголовок по словам", "Сначала заголовок по словам, за ним остальное по порядку"],
  ["wave", "Волной", "Всё всплывает одно за другим"],
  ["wipe", "Шторкой", "Картинки открываются шторкой, тексты въезжают слева"],
] as const;
export type Preset = (typeof presets)[number][0];

const picture = (node: Node) => node.type === "image" || node.type === "drawing";
const list = (node: Node) => node.type === "repeat" || (node.type === "box" && (node.children?.length ?? 0) > 1);

export function applyPreset(section: Box, preset: Preset): Box {
  const base = clearTimeline(section);
  const items = parts(base).slice(0, 16);
  const heading = items.find((n) => n.type === "text" && (n.tag === "h1" || n.tag === "h2")) ?? items.find((n) => n.type === "text");
  const plan = new Map<Node, { action: Action; by?: "words"; stagger?: boolean; mask?: Mask }>();
  let at = 0;
  for (const node of items) {
    const stagger = list(node) || undefined;
    if (preset === "wave") {
      plan.set(node, { action: appearance("up", at, 0.7), stagger });
      at += 0.15;
    } else if (picture(node)) {
      // картинка идёт вместе с заголовком, а не ждёт своей очереди
      plan.set(node, preset === "wipe" ? { action: appearance("wipe", 0, 1.2), mask: "left" } : { action: appearance("zoom", 0.3, 1.2) });
    } else if (preset === "wipe") {
      plan.set(node, { action: appearance(list(node) ? "up" : "left", at + 0.3, 0.7), stagger });
      at += 0.2;
    } else if (node === heading) {
      plan.set(node, { action: appearance("up", at), by: "words" });
      at += 0.8;
    } else {
      plan.set(node, { action: appearance(node.type === "link" ? "zoom" : "up", at), stagger });
      at += 0.25;
    }
  }
  const apply = (node: Node): Node => {
    const step = plan.get(node);
    let next = { ...node };
    if (step) {
      next.style = { ...next.style, actions: [step.action], ...(step.mask ? { mask: step.mask } : {}) };
      const extra = { ...(step.by ? { by: step.by } : {}), ...(step.stagger ? { stagger: true } : {}) };
      if (Object.keys(extra).length) next.motion = { ...next.motion, ...extra };
    }
    if (next.type === "box" && next.children) next = { ...next, children: next.children.map(apply) };
    return next;
  };
  const run = section.timeline && !section.timeline.pin ? section.timeline.run : "view";
  const result = apply(base) as Box;
  return { ...result, timeline: { run, length: fit(result, 1) } };
}

// ---- замирающая сцена

const middle = (row: number, col: number, colSpan: number, rowSpan = 2) => ({ col, colSpan, row, rowSpan });

/** Новая сцена с готовым примером: видно, как это работает, и есть что менять. */
export function newScene(heading: Node, first: Node, second: Node): Node {
  const text = (node: Node, row: number, size: number, actions: Action[]): Node => ({
    ...node,
    style: { ...node.style, ...middle(row, 3, 8), textAlign: "center", fontSize: size, actions },
    tablet: { ...node.tablet, fontSize: Math.round(size * 0.75) },
    phone: { ...node.phone, ...middle(row, 1, 12), fontSize: Math.max(18, Math.round(size * 0.5)) },
  });
  const arrive = (at: number): Action => ({ at, long: 1, from: { opacity: 0, y: 10 }, ease: "smooth" });
  return {
    type: "box",
    timeline: { run: "scroll", pin: true, length: 2 },
    style: { layout: "grid", columns: 12, rows: Array<number>(6).fill(120), gap: 0, padding: [0, 40], background: "#0f0f0f", color: "#ffffff" },
    phone: { padding: [0, 16] },
    children: [
      text(heading, 3, 64, [{ at: 0, long: 1, to: { y: -22, scale: 0.7 }, ease: "smooth" }]),
      text(first, 4, 28, [arrive(0), { at: 1, long: 1, to: { opacity: 0, y: -8 }, ease: "smooth" }]),
      text(second, 4, 28, [arrive(1)]),
    ],
  };
}

const merged = (node: Node, width: Width): Style => Object.assign({}, node.style, width !== "style" && node.tablet, width === "phone" && node.phone);

/** Высота сцены в пикселях макета: по ней всё уменьшается, чтобы влезть в экран. */
export function stageHeight(node: Node, width: Width) {
  const style = merged(node, width);
  const heights = style.rows ?? [];
  const [top = 0, , bottom = top] = ([] as number[]).concat(style.padding ?? 0);
  const total = heights.reduce((sum, row) => sum + (row || 120), 0) + Math.max(0, heights.length - 1) * (style.gap ?? 0) + top + bottom;
  return Math.max(720, Math.round(total));
}

/** Карточки стопкой: список в колонку, каждая карточка прилипает, следующая наезжает на неё. */
export function stacked(list: Extract<Node, { type: "repeat" }>, width: Width, value: boolean | null): Node {
  const next = structuredClone(list);
  const item = (next.item[width] ??= {});
  if (value === null) delete item.sticky;
  else item.sticky = value;
  if (value) {
    (next[width] ??= {}).layout = "column";
    // в сетке карточке прилипать некуда: убираем сетку и там, где её задали отдельно
    if (width === "style") for (const narrow of ["tablet", "phone"] as const) delete next[narrow]?.layout;
  }
  return next;
}

type Section = Extract<Node, { type: "box" }>;

/** «Когда листают»: уезжает как всё, стоит один или замирает весь экран. */
export type Scrolls = "flow" | "stick" | "pin";

/** Меняется ли в секции хоть что-то по её дорожке: полоска без «в начале» и «в конце» не в счёт. */
export const moves = (section: Node) =>
  [section, ...inside(section)].some((node) => order.some((width) => node[width]?.actions?.some((action) => triggerOf(action) === "main" && (action.from || action.to))));

/** Секция-полотно, у которой экран замирает на время прокрутки. */
export function pinned(section: Section): Section {
  // стоять ровно столько, сколько идёт движение: лишние экраны выглядят как зависшая прокрутка
  const length = moves(section) ? fit(section, 1, true) : 1;
  return { ...section, timeline: { run: "scroll", pin: true, length } };
}

/** Элемент уезжает или прилипает; экран секции при этом отпускаем. */
export function released(section: Section, id: string, width: Width, sticky: boolean): Section {
  const walk = (node: Node): Node => {
    if (node.id === id) {
      // на узкой ширине «не прилипает» значит перебить то, что задано шире
      const style: Style = { ...node[width], sticky };
      if (!sticky && width === "style") delete style.sticky;
      return { ...node, [width]: style };
    }
    if (node.type === "box" && node.children) return { ...node, children: node.children.map(walk) };
    if (node.type === "repeat") return { ...node, item: walk(node.item) };
    return node;
  };
  const next = walk(section) as Section;
  if (!next.timeline?.pin) return next;
  if (animated(next) || rows(next).some(animated)) return { ...next, timeline: { run: "scroll", length: next.timeline.length } };
  const { timeline, ...rest } = next;
  return rest as Section;
}

// ---- «когда запускать»: то, что выбирают первым

export type When = "view" | "scroll" | "click" | "hover";

export const whens: Record<When, [name: string, note: string]> = {
  view: ["Появление", "когда доехали до блока"],
  scroll: ["Прокрутка", "пока листают"],
  click: ["Щелчок", "нажали на элемент"],
  hover: ["Наведение", "навели мышь"],
};

export const triggerFor = (when: When): Trigger => (when === "click" || when === "hover" ? when : "main");
export const whenOf = (section: Section, trigger: Trigger): When => (trigger === "main" ? (section.timeline?.run ?? "view") : trigger);

/** Первое действие под выбранное «когда» — сразу заметное, чтобы было что менять. */
export function begin(section: Section, id: string, when: When, width: Width): Section {
  const trigger = triggerFor(when);
  let next = addAction(section, [id], trigger === "main" ? "up" : "change", width, trigger);
  if (trigger !== "main") {
    next = inSection(next, [id], (node) =>
      withActions(
        node,
        width,
        actionsOf(node, width).map((action) => (triggerOf(action) === trigger && !action.from && !action.to ? { ...action, to: { scale: 1.1 } } : action)),
      ),
    );
  }
  return runAs(next, when);
}

/** Дорожка у секции одна: «появление» или «прокрутка» — на всех; замирает экран только у прокрутки. */
function runAs(section: Section, when: When): Section {
  if (triggerFor(when) !== "main") return section;
  const { length, pin } = section.timeline!;
  return { ...section, timeline: when === "scroll" ? { run: "scroll", length, ...(pin ? { pin } : {}) } : { run: "view", length } };
}

// ---- мои эффекты: движение элемента под одним запуском, сохранённое под своим названием

export type Recipe = { when: When; actions: Action[]; mask?: Mask; by?: "words" | "letters"; stagger?: boolean };
export type Effect = Recipe & { id: string; name: string };

/** Всё движение элемента под этим запуском, отсчитанное от нуля. Чужой «по чему щёлкают» не переносится. */
export function recipeOf(section: Section, node: Node, width: Width, trigger: Trigger): Recipe {
  const own = sorted(actionsOf(node, width)).filter((action) => triggerOf(action) === trigger);
  const start = own[0]?.at ?? 0;
  const actions = own.map((action) => {
    const copy = { ...action, at: round(action.at - start) };
    delete copy.source;
    return copy;
  });
  return {
    when: whenOf(section, trigger),
    actions,
    ...(actions.some((a) => a.from?.crop || a.to?.crop) ? { mask: maskOf(node, width) } : {}),
    ...(node.type === "text" && node.motion?.by ? { by: node.motion.by } : {}),
    ...(node.motion?.stagger ? { stagger: true } : {}),
  };
}

const stable = (value: unknown): string =>
  JSON.stringify(value, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).toSorted(([a], [b]) => a.localeCompare(b))) : v));

export const sameRecipe = ({ when, actions, mask, by, stagger }: Recipe, other: Recipe) => stable({ when, actions, mask, by, stagger }) === stable(other);

/** Эффект заменяет прежнее движение того же запуска и встаёт на его место; новичкам — после соседей. */
export function applyEffect(section: Section, ids: string[], effect: Recipe, width: Width, oneByOne = false): Section {
  const trigger = triggerFor(effect.when);
  const starts = [section, ...inside(section)]
    .filter((node) => ids.includes(node.id!))
    .map((node) => {
      const own = actionsOf(node, width).filter((action) => triggerOf(action) === trigger);
      return own.length ? Math.min(...own.map((action) => action.at)) : nextAt(section, node, width, trigger);
    });
  const common = ids.length > 1 ? Math.max(0, ...starts) : (starts[0] ?? 0);
  const next = inSection(section, ids, (node, index) => {
    const start = common + (oneByOne ? index * 0.15 : 0);
    const added = effect.actions.map((action) => ({ ...action, at: round(Math.min(start + action.at, MAX_LENGTH)) }));
    const result = withActions(node, width, [...actionsOf(node, width).filter((action) => triggerOf(action) !== trigger), ...added], effect.mask);
    // выход по словам и очередь — только тем, кому они подходят
    const motion = { ...result.motion };
    if (node.type === "text") {
      if (effect.by) motion.by = effect.by;
      else delete motion.by;
    }
    if (effect.stagger && list(node)) motion.stagger = true;
    if (Object.keys(motion).length) result.motion = motion;
    else delete result.motion;
    return result;
  });
  return runAs(next, effect.when);
}

/** Какой картинкой-движением показать эффект на карточке. */
export function kindOf({ actions }: Recipe): Appearance | "change" | "vanish" {
  const from = actions[0]?.from ?? {};
  if (from.crop) return "wipe";
  if (from.opacity === 0) return from.x ? (from.x < 0 ? "left" : "right") : from.y ? "up" : from.scale !== undefined ? "zoom" : from.blur ? "blur" : "fade";
  return actions[0]?.to?.opacity === 0 ? "vanish" : "change";
}
