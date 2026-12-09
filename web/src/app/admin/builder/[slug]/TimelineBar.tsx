"use client";

// Дорожка секции под страницей: у каждого элемента подписанные полоски «что и когда».
// Полоску тянут за середину или за край. Щелчок по краю открывает справа вид «в начале» или «в конце».
import { useState } from "react";
import type { Edit } from "@/lib/builder/blocks";
import { actionsOf, addAction, clearTimeline, edgeOf, edges, fit, inSection, mark, MAX_LENGTH, round, rows, sorted, title, triggerOf, unact, whenOf, whens, withActions, type When, type Width } from "@/lib/builder/timeline";
import { label, pathTo } from "@/lib/builder/tree";
import type { Action, Node, Timeline, Trigger } from "@/lib/builder/types";
import styles from "./Editor.module.css";
import { Icon } from "./icons";

type Box = Extract<Node, { type: "box" }>;
/** Выбранное действие: чьё и какое по счёту (по началу). */
export type Picked = { id: string; index: number };

type Props = {
  section: Box;
  selected: string[];
  width: Width;
  trigger: Trigger;
  pick: Picked | null;
  /** Какой край выбранной полоски настраивают. */
  side: "from" | "to" | null;
  length: number;
  time: number;
  playing: boolean;
  disabled: boolean;
  loop: boolean;
  speed: number;
  onLoop: () => void;
  onSpeed: () => void;
  onTrigger: (trigger: Trigger) => void;
  onTime: (time: number) => void;
  onPin: (on: boolean) => void;
  onPlay: () => void;
  onSelect: (id: string, add?: boolean) => void;
  onPick: (pick: Picked, side?: "from" | "to") => void;
  onEdit: (edit: Edit) => void;
};

/** Цвета строк: чтобы полоски разных элементов не сливались. */
const hues = ["#f7d6ef", "#fde3bb", "#d5e3ff", "#d3f0da", "#e7dcff", "#ffdcd9"];

type Drag = Picked & { kind: "move" | "from" | "to"; x: number; wide: number; at: number; long: number; now: { at: number; long: number } };

/** Раскладывает полоски по строчкам, чтобы наложенные друг на друга были видны обе. */
function lanes(list: { action: Action; index: number }[]) {
  const out: { action: Action; index: number }[][] = [];
  for (const item of list) {
    const free = out.find((lane) => lane.at(-1)!.action.at + lane.at(-1)!.action.long <= item.action.at + 0.001);
    if (free) free.push(item);
    else out.push([item]);
  }
  return out;
}

export function TimelineBar({ section, selected, width, trigger, pick, side, length, time, playing, disabled, loop, speed, onLoop, onSpeed, onTrigger, onTime, onPin, onPlay, onSelect, onPick, onEdit }: Props) {
  const [drag, setDrag] = useState<Drag>();
  const timeline = section.timeline;
  const id = section.id!;
  const seconds = trigger !== "main" || timeline?.run !== "scroll";
  const share = (at: number) => `${(Math.min(at, length) / length) * 100}%`;
  const when = (at: number) => mark(at, length, !seconds);
  // у прокрутки деления по четвертям пути, у времени — по секунде
  const tick = seconds ? 1 : length / 4;
  const rebuild = (node: Box, select: string) => onEdit({ operation: { op: "replace", id, node }, select });
  const setTimeline = (next: Timeline) => rebuild({ ...section, timeline: next }, selected[0]);
  const runs = (run: Timeline["run"]) => {
    onTrigger("main");
    if (!timeline) return setTimeline({ run, length: fit(section, 1.5) });
    if (timeline.run !== run) setTimeline({ run, length: timeline.length });
  };
  const step = timeline?.pin ? 1 : 0.5;
  const shortest = fit(section, 1, timeline?.pin);

  const list = rows(section);
  const chosen = pathTo({ sections: [section] }, selected[0]).at(-1);
  if (chosen && chosen !== section && !list.includes(chosen)) list.push(chosen);
  const own = (node: Node) => sorted(actionsOf(node, width)).map((action, index) => ({ action, index })).filter(({ action }) => triggerOf(action) === trigger);
  const ordered = list.toSorted((a, b) => (own(a)[0]?.action.at ?? 99) - (own(b)[0]?.action.at ?? 99));

  const save = (node: Node, actions: Action[]) => rebuild(inSection(section, [node.id!], (n) => withActions(n, width, actions)), node.id!);
  /** Сохраняет полоску и держит её выбранной: после сдвига она может встать на другое место по счёту. */
  const change = (node: Node, index: number, next: Partial<Action>, edge: "from" | "to") => {
    const actions = sorted(actionsOf(node, width));
    const moved = { ...actions[index], ...next };
    const list = actions.map((a, i) => (i === index ? moved : a));
    save(node, list);
    onPick({ id: node.id!, index: sorted(list).indexOf(moved) }, edge);
  };
  const add = (node: Node) => {
    const arrives = trigger === "main" && !own(node).length;
    const next = addAction(section, [node.id!], arrives ? "up" : "change", width, trigger);
    rebuild(next, node.id!);
    // новое действие — последнее по началу; сразу открываем край, где что-то задано
    const added = pathTo({ sections: [next] }, node.id!).at(-1)!;
    const actions = sorted(actionsOf(added, width));
    const index = actions.findLastIndex((a) => triggerOf(a) === trigger);
    onPick({ id: node.id!, index }, edgeOf(actions[index]));
  };

  return (
    <fieldset className={styles.timeline} disabled={disabled} aria-label="Дорожка секции">
      <div className={styles.timelineHead}>
        <label className={styles.when}>
          <span>Когда:</span>
          <select
            value={whenOf(section, trigger)}
            onChange={(event) => {
              const next = event.target.value as When;
              if (next === "view" || next === "scroll") runs(next);
              else onTrigger(next);
            }}
          >
            {(Object.keys(whens) as When[]).map((key) => (
              <option key={key} value={key}>
                {whens[key][0]}
              </option>
            ))}
          </select>
        </label>
        {trigger === "main" && timeline?.run === "scroll" && (
          <label className={styles.check} title={width === "style" ? "Секция встаёт во весь экран, пока идёт дорожка" : "Включается на ширине «Компьютер»"}>
            <input type="checkbox" checked={!!timeline.pin} disabled={width !== "style"} onChange={(event) => onPin(event.target.checked)} />
            Экран замирает
          </label>
        )}
        {trigger === "main" && timeline && (
          <div className={styles.lengthStep} role="group" aria-label="Длина дорожки">
            <button type="button" aria-label="Короче" title="Короче" disabled={timeline.length - step < shortest} onClick={() => setTimeline({ ...timeline, length: timeline.length - step })}>
              −
            </button>
            <span title={timeline.pin ? "Сколько экранов листать" : "Длина дорожки"}>{seconds ? when(timeline.length) : timeline.pin ? `${timeline.length} экр.` : timeline.length}</span>
            <button type="button" aria-label="Длиннее" title="Длиннее" disabled={timeline.length + step > MAX_LENGTH} onClick={() => setTimeline({ ...timeline, length: timeline.length + step })}>
              +
            </button>
          </div>
        )}
        <div className={styles.player} role="group" aria-label="Проигрывание">
          <button type="button" title="В начало" aria-label="В начало" onClick={() => onTime(0)}>
            ⏮
          </button>
          <button type="button" className={styles.run} title={playing ? "Остановить" : "Проиграть"} aria-label={playing ? "Остановить" : "Проиграть"} onClick={onPlay}>
            {playing ? "■" : "▶"}
          </button>
          <button type="button" title="В конец" aria-label="В конец" onClick={() => onTime(length)}>
            ⏭
          </button>
          <button type="button" title="Проигрывать по кругу" aria-label="По кругу" aria-pressed={loop} onClick={onLoop}>
            ↻
          </button>
          <button type="button" title="Скорость проигрывания в редакторе" onClick={onSpeed}>
            {speed === 1 ? "1×" : "0,5×"}
          </button>
        </div>
        <span className={styles.timelineTime}>{when(time)}</span>
        <button type="button" title="Убрать всю анимацию секции. Можно отменить." aria-label="Убрать анимацию секции" onClick={() => rebuild(clearTimeline(section), id)}>
          <Icon name="trash" />
        </button>
      </div>
      <div className={styles.timelineRows} style={{ "--head": share(time), "--step": share(tick) } as React.CSSProperties}>
        <div className={`${styles.timelineRow} ${styles.scrubber}`}>
          <span />
          <div>
            <div className={styles.ruler} aria-hidden>
              {Array.from({ length: Math.ceil(length / tick) }, (_, i) => (
                <i key={i} style={{ width: share(Math.min(tick, length - i * tick)) }}>
                  {when(i * tick)}
                </i>
              ))}
            </div>
            <input type="range" aria-label="Момент дорожки" min={0} max={length} step={0.05} value={time} onChange={(event) => onTime(round(Number(event.target.value)))} />
          </div>
          <span />
        </div>
        {ordered.map((node, line) => {
          const name = node === section ? "Вся секция" : label(node, false);
          const found = own(node);
          return (
            <div key={node.id} className={styles.timelineRow} data-chosen={selected.includes(node.id!) || undefined}>
              <button type="button" className={styles.timelineName} title={`${name}. С Shift — выбрать несколько.`} onClick={(event) => onSelect(node.id!, event.shiftKey)}>
                {name}
              </button>
              <div className={styles.lanes}>
                {found.length ? (
                  lanes(found).map((lane, row) => (
                    <div key={row} className={styles.lane}>
                      {lane.map(({ action, index }) => {
                        const live = drag && drag.id === node.id && drag.index === index ? drag.now : action;
                        const current = pick?.id === node.id && pick?.index === index;
                        const what = `${action.repeat ? "↻ " : ""}${title(action)}`;
                        const edge = (current && side) || edgeOf(action);
                        return (
                          <button
                            key={index}
                            type="button"
                            className={styles.clip}
                            aria-pressed={current}
                            style={{ left: share(live.at), width: share(live.long), "--clip": hues[line % hues.length] } as React.CSSProperties}
                            aria-label={`${name}: ${what}`}
                            title={`${what}: с ${when(live.at)} до ${when(live.at + live.long)}. Стрелки двигают, с Shift — длину.`}
                            onPointerDown={(event) => {
                              event.currentTarget.setPointerCapture(event.pointerId);
                              const start = { at: action.at, long: action.long };
                              const grabbed = (event.target as Element).closest<HTMLElement>("[data-end]")?.dataset.end as "from" | "to" | undefined;
                              setDrag({ id: node.id!, index, kind: grabbed ?? "move", x: event.clientX, wide: event.currentTarget.parentElement!.clientWidth, ...start, now: start });
                            }}
                            onPointerMove={(event) => {
                              if (!drag) return;
                              const shift = ((event.clientX - drag.x) / drag.wide) * length;
                              const end = drag.at + drag.long;
                              const from = Math.min(Math.max(drag.at + shift, 0), end - 0.1);
                              const now =
                                drag.kind === "to"
                                  ? { at: drag.at, long: round(Math.min(Math.max(drag.long + shift, 0.1), MAX_LENGTH - drag.at)) }
                                  : drag.kind === "from"
                                    ? { at: round(from), long: round(end - round(from)) }
                                    : { at: round(Math.min(Math.max(drag.at + shift, 0), Math.max(0, length - drag.long))), long: drag.long };
                              setDrag({ ...drag, now });
                            }}
                            onPointerUp={() => {
                              setDrag(undefined);
                              if (!drag) return;
                              const opened = drag.kind === "move" ? edge : drag.kind;
                              if (drag.now.at !== drag.at || drag.now.long !== drag.long) change(node, index, drag.now, opened);
                              else onPick({ id: node.id!, index }, opened);
                            }}
                            onPointerCancel={() => setDrag(undefined)}
                            onKeyDown={(event) => {
                              const shift = event.key === "ArrowLeft" ? -0.1 : event.key === "ArrowRight" ? 0.1 : 0;
                              if (event.key === "Enter") return onPick({ id: node.id!, index }, edge);
                              if (!shift) return;
                              event.preventDefault();
                              if (event.shiftKey) change(node, index, { long: round(Math.max(action.long + shift, 0.1)) }, edge);
                              else change(node, index, { at: round(Math.max(action.at + shift, 0)) }, edge);
                            }}
                          >
                            <span data-end="from" data-on={(current && side === "from") || undefined} title={`Каким элемент ${edges.from}`}>
                              <b>начало</b>
                            </span>
                            <em>{what}</em>
                            <span data-end="to" data-on={(current && side === "to") || undefined} title={`Каким элемент ${edges.to}`}>
                              <b>конец</b>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))
                ) : (
                  <button type="button" className={styles.join} onClick={() => add(node)}>
                    + действие
                  </button>
                )}
              </div>
              {found.length ? (
                <span className={styles.rowTools}>
                  <button type="button" aria-label={`Ещё действие: ${name}`} title="Ещё одно действие" onClick={() => add(node)}>
                    +
                  </button>
                  <button type="button" aria-label={`Убрать анимацию: ${name}`} title="Убрать анимацию элемента" onClick={() => rebuild(inSection(section, [node.id!], unact), node.id!)}>
                    ✕
                  </button>
                </span>
              ) : (
                <span />
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
