"use client";

// Движение блока: как появляется (картинками), что делает всё время, при прокрутке и под мышью.
import { motionNames } from "@/lib/builder/motion";
import type { Motion } from "@/lib/builder/types";
import { Choice } from "./controls";
import styles from "./Editor.module.css";

type Props = {
  value: Motion | undefined;
  /** Это текст: его можно выпускать по словам. */
  text?: boolean;
  /** Лежит в секции с дорожкой: появление и очередь задаются там. */
  inTimeline?: boolean;
  /** У элемента есть действия: прокрутку и мышь задают ими. */
  tracked?: boolean;
  /** Что пускать по очереди; пусто — нечего. */
  together?: string;
  onPick: (change: Record<string, unknown>) => void;
  onPlay: () => void;
  /** Прилипание; нет — этому элементу прилипать некуда. */
  stick?: { title: string; on: boolean; note: string; toggle: (on: boolean) => void };
};

const arrows: Record<string, string> = { "": "—", fade: "◌", up: "↑", down: "↓", left: "→", right: "←", zoom: "⤢", blur: "≋", wipe: "▌" };

export function MotionMenu({ value = {}, text, inTimeline, tracked, together, onPick, onPlay, stick }: Props) {
  const pick = (title: string, key: "loop" | "scroll" | "hover", also?: "loop" | "scroll") => (
    <label className={styles.select}>
      <span>{title}</span>
      <select
        value={value[key] ?? ""}
        // постоянное движение и прокрутка двигают одним и тем же: остаётся что-то одно
        onChange={(event) => onPick({ [key]: event.target.value || null, ...(event.target.value && also ? { [also]: null } : {}) })}
      >
        <option value="">Ничего</option>
        {Object.entries(motionNames[key]).map(([option, name]) => (
          <option key={option} value={option}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  const moves = (!inTimeline && value.enter) || value.loop || value.scroll;
  return (
    <>
      {!inTimeline && (
      <section>
        <h3>Появление</h3>
        <div className={styles.tiles}>
          {[["", "Нет"], ...Object.entries(motionNames.enter)].map(([option, name]) => (
            <button key={option} type="button" aria-pressed={(value.enter ?? "") === option} onClick={() => onPick(option ? { enter: option } : { enter: null, by: null, stagger: null, duration: null })}>
              <i aria-hidden>{arrows[option]}</i>
              {name}
            </button>
          ))}
        </div>
        {text && value.enter && (
          <Choice<string> options={[["", "Целиком"], ["words", "По словам"], ["letters", "По буквам"]]} value={value.by ?? ""} onPick={(by) => onPick({ by: by || null })} />
        )}
        {together && value.enter && (
          <label className={styles.check}>
            <input type="checkbox" checked={!!value.stagger} onChange={(event) => onPick({ stagger: event.target.checked || null })} />
            {together} по очереди
          </label>
        )}
      </section>
      )}
      <section>
        {pick("Всё время", "loop", "scroll")}
        {!tracked && pick("При прокрутке", "scroll", "loop")}
        {!tracked && pick("Под мышью", "hover")}
      </section>
      {moves && (
        <details>
          <summary>{inTimeline ? (value.scroll ? "Скорость и сила" : "Скорость") : value.scroll ? "Скорость, сила и задержка" : "Скорость и задержка"}</summary>
          <Choice<string> options={[["slow", motionNames.speed.slow], ["", "Обычно"], ["fast", motionNames.speed.fast]]} value={value.speed ?? ""} onPick={(speed) => onPick({ speed: speed || null })} />
          {!inTimeline && (
            <>
              <p className={styles.hint}>Задержка, секунд</p>
              <Choice<number> options={[0, 0.2, 0.5, 1].map((n) => [n, String(n).replace(".", ",")])} value={value.delay ?? 0} onPick={(delay) => onPick({ delay: delay || null })} />
            </>
          )}
        </details>
      )}
      {stick && (
        <section>
          <h3>Прилипание</h3>
          <label className={styles.check}>
            <input type="checkbox" checked={stick.on} onChange={(event) => stick.toggle(event.target.checked)} />
            {stick.title}
          </label>
          <p className={styles.hint}>{stick.note}</p>
        </section>
      )}
      {!tracked && (
      <section>
        <button type="button" className={styles.wide} disabled={!value.enter && !value.loop && !value.scroll} onClick={onPlay}>
          ▶ Показать ещё раз
        </button>
        <p className={styles.hint}>Пока вы редактируете, страница стоит на месте. Всё вместе смотрите по кнопке «Проверить».</p>
      </section>
      )}
    </>
  );
}
