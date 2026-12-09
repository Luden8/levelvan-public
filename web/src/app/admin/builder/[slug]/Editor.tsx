"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { askAi, clearPage, editPage, redo, removeEffect, saveEffect, undo, type Published, type Result } from "@/app/builder-actions";
import { actionsOf, edges, endOf, inSection, pinned, released, type Scrolls, setPose, sorted, states, tail, triggerOf, withActions, type Effect } from "@/lib/builder/timeline";
import type { Trigger } from "@/lib/builder/types";
import { removal, sectionAt, sectionKinds, type Edit, type Kind } from "@/lib/builder/blocks";
import { fromBoard, isBoard, toBoard, type Measured } from "@/lib/builder/board";
import { applyOperations, type Operation } from "@/lib/builder/ops";
import { onlyData, readable, stored } from "@/lib/builder/placeholders";
import { plain } from "@/lib/builder/rich";
import type { DraftKey } from "@/lib/builder/store";
import { label, pathTo } from "@/lib/builder/tree";
import type { DraftView } from "@/lib/builder/view";
import type { Picture } from "./controls";
import type { OwnFont } from "@/lib/builder/media";
import styles from "./Editor.module.css";
import { AddMenu } from "./AddMenu";
import { Dock } from "./Dock";
import { Icon } from "./icons";
import { Inspector } from "./Inspector";
import { Layers } from "./Layers";
import { effective, type Changes, type Width } from "./styleOf";
import { Publish } from "./Publish";
import type { Side } from "./Actions";
import { TimelineBar, type Picked } from "./TimelineBar";
import { Popup, Toolbar, type Rect } from "./Toolbar";
import { upload, uploadFont } from "./upload";

const devices = {
  desktop: ["Компьютер", 1280, "style"],
  tablet: ["Планшет", 820, "tablet"],
  phone: ["Телефон", 390, "phone"],
} as const;

const ideas = [
  "Собери продающую страницу этого курса с нуля",
  "Нарисуй декоративную картинку для первого экрана",
  "Покажи программу курса карточками в три колонки",
];

const Turn = ({ forward }: { forward?: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ display: "block", transform: forward ? "scaleX(-1)" : undefined }}>
    <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
  </svg>
);

type Props = { page: DraftKey; title: string; initial: DraftView; connected: boolean; pictures: Picture[]; published: Published | null; href: string; effects: Effect[]; fonts: OwnFont[] };

export function Editor({ page, title, initial, connected, pictures, href, ...props }: Props) {
  const [published, setPublished] = useState(props.published);
  const [effects, setEffects] = useState(props.effects);
  const [pending, setPending] = useState(false);
  const [library, setLibrary] = useState(pictures);
  const [fonts, setFonts] = useState(props.fonts);
  const [view, setView] = useState(initial);
  const [text, setText] = useState("");
  const [sent, setSent] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [device, setDevice] = useState<keyof typeof devices>("desktop");
  const [selected, setSelected] = useState("");
  const [browsing, setBrowsing] = useState(false);
  // слева слои или чат с AI; у пустой страницы сразу чат. drawer — вся левая панель
  const [chat, setChat] = useState(initial.empty);
  const [drawer, setDrawer] = useState(true);
  const talking = chat && drawer;
  const [more, setMore] = useState(false);
  const [rect, setRect] = useState<Rect | null>(null);
  const [adder, setAdder] = useState<{ before?: string; x: number; y: number } | null>(null);
  const [reply, setReply] = useState("");
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [notice, setNotice] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const shown = useRef(initial.stamp);
  const confirmed = useRef(initial);
  const saving = useRef(0);

  const tell = (type: string, data?: object) => frame.current?.contentWindow?.postMessage({ type, ...data }, location.origin);
  const path = pathTo(view.doc, selected);
  const picked = path.length ? { id: selected, label: label(path.at(-1)!, path.length === 1) } : null;
  // выбрано что-то в секции: её дорожка, чем она запускается и какое действие настраивают
  const level = devices[device][2];
  const root = path[0]?.type === "box" ? path[0] : undefined;
  const [extra, setExtra] = useState<string[]>([]);
  const [trigger, setTrigger] = useState<Trigger>("main");
  const [pick, setPick] = useState<Picked | null>(null);
  const [side, setSide] = useState<Side>(null);
  const [motion, setMotion] = useState(false);
  // дорожка нужна, только когда занимаются движением: на «Дизайне» всё место — странице
  const lead = root && (motion || extra.length > 0) ? root : undefined;
  const chosen = pick ? pathTo(view.doc, pick.id).at(-1) : undefined;
  const action = pick && chosen ? sorted(actionsOf(chosen, level))[pick.index] : undefined;
  const recording = side && lead && action && pick!.id === selected && triggerOf(action) === trigger ? side : null;
  // пунктир на странице: где элемент на другом краю полоски
  const other = recording === "from" ? "to" : "from";
  let ghost: { x: number; y: number; scale: number; rotate: number; label: string } | null = null;
  if (recording && !chosen!.motion?.by) {
    const both = states(sorted(actionsOf(chosen!, level)), pick!.index);
    const [now, then] = [both[recording], both[other]];
    const dx = (then.x ?? 0) - (now.x ?? 0);
    const dy = (then.y ?? 0) - (now.y ?? 0);
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5 || (then.scale ?? 1) !== (now.scale ?? 1) || (then.rotate ?? 0) !== (now.rotate ?? 0)) {
      ghost = { x: dx, y: dy, scale: then.scale ?? 1, rotate: (effective(chosen!, level).rotate ?? 0) + (then.rotate ?? 0), label: edges[other] };
    }
  }
  const length = !lead ? 1 : trigger === "main" ? (lead.timeline?.length ?? 1.5) : Math.max(1.5, Math.ceil((endOf(lead, level, trigger) + 0.5) * 2) / 2);
  // «дом» — вид, в котором секцию расставляют: обычная дорожка собрана в конце, остальные — в начале
  const home = trigger === "main" && !lead?.timeline?.pin ? length : 0;
  const key = `${lead?.id}:${trigger}`;
  const [head, setHead] = useState({ id: "", time: 0 });
  const time = recording ? (recording === "from" ? action!.at : action!.at + action!.long + tail(chosen!) - 0.001) : head.id === key ? Math.min(head.time, length) : home;
  const [playing, setPlaying] = useState(false);
  const cancel = useRef(() => {});
  // плеер дорожки: по кругу и вдвое медленнее
  const [player, setPlayer] = useState({ loop: false, speed: 1 });
  const playerNow = useRef(player);
  playerNow.current = player;
  const stop = () => {
    cancel.current();
    setPlaying(false);
  };
  const rest = () => {
    stop();
    setSide(null);
    setHead({ id: "", time: 0 });
  };
  const setTime = (next: number) => {
    stop();
    setSide(null);
    if (lead) setHead({ id: key, time: next });
  };
  const pickTrigger = (next: Trigger) => {
    rest();
    setPick(null);
    setTrigger(next);
  };
  /** Проигрывает дорожку в предпросмотре; wait — дать странице перерисоваться после правки. */
  const run = (wait = 0) => {
    if (!lead) return;
    stop();
    setSide(null);
    const id = key;
    // прокрутку показываем неторопливо, как листает человек
    const lasts = trigger === "main" && lead.timeline?.run === "scroll" ? Math.max(2, length * 1.2) : length;
    setPlaying(true);
    let start = performance.now() + wait;
    const frame = (now: number) => {
      const share = Math.min(Math.max(((now - start) * playerNow.current.speed) / (lasts * 1000), 0), 1);
      setHead({ id, time: Math.round(share * length * 100) / 100 });
      if (share < 1) return next();
      if (playerNow.current.loop) {
        const again = setTimeout(() => ((start = performance.now()), next()), 600);
        cancel.current = () => clearTimeout(again);
        return;
      }
      const timer = setTimeout(() => {
        setHead({ id: "", time: 0 });
        setPlaying(false);
      }, 600);
      cancel.current = () => clearTimeout(timer);
    };
    const next = () => {
      const request = requestAnimationFrame(frame);
      cancel.current = () => cancelAnimationFrame(request);
    };
    next();
  };
  // проиграть просят вместе с правкой, а дорожка может появиться как раз от неё: ждём новую страницу
  const [wanted, setWanted] = useState(0);
  useEffect(() => {
    if (wanted) run(900);
  }, [wanted]);
  const showTime = () => tell("lv-time", { id: lead?.id ?? "", trigger, time, record: recording ? pick!.id : "", label: recording ? edges[recording] : "", ghost, playing });
  const name = (id: string) => {
    const found = pathTo(view.doc, id);
    return found.length ? label(found.at(-1)!, found.length === 1) : "";
  };
  /** add — Shift: набрать несколько элементов одной секции. */
  const select = (id: string, add = false) => {
    stop();
    setSide(null);
    const top = pathTo(view.doc, id)[0]?.id;
    if (add && selected && id && id !== selected && top === root?.id) {
      const next = extra.includes(id) ? extra.filter((one) => one !== id) : [...extra, id];
      setExtra(next);
      setPick(null);
      return tell("lv-select", { id: selected, label: name(selected), also: next });
    }
    if (top !== root?.id) setTrigger("main");
    setExtra([]);
    setPick((now) => (now?.id === id ? now : null));
    setSelected(id);
    tell("lv-select", { id, label: name(id) });
  };
  /** Выбрать действие; record — сразу настраивать его вид в начале или в конце. */
  const choose = (next: Picked | null, record?: "from" | "to") => {
    stop();
    setHead({ id: "", time: 0 });
    setExtra([]);
    setPick(next);
    setSide(record ?? null);
    if (!next) return;
    setSelected(next.id);
    tell("lv-select", { id: next.id, label: name(next.id) });
  };

  /** Двойной щелчок: что можно править на месте, а что берётся из данных курса. */
  function startText(id: string) {
    const found = pathTo(view.doc, id);
    const node = found.at(-1);
    if (node?.type === "widget") return setNotice("Это готовый блок: его тексты берутся из данных курса.");
    if (node?.type !== "text" && node?.type !== "link") return;
    const list = found.some((step) => step.type === "repeat");
    if (list && onlyData(plain(node.text))) return setNotice("Этот текст подставляется из данных курса. Меняется в самом курсе.");
    const help = [
      "Enter — сохранить, Shift+Enter — новая строка, Esc — отменить.",
      node.type === "text" ? "Чтобы покрасить часть текста, выделите её мышью и выберите цвет." : "",
      /\{/.test(node.text) ? "То, что в [скобках], подставляется из данных курса." : "",
      list ? "Это шаблон списка: изменятся все карточки." : "",
    ];
    tell("lv-edit", { id, text: readable(node.text), help: help.filter(Boolean).join(" ") });
  }

  /** Сообщения из предпросмотра. */
  function receive(data: Record<string, unknown>) {
    const id = String(data.id ?? "");
    if (data.type === "lv-rect") setRect(data.rect as Rect | null);
    if (data.type === "lv-add") setAdder({ before: data.before ? String(data.before) : undefined, x: Number(data.x), y: Number(data.y) });
    if (data.type === "lv-picked") {
      setAdder(null);
      setReply(""); // взялись за другое — ответ AI не мешает, он остаётся в чате
      select(id, !!data.add);
    }
    if (data.type === "lv-ready") {
      tell("lv-mode", { on: !browsing });
      tell("lv-lock", { locked: busy });
      tell("lv-select", { id: selected, label: name(selected) });
      showTime();
      // пока рамка грузилась, страница могла измениться
      tell("lv-refresh");
    }
    if (data.type === "lv-edit-request") startText(id);
    if (data.type === "lv-text") {
      const text = stored(String(data.text));
      if (!text.trim()) return setNotice("Пустой текст не сохраняется. Чтобы убрать элемент, нажмите «Удалить».");
      save({ op: "set", id, props: { text } });
    }
    if (data.type === "lv-delete" && !busy) {
      const gone = removal(view.doc, id);
      if (gone) edit(gone);
    }
    if (data.type === "lv-place" && !busy) change(id, data.area as Changes);
    if (data.type === "lv-columns" && !busy) change(id, { columns: data.columns as number[] });
    if (data.type === "lv-row" && !busy) {
      const node = pathTo(view.doc, id).at(-1);
      if (!node) return;
      const rows = [...(effective(node, devices[device][2]).rows ?? [])];
      const index = Number(data.index);
      while (rows.length <= index) rows.push(40);
      rows[index] = Number(data.height);
      change(id, { rows });
    }
    if (data.type === "lv-measured") {
      const node = pathTo(view.doc, id).at(-1);
      const keep = pinAfter.current;
      pinAfter.current = "";
      if (node?.type !== "box") return;
      const board = toBoard(node, data.measured as Measured);
      edit({ operation: { op: "replace", id, node: keep ? pinned(board) : board }, select: keep || id });
    }
    if (data.type === "lv-move") move(id, String(data.parent), data.before ? String(data.before) : undefined);
    if (data.type === "lv-pose" && !busy && recording && id === pick!.id) {
      const list = sorted(actionsOf(chosen!, level));
      const now = states(list, pick!.index)[recording];
      const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value * 100) / 100));
      const values: Record<string, number> = {};
      if (data.x || data.y) {
        values.x = clamp((now.x ?? 0) + Number(data.x), -300, 300);
        values.y = clamp((now.y ?? 0) + Number(data.y), -300, 300);
      }
      if (data.scale !== 1) values.scale = clamp((now.scale ?? 1) * Number(data.scale), 0, 10);
      if (data.rotate) values.rotate = clamp((now.rotate ?? 0) + Number(data.rotate), -1080, 1080);
      const next = inSection(lead!, [id], (node) => withActions(node, level, list.map((a, i) => (i === pick!.index ? setPose(a, recording, values) : a))));
      edit({ operation: { op: "replace", id: lead!.id!, node: next }, select: id });
    }
    if (data.type === "lv-nudge") {
      const node = pathTo(view.doc, id).at(-1);
      if (!node) return;
      const now = effective(node, devices[device][2]);
      change(id, { x: Math.round((now.x ?? 0) + Number(data.dx)), y: Math.round((now.y ?? 0) + Number(data.dy)) });
    }
  }
  // Подписка одна, а обработчик всегда свежий.
  const handler = useRef(receive);
  handler.current = receive;

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setStage({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(area.current!);
    const message = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      handler.current(event.data ?? {});
    };
    addEventListener("message", message);
    return () => {
      observer.disconnect();
      removeEventListener("message", message);
    };
  }, []);

  useEffect(showTime, [lead?.id, trigger, time, recording, pick?.id, JSON.stringify(ghost), playing]);
  useEffect(() => () => cancel.current(), []);

  // Страница в рамке перерисовывается на месте: прокрутка и выделение остаются.
  useEffect(() => {
    if (shown.current === view.stamp) return;
    shown.current = view.stamp;
    tell("lv-refresh");
  }, [view.stamp]);

  // Пока работает AI, руками не двигаем: его правка легла бы поверх чужой.
  useEffect(() => {
    tell("lv-lock", { locked: busy });
  }, [busy]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [view.chat, sent, error, talking]);

  useEffect(() => {
    if (!busy) return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  async function act(action: () => Promise<Result>) {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      if (result.view) setView((confirmed.current = result.view));
      if (result.error) setError(result.error);
      return !result.error;
    } catch {
      setError("Связь с сервером оборвалась. Обновите страницу: правка могла сохраниться.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  // Ручная правка видна в панели сразу, а сервер подтверждает: ждать нажатия не нужно.
  async function save(operation: Operation) {
    try {
      const doc = applyOperations(view.doc, [operation]);
      setView((now) => ({ ...now, doc }));
    } catch {
      return; // страница успела измениться, и такого узла уже нет
    }
    setError("");
    saving.current++;
    setPending(true);
    let result: Result;
    try {
      result = await editPage(page, operation);
    } catch {
      result = { error: "Связь с сервером оборвалась. Обновите страницу." };
    }
    saving.current--;
    if (result.view) confirmed.current = result.view;
    if (result.error) {
      setError(result.error);
      setNotice(result.error);
    }
    if (!saving.current) {
      setView(confirmed.current);
      setPending(false);
    }
  }

  const change = (id: string, props: Changes, at: Width = devices[device][2]) => save({ op: "set", id, props: { [at]: props } });
  const move = (id: string, parent: string, before?: string) => save({ op: "move", id, parent, before });
  const edit = ({ operation, select: next }: Edit) => {
    save(operation);
    setSelected(next);
    // нового элемента на странице ещё нет: предпросмотр покажет его, когда перерисуется
    tell("lv-select", { id: next });
  };
  const pinAfter = useRef("");
  /** Что происходит с выбранным, пока листают. Замирающему экрану нужно полотно: включаем его сами. */
  const scrolls = (mode: Scrolls) => {
    if (!root) return;
    const id = root.id!;
    if (mode !== "pin") return edit({ operation: { op: "replace", id: root.id!, node: released(root, selected, level, mode === "stick") }, select: selected });
    if (isBoard(root)) return edit({ operation: { op: "replace", id: root.id!, node: pinned(root) }, select: selected });
    pinAfter.current = selected;
    tell("lv-measure", { id });
  };
  /** Полотно включается по тому, как блок выглядит сейчас, поэтому сначала спрашиваем размеры. */
  const toggleBoard = (id: string) => {
    const node = pathTo(view.doc, id).at(-1);
    if (isBoard(node)) edit({ operation: { op: "replace", id, node: fromBoard(node) }, select: id });
    else tell("lv-measure", { id });
  };
  /** Полка своих эффектов общая для всех страниц, в историю черновика она не входит. */
  const shelve = async (change: ReturnType<typeof saveEffect>) => {
    const done = await change.catch(() => ({ effects: undefined, error: "Не получилось связаться с сервером." }));
    if (done.effects) setEffects(done.effects);
    setError(done.error ?? "");
  };

  const addPicture = async (file: File) => {
    const media = await upload(file, page.slug);
    setLibrary((all) => [media, ...all.filter((item) => item.url !== media.url)]);
    return media.url;
  };
  const addFont = async (file: File) => {
    const font = await uploadFont(file);
    setFonts((all) => [font, ...all.filter((item) => item.url !== font.url)]);
    return font;
  };

  async function send(request: string) {
    if (!request.trim() || busy) return;
    setSent(request);
    setText("");
    setReply("");
    let answer = "";
    const ok = await act(async () => {
      const result = await askAi(page, request, picked?.id ?? "");
      const last = result.view?.chat.at(-1);
      if (last?.role === "assistant") answer = last.text;
      return result;
    });
    setReply(answer);
    setSent("");
    if (!ok) setText(request);
  }

  const width = devices[device][1];
  // под страницей — место для панели добавления
  const room = browsing ? stage.height : Math.max(0, stage.height - 58);
  const scale = Math.min(1, stage.width / width || 1);
  const left = Math.max(0, (stage.width - width * scale) / 2);
  const preview = `/draft/${page.slug}?edit=1${page.variant ? `&v=${page.variant}` : ""}`;

  return (
    <div className={styles.editor}>
      <header className={styles.bar}>
        <div className={`${styles.pill} ${styles.where}`}>
          <Link href="/admin" title="К управлению" aria-label="К управлению">
            ‹
          </Link>
          <strong title={title}>{title}</strong>
          <button type="button" title="Левая панель" aria-label="Левая панель" aria-pressed={drawer} onClick={() => setDrawer(!drawer)}>
            <Icon name="panel" />
          </button>
        </div>
        <div className={styles.pill}>
        <div className={styles.segment} role="group" aria-label="Ширина предпросмотра">
          {Object.entries(devices).map(([key, [label]]) => (
            <button key={key} type="button" title={label} aria-label={label} aria-pressed={device === key} onClick={() => setDevice(key as keyof typeof devices)}>
              <Icon name={key === "desktop" ? "monitor" : (key as "tablet" | "phone")} />
            </button>
          ))}
        </div>
        <button type="button" title="Отменить" aria-label="Отменить" disabled={busy || !view.canUndo} onClick={() => act(() => undo(page))}>
          <Turn />
        </button>
        <button type="button" title="Вернуть" aria-label="Вернуть" disabled={busy || !view.canRedo} onClick={() => act(() => redo(page))}>
          <Turn forward />
        </button>
        </div>
        <div className={styles.pill}>
        <button
          type="button"
          className={styles.test}
          title="Так увидит посетитель: щелчки, анимации и прокрутка работают"
          onClick={() => {
            rest();
            setBrowsing(!browsing);
            tell("lv-mode", { on: browsing });
            // выбранную секцию сами пролистываем, чтобы было видно её движение
            if (!browsing && root) tell("lv-demo", { id: root.id });
          }}
        >
          {browsing ? "✕ Вернуться к правке" : "▶ Проверить"}
        </button>
        <Publish page={page} doc={view.doc} stamp={view.stamp} empty={view.empty} waiting={busy || pending} published={published} href={href} onChange={setPublished} />
        <div className={styles.more}>
          <button type="button" aria-label="Ещё" aria-expanded={more} onClick={() => setMore(!more)}>
            ⋯
          </button>
          {more && (
            <div className={styles.menu}>
              <button type="button" title="Начать с чистого листа. Можно отменить." disabled={busy || view.empty} onClick={() => (setMore(false), act(() => clearPage(page)))}>
                Очистить страницу
              </button>
            </div>
          )}
        </div>
        </div>
      </header>

      <div className={styles.stage} ref={area}>
        <iframe
          ref={frame}
          title="Предпросмотр страницы"
          src={preview}
          style={{ width, height: room / scale, transform: `scale(${scale})`, left, borderRadius: 12 / scale }}
        />
        {rect && rect.id === selected && !browsing && !adder && !playing && !recording && !extra.length && (
          <Toolbar
            key={`${selected}:${device}`}
            doc={view.doc}
            rect={rect}
            frame={{ left, scale, width: stage.width, height: stage.height }}
            disabled={busy}
            connected={connected}
            library={library}
            onUpload={addPicture}
            onEdit={edit}
            onText={startText}
            onAsk={send}
          />
        )}
        {!browsing && !view.empty && !recording && (
          <Dock
            doc={view.doc}
            selected={picked?.id ?? ""}
            disabled={busy}
            library={library}
            onUpload={addPicture}
            onEdit={edit}
            onAi={() => (setDrawer(true), setChat(true))}
          />
        )}
        {recording && !browsing && (
          <div className={styles.record} role="status">
            <span>
              {name(pick!.id).split(" «")[0]}: как выглядит <b>{edges[recording]}</b>. Двигайте, тяните за уголок, крутите за кружок.
              {ghost && ` Пунктир — ${ghost.label}.`}
            </span>
            <button type="button" onClick={() => setSide(null)}>
              Готово
            </button>
          </div>
        )}
        {adder && !browsing && (
          <Popup
            className={styles.adder}
            limit={stage.height}
            left={Math.max(8, Math.min(left + adder.x * scale - 170, stage.width - 348))}
            tops={(height) => [adder.y * scale + 8, adder.y * scale - height - 40]}
          >
          <fieldset className={styles.group} disabled={busy} aria-label="Новая секция">
            <h3>
              Новая секция
              <button type="button" className={styles.reset} onClick={() => setAdder(null)}>
                закрыть
              </button>
            </h3>
            <AddMenu
              kinds={sectionKinds}
              library={library}
              onUpload={addPicture}
              onAdd={(what: Kind, src) => {
                edit(sectionAt(view.doc, adder.before, what, src));
                setAdder(null);
              }}
            />
          </fieldset>
          </Popup>
        )}
        {view.empty && !talking && !adder && (
          <button type="button" className={styles.first} onClick={() => setAdder({ x: width / 2, y: 80 })}>
            + Добавить секцию
          </button>
        )}
        {!talking && (busy ? sent : reply || (browsing && error)) && (
          <div className={styles.answer} role="status">
            <header>
              <strong>AI</strong>
              {!busy && (
                <button type="button" aria-label="Закрыть ответ" onClick={() => (setReply(""), setError(""))}>
                  ✕
                </button>
              )}
            </header>
            <div className={styles.said}>
              {busy ? (
                <p>
                  Работаю… {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
                </p>
              ) : (
                <p className={error ? styles.error : undefined}>{error || reply.replace(/\*\*(.+?)\*\*/g, "$1")}</p>
              )}
            </div>
            {!busy && !error && (
              <div className={styles.choice}>
                <button type="button" disabled={!view.canUndo} onClick={() => (setReply(""), act(() => undo(page)))}>
                  Отменить правку
                </button>
                <button type="button" onClick={() => setReply("")}>
                  Понятно
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {lead && !browsing && (
        <TimelineBar
          key={lead.id}
          section={lead}
          selected={[selected, ...extra]}
          width={level}
          onPin={(on) => scrolls(on ? "pin" : "flow")}
          trigger={trigger}
          pick={pick}
          side={recording}
          length={length}
          time={time}
          playing={playing}
          disabled={busy}
          loop={player.loop}
          speed={player.speed}
          onLoop={() => setPlayer({ ...player, loop: !player.loop })}
          onSpeed={() => setPlayer({ ...player, speed: player.speed === 1 ? 0.5 : 1 })}
          onTrigger={pickTrigger}
          onTime={setTime}
          onPlay={() => (playing ? rest() : run())}
          onSelect={select}
          onPick={choose}
          onEdit={edit}
        />
      )}

      {drawer && !browsing && (
        <aside className={styles.left} aria-label="Слои и чат с AI">
          <div className={styles.tabbar} role="tablist">
            <button type="button" role="tab" aria-selected={!chat} onClick={() => setChat(false)}>
              Слои
            </button>
            <button type="button" role="tab" aria-selected={chat} onClick={() => setChat(true)}>
              ✦ AI
            </button>
          </div>
          {!chat ? (
            <Layers doc={view.doc} selected={selected} extra={extra} disabled={busy} library={library} onSelect={select} onEdit={edit} onUpload={addPicture} />
          ) : (
            <>
          <div className={styles.log} ref={log} aria-live="polite">
            {!view.chat.length && !sent && (
              <div className={styles.hello}>
                <p>Опишите словами, что сделать со страницей. Любую правку можно отменить.</p>
                {ideas.map((idea) => (
                  <button key={idea} type="button" disabled={busy || !connected} onClick={() => send(idea)}>
                    {idea}
                  </button>
                ))}
              </div>
            )}
            {view.chat.map((m, i) => (
              <p key={i} className={styles[m.role]}>
                {m.text.replace(/\*\*(.+?)\*\*/g, "$1")}
              </p>
            ))}
            {sent && <p className={styles.user}>{sent}</p>}
            {busy && sent && (
              <p className={styles.note}>
                Работаю… {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
                {seconds > 20 && ". Большие правки занимают несколько минут."}
              </p>
            )}
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
          </div>

          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              send(text);
            }}
          >
            {!connected && <p className={styles.error}>AI не подключён: на сервере нет ключа Claude.</p>}
            <div className={styles.picked}>
              {picked ? (
                <>
                  <span>{picked.label}</span>
                  <button type="button" disabled={path.length < 2} onClick={() => select(path.at(-2)!.id!)} title="Взять блок, в котором это лежит">
                    Шире
                  </button>
                  <button type="button" onClick={() => select("")}>
                    Убрать
                  </button>
                </>
              ) : (
                <p className={styles.hint}>Щёлкните по элементу на странице, чтобы говорить о нём.</p>
              )}
            </div>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  send(text);
                }
              }}
              placeholder="Например: сделай заголовок крупнее и добавь под ним три преимущества"
              aria-label="Просьба к AI"
              maxLength={4000}
              rows={3}
            />
            <button type="submit" className={styles.send} disabled={busy || !connected || !text.trim()}>
              {busy ? "Подождите…" : "Отправить"}
            </button>
          </form>
            </>
          )}
        </aside>
      )}

      {!browsing && (
        <Inspector
          mine={{ list: effects, save: (name, recipe) => shelve(saveEffect(name, recipe)), remove: (id) => shelve(removeEffect(id)) }}
          doc={view.doc}
          selected={selected}
          width={devices[device][2]}
          disabled={busy}
          error={talking ? "" : error}
          seen={rect?.id === selected ? rect : undefined}
          onSelect={select}
          onChange={change}
          onMove={move}
          onText={startText}
          onEdit={edit}
          onBoard={toggleBoard}
          onPlay={() => tell("lv-play")}
          extra={extra}
          trigger={trigger}
          pick={pick}
          side={recording}
          onTrigger={pickTrigger}
          onPick={choose}
          onSide={(next) => (stop(), setSide(next))}
          onPlayTimeline={() => setWanted((n) => n + 1)}
          onMotion={setMotion}
          onScrolls={scrolls}
          library={library}
          onUpload={addPicture}
          ownFonts={fonts}
          onUploadFont={addFont}
        />
      )}
    </div>
  );
}
