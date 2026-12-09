"use client";

// Колонки: сколько их и какой ширины. Одно и то же в меню у блока и в боковой панели.
import type { Edit } from "@/lib/builder/blocks";
import { withColumns, type Board } from "@/lib/builder/board";
import type { Node, Style } from "@/lib/builder/types";
import { Choice, NumberField } from "./controls";
import styles from "./Editor.module.css";
import { effective, type Changes, type Width } from "./styleOf";

const ratios: Record<number, number[][]> = {
  2: [[1, 1], [2, 1], [1, 2]],
  3: [[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2]],
};

/** Сколько колонок сейчас; у блока «колонкой» одна, у блока «в ряд» — не задано. */
export function columnCount(style: Style) {
  if (style.layout === "row") return 0;
  if (style.layout !== "grid") return 1;
  return Array.isArray(style.columns) ? style.columns.length : (style.columns ?? 1);
}

type Props = {
  width: Width;
  /** Что оставить выделенным: колонки списка меняют, не уходя с его карточки. */
  keep: string;
  onEdit: (edit: Edit) => void;
  onChange: (id: string, props: Changes) => void;
};

export function GridColumns({ node, width, keep, onEdit, onChange }: Props & { node: Node }) {
  const id = node.id!;
  const now = effective(node, width);
  const count = columnCount(now);
  const parts = Array.isArray(now.columns) ? now.columns : Array<number>(Math.max(count, 0)).fill(1);
  const pick = (columns: number) => {
    // на телефоне несколько колонок не помещаются: пока там не задано своё, оставляем одну
    const phone = width === "style" && columns > 1 && node.phone?.columns === undefined ? { phone: { columns: 1 } } : {};
    onEdit({ operation: { op: "set", id, props: { [width]: { layout: "grid", columns }, ...phone } }, select: keep });
  };
  return (
    <>
      <Choice<number> options={[1, 2, 3, 4, 6].map((n) => [n, String(n)])} value={count} onPick={pick} />
      {ratios[count] && (
        <>
          <p className={styles.hint}>Пропорции</p>
          <Choice<number[]>
            options={ratios[count].map((r) => [
              r,
              r.join(":"),
              <span key="i" className={styles.ratio} aria-hidden>
                {r.map((part, i) => (
                  <i key={i} style={{ flex: part }} />
                ))}
              </span>,
            ])}
            value={parts}
            onPick={(columns) => onChange(id, { columns })}
          />
        </>
      )}
      {count > 1 && count <= 6 && (
        <div className={styles.numbers}>
          {parts.map((part, i) => (
            <NumberField
              key={`${count}.${i}`}
              title={`Доля ${i + 1}`}
              min={1}
              value={part}
              onCommit={(next) => onChange(id, { columns: parts.map((v, j) => (j === i ? Math.min(next ?? 1, 100) : v)) })}
            />
          ))}
        </div>
      )}
    </>
  );
}

export function BoardColumns({ node, width, keep, onEdit, onChange }: Props & { node: Board }) {
  const id = node.id!;
  const now = effective(node, width);
  const count = Array.isArray(now.columns) ? now.columns.length : (now.columns ?? 12);
  const rows = now.rows ?? [];
  return (
    <>
      <p className={styles.hint}>Колонок</p>
      <Choice<number> options={[4, 6, 12, 24].map((n) => [n, String(n)])} value={count} onPick={(columns) => onEdit({ operation: { op: "replace", id, node: withColumns(node, columns, width) }, select: keep })} />
      <p className={styles.hint}>Ширину колонок и высоту рядов тяните мышью за синие метки сверху и слева.</p>
      {Array.isArray(now.columns) && (
        <button type="button" onClick={() => onChange(id, { columns: count })}>
          Сделать колонки равными
        </button>
      )}
      <p className={styles.hint}>Рядов: {rows.length}</p>
      <div className={styles.choice}>
        <button type="button" disabled={rows.length >= 60} onClick={() => onChange(id, { rows: [...rows, 80] })}>
          + ряд
        </button>
        <button type="button" disabled={rows.length <= 1} onClick={() => onChange(id, { rows: rows.slice(0, -1) })}>
          − ряд
        </button>
      </div>
      <div className={styles.numbers}>
        <NumberField title="Между ячейками" value={now.gap} onCommit={(gap) => onChange(id, { gap })} />
      </div>
    </>
  );
}
