// Прежние виды анимации переводятся в действия при чтении: «сцена» с кадрами, «серия» с
// расписанием появлений и точки на дорожке. Черновики и опубликованные страницы открываются как были.
import { appearance, fit, usual, type Appearance } from "./timeline";
import type { Action, Node, PageDoc, Pose, Style, Timeline } from "./types";

type Frame = { x?: number; y?: number; scale?: number; rotate?: number; hidden?: boolean };
type Point = Pose & { at: number; ease?: Action["ease"] };
type OldStyle = Style & { frames?: Frame[]; keys?: Point[] };
type Old = Node & { scene?: number; series?: "view" | "scroll" };
const widths = ["style", "tablet", "phone"] as const;
type Name = keyof Pose;

/** Значение свойства в момент t между точками; до первой и после последней держится. */
function valueAt(points: Point[], name: Name, t: number) {
  const own = points.filter((point) => point[name] !== undefined);
  const next = own.findIndex((point) => point.at > t + 0.001);
  if (next === 0) return own[0][name];
  if (next < 0) return own.at(-1)![name];
  const [from, to] = [own[next - 1], own[next]];
  const [a, b] = [from[name], to[name]];
  if (typeof a !== "number" || typeof b !== "number") return a;
  return Math.round((a + ((b - a) * (t - from.at)) / (to.at - from.at)) * 100) / 100;
}

/** Точки → действия: по действию на каждый отрезок, где что-то меняется. */
function fromPoints(raw: Point[]): Action[] {
  const points = raw.toSorted((a, b) => a.at - b.at);
  const names = [...new Set(points.flatMap((point) => Object.keys(point)))].filter((name): name is Name => name !== "at" && name !== "ease");
  const times = [...new Set(points.map((point) => point.at))];
  const actions: Action[] = [];
  const covered = new Set<Name>();
  for (let i = 0; i + 1 < times.length; i++) {
    const [at, end] = [times[i], times[i + 1]];
    const from: Record<string, unknown> = {};
    const to: Record<string, unknown> = {};
    for (const name of names) {
      const a = valueAt(points, name, at);
      const b = valueAt(points, name, end);
      // до первого своего изменения свойство задаётся в «было», дальше оно продолжает прошлое
      if (a === b) continue;
      if (!covered.has(name) && a !== usual[name]) from[name] = a;
      if (b !== usual[name]) to[name] = b;
      else if (from[name] === undefined) to[name] = b;
      covered.add(name);
    }
    if (!Object.keys(from).length && !Object.keys(to).length) continue;
    const ease = points.find((point) => point.at === end)?.ease;
    actions.push({ at, long: Math.round((end - at) * 100) / 100, ...(Object.keys(from).length ? { from } : {}), ...(Object.keys(to).length ? { to } : {}), ease: ease ?? "smooth" });
  }
  // что нигде не меняется, но отличается от обычного, держится всю дорожку
  const held = Object.fromEntries(names.filter((name) => !covered.has(name) && valueAt(points, name, 0) !== usual[name]).map((name) => [name, valueAt(points, name, 0)]));
  if (Object.keys(held).length) actions.unshift({ at: 0, long: 0.05, from: held, to: held });
  return actions;
}

/** Кадры: перемены переходят дальше, а сама перемена происходит между соседними кадрами. */
function fromFrames(frames: Frame[]): Point[] {
  const points: Point[] = [];
  const put = (at: number, name: Name, value: number) => {
    let point = points.find((p) => p.at === at);
    if (!point) points.push((point = { at }));
    Object.assign(point, { [name]: value });
  };
  const now: Record<string, number> = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 };
  frames.forEach((frame, i) => {
    const { hidden, ...rest } = frame;
    const change = { ...rest, ...(hidden === undefined ? {} : { opacity: hidden ? 0 : 1 }) };
    for (const [name, value] of Object.entries(change) as [Name, number][]) {
      if (value === now[name]) continue;
      if (i > 0) put(i - 1, name, now[name]);
      put(i, name, value);
      now[name] = value;
    }
  });
  return points;
}

/** Переписывает у всех узлов кадры и точки в действия. */
function convert(node: Node): Node {
  let next = { ...node };
  for (const width of widths) {
    const style = next[width] as OldStyle | undefined;
    if (!style?.keys && !style?.frames) continue;
    const { keys, frames, ...rest } = style;
    const actions = fromPoints(keys ?? fromFrames(frames!));
    next = { ...next, [width]: actions.length ? { ...rest, actions } : rest };
  }
  if (next.type === "box" && next.children) next = { ...next, children: next.children.map(convert) };
  if (next.type === "repeat") next = { ...next, item: convert(next.item) };
  return next;
}

const kinds: Record<string, Appearance> = { fade: "fade", up: "up", down: "up", left: "left", right: "right", zoom: "zoom", blur: "blur", wipe: "wipe" };

/** Серия: у участников motion.enter, delay и duration становятся действиями. */
function series(node: Node): Node {
  let next = { ...node };
  if (next.motion?.enter) {
    const { enter, delay = 0, duration = 0.8, ...motion } = next.motion;
    const action = appearance(kinds[enter!], delay, duration);
    if (enter === "down") action.from!.y = -6;
    next.style = { ...next.style, actions: [action], ...(enter === "wipe" ? { mask: "left" as const } : {}) };
    if (Object.keys(motion).length) next.motion = motion;
    else delete next.motion;
  }
  if (next.type === "box" && next.children) next = { ...next, children: next.children.map(series) };
  return next;
}

function section(node: Old): Node {
  const { scene, series: run, ...rest } = node;
  let next = rest as Node & { type: "box"; timeline?: Timeline };
  if (scene !== undefined) {
    next = { ...next, timeline: { run: "scroll", pin: true, length: Math.max(1, scene - 1) } };
  } else if (run !== undefined) {
    next = { ...next, children: next.children?.map(series), timeline: { run, length: 1 } };
  }
  next = convert(next) as typeof next;
  if (run !== undefined && scene === undefined) next = { ...next, timeline: { run, length: fit(next, 1) } };
  return next;
}

const outdated = (value: unknown): boolean =>
  !!value && typeof value === "object" && Object.entries(value).some(([key, inner]) => ["scene", "series", "keys", "frames"].includes(key) || outdated(inner));

/** Документ в нынешнем виде; нынешний возвращается как есть. */
export function modernize(doc: PageDoc): PageDoc {
  if (!outdated(doc.sections)) return doc;
  return { ...doc, sections: (doc.sections as Old[]).map(section) };
}
