"use client";

// Короткое меню у самого элемента: только действия. Все настройки — в панели справа.
import { useLayoutEffect, useRef, useState } from "react";
import { addition, copying, elementKinds, removal, widgetKinds, type Edit, type Kind } from "@/lib/builder/blocks";
import { pathTo } from "@/lib/builder/tree";
import type { PageDoc } from "@/lib/builder/types";
import { AddMenu } from "./AddMenu";
import { Pictures, type Picture } from "./controls";
import styles from "./Editor.module.css";
import { Icon } from "./icons";

/** Где выделенное лежит на странице, в пикселях самой страницы. */
export type Rect = { id: string; x: number; y: number; w: number; h: number; fontSize: number; color: string; background: string };

/** Как пиксели предпросмотра ложатся на экран редактора. */
export type Frame = { left: number; scale: number; width: number; height: number };

type PopupProps = {
  /** Где хотелось бы открыться (верх при такой высоте), по убыванию желания. */
  tops: (height: number) => number[];
  /** Высота области предпросмотра и где в ней начало отсчёта. */
  limit: number;
  origin?: number;
  left?: number;
  className: string;
  children: React.ReactNode;
};

/** Выпадающее окно, которое всегда целиком на экране: меряет себя и встаёт туда, где помещается. */
export function Popup({ tops, limit, origin = 0, left, className, children }: PopupProps) {
  const body = useRef<HTMLDivElement>(null);
  const [content, setContent] = useState(0);
  useLayoutEffect(() => {
    const element = body.current!;
    const measure = () => setContent(element.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const room = limit - 16;
  const height = Math.min(content + 24, room); // поля окна
  const top = tops(height).find((at) => at >= 8 && at + height <= limit - 8) ?? Math.max(8, limit - 8 - height);
  return (
    <div className={className} style={{ left, top: top - origin, maxHeight: room }}>
      <div ref={body} className={styles.body}>
        {children}
      </div>
    </div>
  );
}

const inside: [Kind, string][] = [...elementKinds.filter(([what]) => what !== "section" && what !== "board" && what !== "scene"), ...widgetKinds];

type Props = {
  doc: PageDoc;
  rect: Rect;
  frame: Frame;
  disabled: boolean;
  connected: boolean;
  library: Picture[];
  onUpload: (file: File) => Promise<string>;
  onEdit: (edit: Edit) => void;
  onText: (id: string) => void;
  onAsk: (request: string) => void;
};

type Menu = "" | "add" | "picture" | "ai";

export function Toolbar({ doc, rect, frame, disabled, connected, library, onUpload, onEdit, onText, onAsk }: Props) {
  const [menu, setMenu] = useState<Menu>("");
  const [request, setRequest] = useState("");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const bar = useRef<HTMLFieldSetElement>(null);
  useLayoutEffect(() => {
    const element = bar.current;
    if (element && (element.offsetWidth !== size.w || element.offsetHeight !== size.h)) setSize({ w: element.offsetWidth, h: element.offsetHeight });
  });

  const node = pathTo(doc, rect.id).at(-1);
  if (!node) return null;
  const id = rect.id;
  const top = rect.y * frame.scale;
  const bottom = (rect.y + rect.h) * frame.scale;
  if (bottom < 0 || top > frame.height) return null;

  // над блоком; не помещается — под ним; блок во весь экран — у верхнего края
  let y = top - size.h - 18;
  if (y < 8) y = bottom + 18;
  if (y > frame.height - size.h - 8) y = 8;
  const x = Math.max(8, Math.min(frame.left + rect.x * frame.scale, frame.width - size.w - 8));

  const copy = copying(doc, id);
  const remove = removal(doc, id);
  const toggle = (name: Menu) => setMenu(menu === name ? "" : name);

  return (
    <fieldset
      ref={bar}
      className={styles.toolbar}
      disabled={disabled}
      aria-label="Действия с блоком"
      style={{ left: x, top: y, visibility: size.w ? undefined : "hidden" }}
      onKeyDown={(event) => event.key === "Escape" && setMenu("")}
    >
      <div className={styles.tools}>
        {(node.type === "text" || node.type === "link") && (
          <button type="button" aria-label="Изменить" title="Изменить текст (или двойной щелчок)" onClick={() => onText(id)}>
            <Icon name="pencil" />
          </button>
        )}
        {node.type === "image" && (
          <button type="button" aria-label="Заменить" title="Заменить картинку" aria-expanded={menu === "picture"} onClick={() => toggle("picture")}>
            <Icon name="picture" />
          </button>
        )}
        <button type="button" aria-label="Добавить" title={node.type === "box" ? "Добавить внутрь" : "Добавить после"} aria-expanded={menu === "add"} onClick={() => toggle("add")}>
          <Icon name="plus" />
        </button>
        <button type="button" aria-label="Копия" title="Копия" disabled={!copy} onClick={() => onEdit(copy!)}>
          <Icon name="copy" />
        </button>
        <button type="button" aria-label="Удалить" disabled={!remove} title={remove ? "Удалить (или клавиша Delete). Можно отменить." : "Это карточка списка: удаляют весь список"} onClick={() => onEdit(remove!)}>
          <Icon name="trash" />
        </button>
        <button type="button" title="Попросить AI про этот блок" aria-expanded={menu === "ai"} onClick={() => toggle("ai")}>
          ✦ AI
        </button>
      </div>

      {menu && (
        /* чтобы не закрывать сам блок: над меню, под блоком и лишь потом поверх него */
        <Popup className={styles.popup} limit={frame.height} origin={y} tops={(height) => [y - height - 6, Math.max(y + size.h, bottom) + 8, y + size.h + 6]}>
          {menu === "add" && <AddMenu kinds={inside} library={library} onUpload={onUpload} onAdd={(what, src) => (onEdit(addition(doc, id, what, src)), setMenu(""))} />}
          {menu === "picture" && node.type === "image" && (
            <Pictures library={library} current={node.src} onUpload={onUpload} onPick={(src) => (onEdit({ operation: { op: "set", id, props: { src } }, select: id }), setMenu(""))} />
          )}
          {menu === "ai" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!request.trim() || !connected) return;
                onAsk(request);
                setMenu("");
              }}
            >
              {!connected && <p className={styles.error}>AI не подключён: на сервере нет ключа Claude.</p>}
              <textarea
                autoFocus
                rows={3}
                maxLength={4000}
                value={request}
                aria-label="Просьба к AI про этот блок"
                placeholder="Например: сделай крупнее и добавь жёлтую подложку"
                onChange={(event) => setRequest(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <button type="submit" className={styles.send} disabled={!connected || !request.trim()}>
                Отправить
              </button>
            </form>
          )}
        </Popup>
      )}
    </fieldset>
  );
}
