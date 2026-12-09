"use client";

// Анимация выбранного. Сначала спрашиваем «когда запускать», дальше — одно действие целиком:
// что меняется, значения в начале и в конце рядом, чем запускать и каким характером.
import { useState } from "react";
import type { Edit } from "@/lib/builder/blocks";
import { actionsOf, addAction, appearances, applyEffect, begin, edgeOf, edges, eases, inSection, kindOf, mark, maskOf, masks, recipeOf, rows, sameRecipe, setPose, sorted, states, title, triggerFor, triggerOf, usual, whenOf, whens, withActions, type Appearance, type Effect, type NewAction, type Prop, type Recipe, type When, type Width } from "@/lib/builder/timeline";
import { label, pathTo } from "@/lib/builder/tree";
import type { Action, Ease, Mask, Node, Pose, Trigger } from "@/lib/builder/types";
import { Choice, ColorField, NumberField } from "./controls";
import styles from "./Editor.module.css";
import { Icon, type IconName } from "./icons";
import type { Picked } from "./TimelineBar";

type Box = Extract<Node, { type: "box" }>;
export type Side = "from" | "to" | null;
type Edge = "from" | "to";

type Props = {
  section: Box;
  /** Выбранные элементы: первый — основной. */
  nodes: Node[];
  width: Width;
  trigger: Trigger;
  pick: Picked | null;
  side: Side;
  /** Что пускать по очереди; пусто — нечего. */
  together?: string;
  /** Цвета элемента на странице. */
  seen?: { color: string; background: string };
  onTrigger: (trigger: Trigger) => void;
  onPick: (pick: Picked | null, side?: Edge) => void;
  onSide: (side: Side) => void;
  onEdit: (edit: Edit) => void;
  /** Показать, что получилось, когда страница перерисуется. */
  onPlay: () => void;
  mine: Shelf;
};

/** Мои эффекты: что на полке и как её менять. */
export type Shelf = { list: Effect[]; save: (name: string, recipe: Recipe) => void; remove: (id: string) => void };

const lengths: [number, string][] = [
  [0.3, "Быстро"],
  [0.6, "Обычно"],
  [1.2, "Медленно"],
];

const whenIcons: Record<When, IconName> = { view: "rise", scroll: "scroll", click: "pointer", hover: "hover" };

/** Что умеет меняться: подпись, во сколько раз крупнее показывать, пределы и чем начать с каждого края. */
const kinds: [prop: Prop, name: string, scale: number, min: number, max: number, from: number | string, to: number | string][] = [
  ["scale", "Размер, %", 100, 0, 1000, 0.8, 1.2],
  ["x", "Вбок", 1, -300, 300, -10, 10],
  ["y", "Вниз", 1, -300, 300, 10, -10],
  ["rotate", "Поворот, °", 1, -1080, 1080, -15, 15],
  ["opacity", "Видимость, %", 100, 0, 100, 0, 0],
  ["blur", "Размытие", 1, 0, 60, 8, 8],
  ["crop", "Шторка, %", 1, 0, 100, 100, 100],
  ["color", "Цвет букв", 1, 0, 0, "#ffc000", "#ffc000"],
  ["background", "Цвет фона", 1, 0, 0, "#ffc000", "#ffc000"],
];

export function Actions({ section, nodes, width, trigger, pick, side, together, seen, onTrigger, onPick, onSide, onEdit, onPlay, mine }: Props) {
  const [oneByOne, setOneByOne] = useState(true);
  /** Название, пока его придумывают для нового своего эффекта. */
  const [naming, setNaming] = useState<string | null>(null);
  /** Какой свой эффект переспрашивают перед удалением. */
  const [doomed, setDoomed] = useState("");
  const node = nodes[0];
  const id = node.id!;
  const many = nodes.length > 1;
  const ids = nodes.map((n) => n.id!);
  const actions = sorted(actionsOf(node, width));
  const index = !many && pick?.id === id ? pick.index : -1;
  const action = actions[index] && triggerOf(actions[index]) === trigger ? actions[index] : undefined;
  const name = node === section ? "Вся секция" : label(node, false).split(" «")[0];

  const rebuild = (next: Box) => onEdit({ operation: { op: "replace", id: section.id!, node: next }, select: id });
  const save = (list: Action[], mask?: Mask) => rebuild(inSection(section, [id], (n) => withActions(n, width, list, mask)));
  const replace = (next: Action) => save(actions.map((a, i) => (i === index ? (JSON.parse(JSON.stringify(next)) as Action) : a)));
  const own = (props: Record<string, unknown>) => onEdit({ operation: { op: "set", id, props }, select: id });
  const find = (next: Box) => sorted(actionsOf(pathTo({ sections: [next] }, id).at(-1)!, width));
  /** Открыть действие: сначала нужный запуск, потом само действие. */
  const open = (next: Trigger, at: number, record?: Edge) => {
    if (next !== trigger) onTrigger(next);
    onPick({ id, index: at }, record);
  };

  const add = (kind: NewAction) => {
    const next = addAction(section, ids, kind, width, trigger, many && oneByOne);
    rebuild(next);
    const added = find(next);
    // новое — самое позднее своего запуска; появление заменяет прежнее на его месте
    const arrives = kind !== "change" && kind !== "vanish";
    const found = arrives ? added.findIndex((a) => triggerOf(a) === trigger && (a.from?.opacity === 0 || !!a.from?.crop)) : added.findLastIndex((a) => triggerOf(a) === trigger);
    if (!many) onPick({ id, index: found });
    if (kind !== "change") onPlay();
  };
  const start = (when: When) => {
    const next = begin(section, id, when, width);
    rebuild(next);
    const added = triggerFor(when);
    open(added, find(next).findLastIndex((a) => triggerOf(a) === added));
    onPlay();
  };

  const use = (effect: Effect) => {
    const next = applyEffect(section, ids, effect, width, many && oneByOne);
    rebuild(next);
    const added = triggerFor(effect.when);
    if (many) onTrigger(added);
    else open(added, find(next).findIndex((a) => triggerOf(a) === added));
    onPlay();
  };

  const shelf = mine.list.length > 0 && (
    <>
      <p className={styles.label}>Мои эффекты</p>
      <div className={styles.cards}>
        {mine.list.map((effect) => (
          <div key={effect.id} className={styles.mine}>
            <button type="button" data-kind={kindOf(effect)} title={`${effect.name}: ${whens[effect.when][0].toLowerCase()}`} onClick={() => use(effect)}>
              <i aria-hidden />
              <span>{effect.name}</span>
              <small>{whens[effect.when][0].toLowerCase()}</small>
            </button>
            <button
              type="button"
              className={styles.drop}
              aria-label={`${doomed === effect.id ? "Точно удалить" : "Удалить"} эффект «${effect.name}»`}
              title="Убрать из моих эффектов. На страницах он останется."
              onBlur={() => setDoomed("")}
              onClick={() => (doomed === effect.id ? mine.remove(effect.id) : setDoomed(effect.id))}
            >
              {doomed === effect.id ? "Удалить?" : "×"}
            </button>
          </div>
        ))}
      </div>
    </>
  );

  const cards = (
    <div className={styles.cards}>
      {(Object.keys(appearances) as Appearance[]).map((kind) => (
        <button key={kind} type="button" data-kind={kind} onClick={() => add(kind)}>
          <i aria-hidden />
          {appearances[kind][0]}
        </button>
      ))}
      <button type="button" data-kind="vanish" onClick={() => add("vanish")}>
        <i aria-hidden />
        Исчезнуть
      </button>
    </div>
  );

  if (many) {
    return (
      <section>
        <h3>Выбрано элементов: {nodes.length}</h3>
        <p className={styles.hint}>Эффект получат все. Запуск: {whens[whenOf(section, trigger)][0].toLowerCase()}.</p>
        {shelf}
        {shelf && <p className={styles.label}>Готовые</p>}
        {cards}
        <label className={styles.check}>
          <input type="checkbox" checked={oneByOne} onChange={(event) => setOneByOne(event.target.checked)} />
          По очереди
        </label>
      </section>
    );
  }

  // «появление» и «прокрутка» ведут всю секцию сразу: предупреждаем, что переключатся и соседи
  const run = section.timeline?.run;
  const busy = run && rows(section).some((n) => n.id !== id && actionsOf(n, width).some((a) => !a.on));
  const chooser = (
    <>
      <div className={styles.whens}>
        {(Object.keys(whens) as When[]).map((when) => (
          <button key={when} type="button" className={styles.trigger} onClick={() => start(when)}>
            <Icon name={whenIcons[when]} />
            <span>
              <b>{whens[when][0]}</b>
              <small>{whens[when][1]}</small>
            </span>
          </button>
        ))}
      </div>
      {busy && (
        <p className={styles.hint}>
          Сейчас вся секция идёт «{whens[run][0].toLowerCase()}». Если выбрать «{whens[run === "view" ? "scroll" : "view"][0].toLowerCase()}», переключится всё в ней{section.timeline?.pin ? ", а экран перестанет замирать" : ""}.
        </p>
      )}
      {shelf}
      <details>
        <summary>Или взять готовый эффект</summary>
        {cards}
      </details>
    </>
  );

  const inherit = width !== "style" && node[width]?.actions && (
    <button type="button" className={styles.wide} onClick={() => (onPick(null), own({ [width]: { actions: null, mask: null } }))}>
      Действия как на {width === "phone" && node.tablet?.actions ? "планшете" : "компьютере"}
    </button>
  );
  const at = (time: number, of: Trigger) => mark(time, section.timeline?.length ?? 1.5, of === "main" && run === "scroll");

  if (!actions.length) {
    return (
      <>
        <section>
          <div className={styles.start}>
            <b>Оживить: {name.toLowerCase()}</b>
            <span>Выберите, когда начинать</span>
          </div>
          {chooser}
        </section>
        {inherit}
      </>
    );
  }

  if (!action) {
    return (
      <>
        <section>
          <h3>Уже двигается</h3>
          <div className={styles.whens}>
            {actions.map((a, i) => (
              <button key={i} type="button" onClick={() => open(triggerOf(a), i)}>
                <b>{title(a)}</b>
                <small>
                  {whens[whenOf(section, triggerOf(a))][0].toLowerCase()}, с {at(a.at, triggerOf(a))} до {at(a.at + a.long, triggerOf(a))}
                  {a.repeat ? ", повторяется" : ""}
                </small>
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3>Добавить ещё</h3>
          {chooser}
        </section>
        {inherit}
      </>
    );
  }

  const shown = states(actions, index);
  const used = kinds.filter(([prop]) => action.from?.[prop] !== undefined || action.to?.[prop] !== undefined);
  const set = (edge: Edge, prop: Prop, value: number | string | null) => replace(setPose(action, edge, { [prop]: value }));
  const toggle = ([prop, , , , , from, to]: (typeof kinds)[number]) => {
    if (used.some(([one]) => one === prop)) return replace(setPose(setPose(action, "from", { [prop]: null }), "to", { [prop]: null }));
    const edge = edgeOf(action);
    set(edge, prop, edge === "from" ? from : to);
  };
  const record = (edge: Edge) => onSide(side === edge ? null : edge);
  const scrubbed = trigger === "main" && run === "scroll";
  const recipe = recipeOf(section, node, width, trigger);
  const saved = mine.list.find((effect) => sameRecipe(effect, recipe));
  const sources = trigger !== "main" ? rows(section).filter((n) => n.id !== id) : [];

  return (
    <>
      <section className={styles.chosen}>
        <h3>
          <span className={styles.moment}>
            <b>
              {name} · {title(action).toLowerCase()}
            </b>
            <small>
              {whens[whenOf(section, trigger)][0]}: с {at(action.at, trigger)} до {at(action.at + action.long, trigger)}
            </small>
          </span>
          <button type="button" className={styles.reset} title="Убрать это действие" aria-label="Убрать действие" onClick={() => (onPick(null), save(actions.filter((_, i) => i !== index)))}>
            <Icon name="trash" />
          </button>
        </h3>

        <p className={styles.label}>Что меняется</p>
        <div className={styles.props}>
          {kinds.map((kind) => {
            const on = used.includes(kind);
            return (
              <button key={kind[0]} type="button" aria-pressed={on} onClick={() => toggle(kind)}>
                {on ? "" : "+ "}
                {kind[1].split(",")[0]}
              </button>
            );
          })}
        </div>

        {used.length > 0 && (
          <>
            <div className={styles.values}>
              <span />
              {(["from", "to"] as const).map((edge) => (
                <button key={edge} type="button" aria-pressed={side === edge} title={`Менять прямо на странице, каким элемент ${edges[edge]}`} onClick={() => record(edge)}>
                  {edge === "from" ? "Начало" : "Конец"}
                </button>
              ))}
              {used.map(([prop, text, scale, min, max]) => (
                <div key={prop} className={styles.value}>
                  <span>{text}</span>
                  {(["from", "to"] as const).map((edge) => {
                    const now = shown[edge][prop] ?? usual[prop];
                    if (prop === "color" || prop === "background") {
                      const color = shown[edge][prop] as string | undefined;
                      return (
                        <button key={edge} type="button" className={styles.swatch} style={{ background: color }} aria-label={`${text}, ${edges[edge]}`} onClick={() => onSide(edge)}>
                          {color ? "" : "как есть"}
                        </button>
                      );
                    }
                    return (
                      <NumberField
                        key={`${index}:${edge}`}
                        bare
                        title={`${text}, ${edges[edge]}`}
                        min={min}
                        value={Math.round(Number(now) * scale)}
                        onCommit={(value) => set(edge, prop, value === null ? null : Math.min(value, max) / scale)}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
            {side &&
              used.map(
                ([prop, text]) =>
                  (prop === "color" || prop === "background") && (
                    <div key={prop}>
                      <p className={styles.hint}>
                        {text} {edges[side]}
                      </p>
                      <ColorField title={text} value={(shown[side][prop] as string | undefined) ?? seen?.[prop]} onPick={(color) => set(side, prop, color)} />
                    </div>
                  ),
              )}
          </>
        )}
        <p className={styles.hint}>
          {side ? "Двигайте элемент на странице, тяните за уголок, крутите за кружок." : "Нажмите «Начало» или «Конец», чтобы менять мышью прямо на странице."}
        </p>
        {used.some(([prop]) => prop === "crop") && (
          <label className={styles.select}>
            <span>Шторка открывается</span>
            <select value={maskOf(node, width)} onChange={(event) => save(actions, event.target.value as Mask)}>
              {Object.entries(masks).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        )}

        {trigger !== "main" && (
          <label className={styles.select}>
            <span>{trigger === "click" ? "Щёлкают по" : "Наводят на"}</span>
            <select value={action.source ?? ""} onChange={(event) => replace({ ...action, source: event.target.value || undefined })}>
              <option value="">этот элемент</option>
              {sources.map((n) => (
                <option key={n.id} value={n.id}>
                  {label(n, false)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={styles.select}>
          <span>Характер</span>
          <select value={action.ease ?? "out"} onChange={(event) => replace({ ...action, ease: event.target.value as Ease })}>
            {Object.entries(eases).map(([value, [text]]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        {/* у прокрутки скорости нет: её задаёт сам посетитель, а длину — полоска на дорожке */}
        {!scrubbed && (
          <>
            <p className={styles.label}>Скорость</p>
            <Choice<number> options={lengths} value={action.long} onPick={(long) => replace({ ...action, long })} />
            <label className={styles.check}>
              <input type="checkbox" checked={!!action.repeat} onChange={(event) => replace({ ...action, repeat: event.target.checked ? "yoyo" : undefined })} />
              Повторять
            </label>
            {action.repeat && (
              <>
                <Choice<string>
                  options={[["yoyo", "Туда-обратно"], ["restart", "Сначала"]]}
                  value={action.repeat}
                  onPick={(repeat) => replace({ ...action, repeat: repeat as Action["repeat"] })}
                />
                <p className={styles.hint}>
                  {trigger === "click" ? "Идёт, пока не щёлкнут ещё раз." : trigger === "hover" ? "Идёт, пока мышь на элементе." : "Идёт без остановки."} Здесь виден один проход, повтор — по «▶ Проверить».
                </p>
              </>
            )}
          </>
        )}
        {node.type === "text" && (
          <>
            <p className={styles.label}>Текст выходит</p>
            <Choice<string> options={[["", "Целиком"], ["words", "По словам"], ["letters", "По буквам"]]} value={node.motion?.by ?? ""} onPick={(by) => own({ motion: { by: by || null } })} />
          </>
        )}
        {together && (
          <label className={styles.check}>
            <input type="checkbox" checked={!!node.motion?.stagger} onChange={(event) => own({ motion: { stagger: event.target.checked || null } })} />
            {together} по очереди
          </label>
        )}
      </section>

      {recipe.actions.some((a) => a.from || a.to) &&
        (saved ? (
          <p className={styles.kept}>✓ В моих эффектах: «{saved.name}»</p>
        ) : naming === null ? (
          <button type="button" className={`${styles.wide} ${styles.keep}`} title="Сохранить всё движение элемента с этим запуском, чтобы давать его другим" onClick={() => setNaming(title(action))}>
            ☆ В мои эффекты
          </button>
        ) : (
          <form
            className={styles.naming}
            onSubmit={(event) => {
              event.preventDefault();
              mine.save(naming, recipe);
              setNaming(null);
            }}
          >
            <input type="text" aria-label="Название эффекта" maxLength={40} autoFocus value={naming} onChange={(event) => setNaming(event.target.value)} />
            <button type="submit">Сохранить</button>
          </form>
        ))}
      <button type="button" className={styles.wide} onClick={() => add("change")}>
        + Ещё действие
      </button>
      <button type="button" className={styles.wide} onClick={() => onPick(null)}>
        ‹ Все действия и другой запуск
      </button>
      {inherit}
    </>
  );
}
