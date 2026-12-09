"use client";

// Правая панель: все настройки выбранного, разложенные по трём вкладкам и всегда на одном месте.
// «Дизайн» — буквы, цвета, картинка, а ниже порядок, колонки, отступы и ширина; «Эффекты» — движение.
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState, type ReactNode } from "react";
import { sectionAt, sectionKinds, type Edit, type Kind } from "@/lib/builder/blocks";
import { boardOf, isBoard } from "@/lib/builder/board";
import { parse } from "@/lib/builder/rich";
import { readable } from "@/lib/builder/placeholders";
import { animated, applyPreset, moves, presets, stacked, type Scrolls } from "@/lib/builder/timeline";
import type { Trigger } from "@/lib/builder/types";
import { kind, label, pathTo } from "@/lib/builder/tree";
import type { Node, PageDoc, Style } from "@/lib/builder/types";
import { children } from "@/lib/builder/validate";
import type { OwnFont } from "@/lib/builder/media";
import { AddMenu } from "./AddMenu";
import { BoardColumns, GridColumns } from "./Columns";
import { Choice, ColorField, Corners, NumberField, Pictures, TextField, type Picture } from "./controls";
import styles from "./Editor.module.css";
import { Icon, type IconName } from "./icons";
import { CornerField, Density, FontField, GlassField, recolor, ShadowField, solid, TileField } from "./Look";
import { Actions, type Shelf, type Side } from "./Actions";
import { MotionMenu } from "./MotionMenu";
import type { Picked } from "./TimelineBar";
import { effective, type Changes, type Width } from "./styleOf";

type Props = {
  doc: PageDoc;
  selected: string;
  width: Width;
  disabled: boolean;
  error: string;
  /** Как выбранное выглядит на странице: когда своё не задано, считаем от этого. */
  seen?: { fontSize: number; color: string; background: string; room?: number };
  onSelect: (id: string) => void;
  onChange: (id: string, props: Changes, at?: Width) => void;
  onMove: (id: string, parent: string, before?: string) => void;
  onText: (id: string) => void;
  /** Добавить, скопировать, удалить, поменять свойство самого узла. */
  onEdit: (edit: Edit) => void;
  /** Включить или убрать свободную сетку. */
  onBoard: (id: string) => void;
  /** Проиграть движение выбранного. */
  onPlay: () => void;
  /** Выбранные вместе с основным (Shift). */
  extra: string[];
  trigger: Trigger;
  pick: Picked | null;
  side: Side;
  onTrigger: (trigger: Trigger) => void;
  onPick: (pick: Picked | null, side?: "from" | "to") => void;
  onSide: (side: Side) => void;
  /** Открыта ли вкладка «Эффекты»: с ней вместе показывается дорожка. */
  onMotion: (open: boolean) => void;
  onScrolls: (mode: Scrolls) => void;
  onPlayTimeline: () => void;
  mine: Shelf;
  library: Picture[];
  onUpload: (file: File) => Promise<string>;
  ownFonts: OwnFont[];
  onUploadFont: (file: File) => Promise<OwnFont>;
};

type Tab = "design" | "motion";
const tabs: [Tab, string][] = [
  ["design", "Дизайн"],
  ["motion", "Эффекты"],
];

/** Вариант выбора значком. */
const icon = <T,>(value: T, title: string, name: IconName): [T, string, ReactNode] => [value, title, <Icon key="i" name={name} />];

const sides = (padding: Style["padding"]) => {
  const [top = 0, right = top, bottom = top, left = right] = ([] as number[]).concat(padding ?? 0);
  return [top, right, bottom, left];
};

export function Inspector(props: Props) {
  const { doc, selected, width, disabled, error } = props;
  const [tab, setTab] = useState<Tab>("design");
  const path = pathTo(doc, selected);
  const node = path.at(-1);
  const { pick, extra } = props;
  // выбрали действие на дорожке — его настройки на вкладке «Эффекты»
  useEffect(() => {
    if (pick) setTab("motion");
  }, [pick?.id, pick?.index]);
  useEffect(() => props.onMotion(tab === "motion"), [tab]);
  const root = path[0];
  const many = extra.flatMap((id) => pathTo(doc, id).at(-1) ?? []);
  return (
    <aside className={styles.inspector} aria-label="Настройки">
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {!node ? (
        <Nothing />
      ) : many.length && root.type === "box" ? (
        <fieldset className={styles.panel} disabled={disabled}>
          <Actions {...props} section={root} nodes={[node, ...many]} width={width} onPlay={props.onPlayTimeline} onEdit={props.onEdit} />
          <button type="button" className={styles.wide} onClick={() => props.onSelect(selected)}>
            Снять выделение
          </button>
        </fieldset>
      ) : (
        <>
          <nav className={styles.crumbs} aria-label="Где лежит">
            {path.map((step, i) => (
              <button key={step.id} type="button" aria-current={step === node || undefined} onClick={() => props.onSelect(step.id!)}>
                {kind(step, i === 0)}
              </button>
            ))}
          </nav>
          <div className={styles.tabbar} role="tablist">
            {tabs.map(([key, title]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
                {title}
              </button>
            ))}
          </div>
          {width !== "style" &&
            (tab === "motion" ? (
              <p className={styles.hint}>
                Действия, изменённые здесь, будут своими для {width === "phone" ? "телефона" : "планшета и телефона"}.
              </p>
            ) : (
              <p className={styles.only}>
                Изменения здесь — <b>только для {width === "phone" ? "телефона" : "планшета и телефона"}</b>
              </p>
            ))}
          {path.some((_, i) => path[i - 1]?.type === "repeat") && <p className={styles.hint}>Это шаблон списка: меняются все карточки сразу.</p>}
          <fieldset className={styles.panel} disabled={disabled} key={`${selected}:${width}`}>
            {tab === "motion" ? (
              <Settings {...props} path={path} tab="motion" />
            ) : (
              <>
                <Settings {...props} path={path} tab="look" />
                <hr className={styles.split} />
                <Settings {...props} path={path} tab="place" />
              </>
            )}
          </fieldset>
        </>
      )}
    </aside>
  );
}

/** Ничего не выбрано: что делать. Список секций — в слоях слева. */
function Nothing() {
  return (
    <div className={styles.panel}>
      <p className={styles.hint}>Щёлкните по элементу на странице или в слоях — его настройки появятся здесь. Перетащите, чтобы переставить. Двойной щелчок по тексту — править его.</p>
    </div>
  );
}

function Settings({ doc, path, tab, width, seen, library, onUpload, ownFonts, onUploadFont, onSelect, onChange, onMove, onText, onEdit, onBoard, onPlay, trigger, pick, side, onTrigger, onPick, onSide, onPlayTimeline, onScrolls, mine }: Props & { path: Node[]; tab: "look" | "place" | "motion" }) {
  const [choosing, setChoosing] = useState<"" | "src" | "background">("");
  const node = path.at(-1)!;
  const id = node.id!;
  const parent = path.at(-2);
  const own: Style = node[width] ?? {};
  const now = effective(node, width);
  const set = (props: Changes) => onChange(id, props);
  const setNode = (props: Record<string, unknown>) => onEdit({ operation: { op: "set", id, props }, select: id });

  const container = node.type === "box" || node.type === "repeat";
  const words = node.type === "text" || node.type === "link";
  const textual = node.type !== "image" && node.type !== "drawing" && node.type !== "interactive";
  const inside = node.type === "box" ? children(node) : node.type === "repeat" ? [node.item] : [];
  const board: boolean = isBoard(node);
  const onCanvas = boardOf(path);
  const list = parent?.type === "repeat" ? parent : undefined;
  const free = now.x !== undefined;
  const root = path[0];

  /** Своё значение узкой ширины можно вернуть к более широкому. */
  const group = (title: string, names: (keyof Style)[], body: ReactNode) => {
    const changed = names.some((name) => own[name] !== undefined);
    const wider = width === "phone" && names.some((name) => node.tablet?.[name] !== undefined) ? "как на планшете" : "как на компьютере";
    return (
      <section data-own={(width !== "style" && changed) || undefined}>
        <h3>
          {title}
          {changed && (
            <button
              type="button"
              className={styles.reset}
              title={width === "style" ? "Сбросить" : undefined}
              aria-label={width === "style" ? "Сбросить" : undefined}
              onClick={() => set(Object.fromEntries(names.map((name) => [name, null])))}
            >
              {width === "style" ? <Icon name="reset" /> : wider}
            </button>
          )}
        </h3>
        {body}
      </section>
    );
  };

  if (tab === "look") {
    const fontSize = now.fontSize ?? Math.round(seen?.fontSize ?? 16);
    const bigger = (step: number) => set({ fontSize: Math.max(8, Math.min(fontSize + step * (fontSize >= 32 ? 4 : fontSize >= 20 ? 2 : 1), 200)) });
    const marked = node.type === "text" ? parse(readable(node.text)).flatMap((run) => (run.color === "accent" ? [run.text] : [])) : [];

    const letters = (
      <>
        {group(
          "Буквы",
          ["font", "fontSize", "fontWeight", "textAlign"],
          <>
            <FontField
              value={now.font}
              inherited={path.slice(0, -1).reduce<string | undefined>((font, step) => effective(step, width).font ?? font, undefined)}
              weight={now.fontWeight}
              own={ownFonts}
              onUpload={onUploadFont}
              onPick={set}
            />
            <div className={styles.stepper}>
              <button type="button" aria-label="Мельче" title="Мельче" onClick={() => bigger(-1)}>
                −
              </button>
              <NumberField bare title="Размер букв" placeholder={String(fontSize)} min={8} value={now.fontSize ?? (words ? fontSize : undefined)} onCommit={(size) => set({ fontSize: size })} />
              <button type="button" aria-label="Крупнее" title="Крупнее" onClick={() => bigger(1)}>
                +
              </button>
            </div>
            <Choice<string>
              options={[icon("left", "Текст слева", "textLeft"), icon("center", "Текст по центру", "textCenter"), icon("right", "Текст справа", "textRight")]}
              value={now.textAlign ?? ""}
              onPick={(value) => set({ textAlign: value as Style["textAlign"] })}
            />
          </>,
        )}
        {group("Цвет текста", ["color"], <ColorField title="Цвет текста" value={now.color} onPick={(color) => set({ color })} />)}
        {(container || marked.length > 0) &&
          group(
            "Выделенные слова",
            ["accent"],
            <ColorField title="Цвет выделенных слов" value={now.accent} onPick={(accent) => set({ accent })} />,
          )}
      </>
    );

    const background =
      textual &&
      group(
        words ? "Подложка" : "Фон",
        ["background", "backgroundImage", "tile", "glass"],
        <>
          <ColorField title="Цвет фона" value={solid(now.background)} onPick={(color) => set({ background: recolor(color, now.background) })} />
          <Density value={now.background} onPick={(color) => set({ background: color })} />
          {now.gradient && (
            <p className={styles.warning}>
              Поверх фона лежит переход цветов.{" "}
              <button type="button" disabled={!own.gradient} title={own.gradient ? undefined : "Задан на более широкой версии"} onClick={() => set({ gradient: null })}>
                Убрать переход
              </button>
            </p>
          )}
          {container && (
            <>
              <div className={styles.choice}>
                <button type="button" aria-expanded={choosing === "background"} onClick={() => setChoosing(choosing === "background" ? "" : "background")}>
                  Фон картинкой
                </button>
                {own.backgroundImage && (
                  <button type="button" onClick={() => set({ backgroundImage: null })}>
                    Убрать картинку
                  </button>
                )}
              </div>
              {choosing === "background" && (
                <Pictures library={library} current={now.backgroundImage} onUpload={onUpload} onPick={(backgroundImage) => (set({ backgroundImage }), setChoosing(""))} />
              )}
              {now.backgroundImage && <TileField value={now.tile} onPick={(tile) => set({ tile: tile ?? (width === "style" ? null : 0) })} />}
            </>
          )}
          {node.type !== "repeat" && (
            <GlassField
              value={now.glass}
              background={now.background}
              // «выключить» на узкой ширине значит перебить то, что задано шире
              onPick={({ glass, ...rest }) => set({ ...rest, glass: glass ?? (width === "style" ? null : 0) })}
            />
          )}
        </>,
      );

    return (
      <>
        {words && (
          <section>
            <button
              type="button"
              className={styles.wide}
              title={node.type === "text" ? "Чтобы покрасить часть слов, выделите их мышью во время правки" : undefined}
              onClick={() => onText(id)}
            >
              <Icon name="pencil" />
              Изменить текст
            </button>
          </section>
        )}
        {node.type === "image" && (
          <section>
            <h3>Картинка</h3>
            {!node.src.startsWith("{") && <img className={styles.current} src={node.src} alt="" />}
            <button type="button" className={styles.wide} aria-expanded={choosing === "src"} onClick={() => setChoosing(choosing === "src" ? "" : "src")}>
              Заменить картинку
            </button>
            {choosing === "src" && <Pictures library={library} current={node.src} onUpload={onUpload} onPick={(src) => (setNode({ src }), setChoosing(""))} />}
            <TextField title="Что на картинке (для поиска и незрячих)" value={node.alt ?? ""} onCommit={(alt) => setNode({ alt })} />
          </section>
        )}
        {node.type === "link" && (
          <section>
            <h3>Куда ведёт</h3>
            <Choice<string> options={[["#fillform", "К записи на курс"]]} value={node.href} onPick={(href) => setNode({ href })} />
            <TextField title="Или адрес страницы: https://… или /…" value={node.href} onCommit={(href) => /^(\/(?!\/)|#|https:\/\/)/.test(href) && setNode({ href })} />
          </section>
        )}
        {node.type === "widget" && node.name === "program" && (
          <label className={styles.check}>
            <input type="checkbox" checked={node.dark ?? false} onChange={(event) => setNode({ dark: event.target.checked })} />
            Вариант для тёмного фона
          </label>
        )}
        {node.type === "drawing" && <p className={styles.hint}>Это рисунок от AI. Чтобы его поменять, нажмите «✦ AI» над ним и опишите, что нарисовать.</p>}
        {textual && (words ? letters : background)}
        {textual && (words ? background : letters)}
        {node.type !== "repeat" &&
          (node.type !== "text" || now.background || now.border || now.gradient) &&
          group(
            "Углы",
            ["radius", "cut"],
            <CornerField
              cut={now.cut}
              // на узкой ширине «выключить» значит перебить заданное шире нулём
              onKind={(cut) => set({ cut: cut ? 12 : width === "style" ? null : 0 })}
              onSize={(cut) => set({ cut })}
            >
              <Corners value={now.radius} onPick={(radius) => set({ radius })} />
            </CornerField>,
          )}
        {node.type !== "repeat" &&
          group(
            "Тень",
            ["shadow"],
            <ShadowField
              value={now.shadow}
              box={node.type !== "image" && node.type !== "drawing" && (node.type !== "text" || !!now.background)}
              onPick={(shadow) => set({ shadow: shadow ?? (width === "style" ? null : false) })}
            />,
          )}
      </>
    );
  }

  if (tab === "motion") {
    const together = node.type === "repeat" || list ? "Карточки" : node.type === "box" && inside.length > 1 ? "Вложенные" : undefined;
    const stick =
      onCanvas || free
        ? undefined
        : {
            title: list ? "Складывать карточки стопкой" : "Прилипает к верху экрана",
            on: !!now.sticky,
            note: list
              ? "Следующая карточка наезжает на прошлую. Карточкам нужен фон."
              : parent
                ? "Стоит на месте, пока листается то, что рядом."
                : "Следующая секция наезжает на эту: ей нужен фон.",
            toggle: (on: boolean) => {
              // на узкой ширине «выключить» значит перебить то, что задано шире
              const value = on ? true : width === "style" ? null : false;
              if (list) onEdit({ operation: { op: "replace", id: list.id!, node: stacked(list, width, value) }, select: id });
              else set({ sticky: value });
            },
          };
    const owner = root.type === "box" ? root : undefined;
    const simple = (
      <MotionMenu
        stick={list && !owner?.timeline?.pin ? stick : undefined}
        value={node.motion}
        together={together}
        text={node.type === "text"}
        tracked={animated(node)}
        inTimeline={!!owner && !node.motion?.enter}
        onPick={(motion) => setNode({ motion })}
        onPlay={onPlay}
      />
    );
    // «когда листают» — самое частое, поэтому наверху и словами
    const scrolls: Scrolls = owner?.timeline?.pin ? "pin" : now.sticky ? "stick" : "flow";
    const canStick = !onCanvas && !free;
    // соседи не выше самого элемента — прилипать негде
    const tight = !!parent && seen?.room !== undefined && seen.room < 100;
    const canPin = !!owner?.children?.length && width === "style";
    const choice = (mode: Scrolls, title: string, note: string, off = false) => (
      <button type="button" aria-pressed={scrolls === mode} disabled={off && scrolls !== mode} onClick={() => scrolls !== mode && onScrolls(mode)}>
        <b>{title}</b>
        <small>{note}</small>
      </button>
    );
    return (
      <>
        {!parent && node.type === "box" && inside.length > 0 && !pick && (
          <section>
            <h3>{node.timeline ? "Вся секция заново" : "Вся секция сразу"}</h3>
            {node.timeline?.pin ? (
              <p className={styles.hint}>Экран замирает: выберите элемент внутри и добавьте ему действия. Порядок — на дорожке внизу.</p>
            ) : (
              <>
                <div className={styles.presets}>
                  {presets.map(([preset, title, hint]) => (
                    <button key={preset} type="button" title={hint} onClick={() => (onEdit({ operation: { op: "replace", id, node: applyPreset(node, preset) }, select: id }), onTrigger("main"), onPlayTimeline())}>
                      <b>{title}</b>
                      <small>{hint}</small>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        )}
        {owner ? (
          <>
            <Actions
              onTrigger={onTrigger}
              section={owner}
              nodes={[node]}
              width={width}
              trigger={trigger}
              pick={pick}
              side={side}
              together={together}
              seen={seen}
              onPick={onPick}
              onSide={onSide}
              onEdit={onEdit}
              onPlay={onPlayTimeline}
              mine={mine}
            />
        {owner && !list && !pick && (
          <section>
            <h3>Закрепить при прокрутке</h3>
            <div className={styles.presets}>
              {choice("flow", "Не закреплять", "уезжает вместе со страницей")}
              {canStick &&
                choice(
                  "stick",
                  parent ? "Только этот элемент" : "Прилипает к верху",
                  !parent ? "следующая секция наезжает на эту" : tight ? "здесь не получится: рядом нечему листаться" : "то, что рядом, листается мимо",
                  tight,
                )}
              {choice("pin", "Весь экран", width === "style" ? "секция стоит, пока листают, а двигается то, чему задана анимация" : "включается на ширине «Компьютер»", !canPin)}
            </div>
            {scrolls !== "flow" && <p className={styles.hint}>В редакторе страница не прилипает: посмотрите по «▶ Проверить».</p>}
            {scrolls === "pin" && (
              <>
                <p className={styles.hint}>Стоит {owner.timeline!.length} экр. прокрутки. Дольше или короче — «−» и «+» на дорожке внизу.</p>
                {!moves(owner) && <p className={styles.warning}>Пока на этом экране ничего не меняется: посетителю покажется, что прокрутка зависла.</p>}
              </>
            )}
          </section>
        )}
            <details>
              <summary>Постоянное движение и прилипание</summary>
              {simple}
            </details>
          </>
        ) : (
          simple
        )}
      </>
    );
  }

  // ---- «Место»
  const siblings = !parent ? doc.sections : parent.type === "box" ? children(parent) : [];
  const place = siblings.indexOf(node);
  const layout = now.layout ?? "column";
  const padding = sides(now.padding);
  // Отступы и выравнивание работают только у разложенного блока.
  const arrange = (props: Changes) => set(container && !now.layout ? { layout: "column", ...props } : props);
  const pickLayout = (next: NonNullable<Style["layout"]>) => {
    const columns = width === "phone" ? 1 : width === "tablet" ? 2 : node.type === "repeat" ? 3 : Math.min(Math.max(inside.length, 2), 3);
    set(next === "grid" && now.columns === undefined ? { layout: next, columns } : { layout: next });
  };
  const phoneColumns = (() => {
    const phone = effective(node, "phone");
    if (width === "phone" || phone.layout !== "grid") return 1;
    return Array.isArray(phone.columns) ? phone.columns.length : (phone.columns ?? 1);
  })();
  const alignment = (axis: "horizontal" | "vertical") => {
    // align — поперёк направления блока, justify — вдоль; в сетке justify горизонтален
    const name = (layout === "row" || layout === "grid" ? axis === "horizontal" : axis === "vertical") ? "justify" : "align";
    const across = axis === "horizontal";
    const options = across
      ? [icon("start", "Слева", "left"), icon("center", "По центру по горизонтали", "center"), icon("end", "Справа", "right")]
      : [icon("start", "Сверху", "top"), icon("center", "По центру по вертикали", "middle"), icon("end", "Снизу", "bottom")];
    if (name === "align" || layout === "grid") options.push(icon("stretch", across ? "Растянуть по ширине" : "Растянуть по высоте", across ? "stretch" : "vstretch"));
    else options.push(icon("between", across ? "Вразбежку по ширине" : "Вразбежку по высоте", across ? "between" : "vbetween"));
    return <Choice<string> options={options} value={now[name] ?? ""} onPick={(value) => arrange({ [name]: value })} />;
  };

  // Ширина секции — это ширина её содержимого, фон всегда во весь экран. Если всё лежит в одном
  // блоке-обёртке, меняем его; иначе саму секцию. У лежащего в сетке и в списке ширина от ячеек.
  const section = !parent && node.type === "box";
  const only = section && inside.length === 1 ? inside[0] : undefined;
  const wrapper = only?.type === "box" ? only : undefined;
  const sized = section || (node.type === "box" && !onCanvas && !list);
  const wide = wrapper ? effective(wrapper, width).maxWidth : section ? now.contentWidth : now.maxWidth;
  const setWide = (value: number | null) => {
    const next = value || null;
    if (wrapper) onChange(wrapper.id!, { maxWidth: next, width: null });
    else set(section ? { contentWidth: next } : { maxWidth: next, width: null });
  };

  return (
    <>
      {siblings.length > 1 && !onCanvas && (
        <section>
          <h3>Порядок</h3>
          <div className={`${styles.choice} ${styles.icons}`}>
            <button type="button" aria-label="Раньше" disabled={place === 0} title="Раньше (порядок общий для всех ширин)" onClick={() => onMove(id, parent?.id ?? "page", siblings[place - 1].id)}>
              <Icon name="up" />
            </button>
            <button type="button" aria-label="Позже" disabled={place === siblings.length - 1} title="Позже (порядок общий для всех ширин)" onClick={() => onMove(id, parent?.id ?? "page", siblings[place + 2]?.id)}>
              <Icon name="down" />
            </button>
          </div>
        </section>
      )}

      {onCanvas && (
        <>
          {group(
            "В ячейках",
            ["justifySelf", "alignSelf"],
            <>
              <Choice<string>
                options={[icon("start", "Слева", "left"), icon("center", "По центру по горизонтали", "center"), icon("end", "Справа", "right"), icon("stretch", "Растянуть по ширине", "stretch")]}
                value={now.justifySelf ?? "stretch"}
                onPick={(value) => set({ justifySelf: value as Style["justifySelf"] })}
              />
              <Choice<string>
                options={[icon("start", "Сверху", "top"), icon("center", "По центру по вертикали", "middle"), icon("end", "Снизу", "bottom"), icon("stretch", "Растянуть по высоте", "vstretch")]}
                value={now.alignSelf ?? "stretch"}
                onPick={(value) => set({ alignSelf: value as Style["alignSelf"] })}
              />
            </>,
          )}
          <section>
            <h3>Слой: {now.z ?? 0}</h3>
            <div className={`${styles.choice} ${styles.icons}`}>
              <button type="button" aria-label="Ниже" title="На слой ниже" disabled={(now.z ?? 0) <= 0} onClick={() => set({ z: (now.z ?? 0) - 1 })}>
                <Icon name="backward" />
              </button>
              <button type="button" aria-label="Выше" title="На слой выше" onClick={() => set({ z: (now.z ?? 0) + 1 })}>
                <Icon name="forward" />
              </button>
            </div>
          </section>
          <details>
            <summary>Точные ячейки</summary>
            <div className={styles.numbers}>
              <NumberField title="Колонка" min={1} value={now.col} onCommit={(col) => set({ col })} />
              <NumberField title="Ряд" min={1} value={now.row} onCommit={(row) => set({ row })} />
              <NumberField title="Колонок" min={1} value={now.colSpan} onCommit={(colSpan) => set({ colSpan })} />
              <NumberField title="Рядов" min={1} value={now.rowSpan} onCommit={(rowSpan) => set({ rowSpan })} />
            </div>
          </details>
        </>
      )}

      {list && (
        <section>
          <h3>Карточек в ряд</h3>
          <GridColumns node={list} width={width} keep={id} onEdit={onEdit} onChange={onChange} />
          <div className={styles.numbers}>
            <NumberField title="Между карточками" value={effective(list, width).gap} onCommit={(gap) => onChange(list.id!, { gap })} />
          </div>
        </section>
      )}

      {node.type === "box" && (
        <section>
          <h3>Свободная сетка</h3>
          <label className={styles.check}>
            <input type="checkbox" checked={board} disabled={!board && (width !== "style" || !inside.length)} onChange={() => onBoard(id)} />
            Класть куда угодно и друг на друга
          </label>
          {!board && width !== "style" && <p className={styles.hint}>Включается на ширине «Компьютер».</p>}
          {isBoard(node) && (
            <>
              <p className={styles.hint}>Тяните элементы по ячейкам и растягивайте за белые точки.</p>
              <BoardColumns node={node} width={width} keep={id} onEdit={onEdit} onChange={onChange} />
            </>
          )}
        </section>
      )}

      {container && !board && (
        <>
          {group(
            "Расположение",
            ["layout", "wrap"],
            <>
              <Choice<string> options={[icon("column", "Колонкой", "column"), icon("row", "В ряд", "row"), icon("grid", "Сеткой", "grid")]} value={layout} onPick={(value) => pickLayout(value as NonNullable<Style["layout"]>)} />
              {layout === "row" && (
                <label className={styles.check}>
                  <input type="checkbox" checked={now.wrap ?? false} onChange={(event) => set({ wrap: event.target.checked })} />
                  Переносить на новую строку
                </label>
              )}
            </>,
          )}
          {layout === "grid" &&
            group(
              node.type === "repeat" ? "Карточек в ряд" : "Колонки",
              ["columns"],
              <>
                <GridColumns node={node} width={width} keep={id} onEdit={onEdit} onChange={onChange} />
                {phoneColumns > 1 && (
                  <p className={styles.warning}>
                    На телефоне колонок тоже будет {phoneColumns}.{" "}
                    <button type="button" onClick={() => onChange(id, { columns: 1 }, "phone")}>
                      Сделать там одну
                    </button>
                  </p>
                )}
              </>,
            )}
          {group(
            "Выравнивание",
            ["align", "justify"],
            <>
              {alignment("horizontal")}
              {alignment("vertical")}
            </>,
          )}
          {group(
            "Между элементами",
            ["gap"],
            <div className={styles.numbers}>
              <NumberField bare title="Между элементами, px" value={now.gap} onCommit={(gap) => arrange({ gap })} />
            </div>,
          )}
        </>
      )}

      {sized && (
        <section>
          <h3>{section ? "Ширина содержимого" : "Ширина блока"}</h3>
          <div className={styles.line}>
            <Choice<number> options={[icon(760, "Узкая", "narrow"), icon(1200, "Обычная", "normal"), icon(0, "Во всю", "full")]} value={wide ?? 0} onPick={setWide} />
            <NumberField bare title="Не шире, px" placeholder="px" value={wide} onCommit={setWide} />
          </div>
          {section && <p className={styles.hint}>Фон секции всегда во весь экран.</p>}
        </section>
      )}

      {(node.type === "image" || node.type === "drawing" || node.type === "link") &&
        !free &&
        !onCanvas &&
        group(
          "Ширина",
          ["maxWidth", "width"],
          <div className={styles.numbers}>
            <NumberField title="Пикселей" value={now.maxWidth ?? now.width} onCommit={(value) => set(node.type === "link" ? { width: value } : { maxWidth: value, width: null })} />
          </div>,
        )}

      {free &&
        group(
          "Свободное положение",
          ["x", "y", "w"],
          <>
            <div className={styles.numbers}>
              <NumberField title="От середины" min={-5000} value={now.x} onCommit={(x) => set({ x })} />
              <NumberField title="Сверху" min={-5000} value={now.y} onCommit={(y) => set({ y })} />
              <NumberField title="Ширина" value={now.w} onCommit={(w) => set({ w })} />
            </div>
            <button type="button" disabled={now.w === undefined} onClick={() => set({ x: -Math.round(now.w! / 2) })}>
              Поставить по центру
            </button>
          </>,
        )}

      {group(
        "Отступы внутри",
        ["padding"],
        <div className={styles.sides}>
          {["Сверху", "Справа", "Снизу", "Слева"].map((title, i) => (
            <NumberField key={title} mark={"↑→↓←"[i]} title={title} value={padding[i]} onCommit={(side) => set({ padding: padding.map((v, j) => (j === i ? (side ?? 0) : v)) })} />
          ))}
        </div>,
      )}

      {container &&
        group(
          "Высота",
          ["minHeight"],
          <div className={styles.numbers}>
            <NumberField title="Не ниже, px" placeholder="авто" value={now.minHeight} onCommit={(minHeight) => set({ minHeight })} />
          </div>,
        )}

      {group(
        "Видимость",
        ["hidden"],
        <label className={styles.check}>
          <input type="checkbox" checked={now.hidden ?? false} onChange={(event) => set({ hidden: event.target.checked })} />
          Скрыть на этой ширине
        </label>,
      )}

      {inside.length > 0 && (
        <section>
          <h3>Внутри</h3>
          <div className={styles.chips}>
            {inside.map((child) => (
              <button key={child.id} type="button" onClick={() => onSelect(child.id!)}>
                {label(child, false)}
                {effective(child, width).hidden ? " (скрыт)" : ""}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
