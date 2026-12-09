"use client";

// Слои: из чего состоит страница. Щелчок выбирает (с Shift — несколько), стрелка раскрывает блок.
import { useEffect, useRef, useState } from "react";
import { sectionAt, sectionKinds, type Edit, type Kind } from "@/lib/builder/blocks";
import { label, pathTo } from "@/lib/builder/tree";
import type { Node, PageDoc } from "@/lib/builder/types";
import { children } from "@/lib/builder/validate";
import { AddMenu } from "./AddMenu";
import type { Picture } from "./controls";
import styles from "./Editor.module.css";
import { Icon, type IconName } from "./icons";

const icons: Record<Node["type"], IconName> = {
  box: "frame",
  text: "type",
  image: "picture",
  link: "full",
  repeat: "column",
  widget: "grid",
  drawing: "drawing",
  interactive: "pointer",
};

type Props = {
  doc: PageDoc;
  selected: string;
  extra: string[];
  disabled: boolean;
  library: Picture[];
  onSelect: (id: string, add?: boolean) => void;
  onEdit: (edit: Edit) => void;
  onUpload: (file: File) => Promise<string>;
};

export function Layers({ doc, selected, extra, disabled, library, onSelect, onEdit, onUpload }: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const path = new Set(pathTo(doc, selected).map((node) => node.id));
  // выбрали на странице — показываем и в списке
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const rows = (node: Node, depth: number): React.ReactNode => {
    const id = node.id!;
    const inside = children(node);
    const shown = inside.length > 0 && (open[id] ?? path.has(id));
    const full = label(node, !depth);
    // в списке тип виден по значку, поэтому подписываем словами самого элемента; обёртки — просто «Блок»
    const name = depth && node.type === "box" ? full.split(" «")[0] : (/«(.*)»$/.exec(full)?.[1] ?? full);
    return (
      <div key={id}>
        <div className={styles.layer} style={{ paddingLeft: depth * 12 }} data-top={!depth || undefined}>
          {inside.length ? (
            <button type="button" className={styles.fold} aria-expanded={shown} aria-label={`${shown ? "Свернуть" : "Раскрыть"}: ${name}`} onClick={() => setOpen({ ...open, [id]: !shown })}>
              <Icon name={shown ? "chevronDown" : "chevron"} />
            </button>
          ) : (
            <span className={styles.fold} />
          )}
          <button type="button" className={styles.layerName} aria-current={id === selected || extra.includes(id)} title={full} onClick={(event) => onSelect(id, event.shiftKey)}>
            <Icon name={depth ? icons[node.type] : "section"} />
            <span>{name}</span>
          </button>
        </div>
        {shown && inside.map((child) => rows(child, depth + 1))}
      </div>
    );
  };

  return (
    <fieldset className={styles.layers} disabled={disabled} aria-label="Слои страницы">
      <div ref={list} className={styles.tree}>
        {doc.sections.map((section) => rows(section, 0))}
      </div>
      <button type="button" className={styles.wide} aria-expanded={adding} onClick={() => setAdding(!adding)}>
        {adding ? "Закрыть" : "+ Секция"}
      </button>
      {adding && (
        <div className={styles.adding}>
          <AddMenu kinds={sectionKinds} library={library} onUpload={onUpload} onAdd={(what: Kind, src) => (onEdit(sectionAt(doc, undefined, what, src)), setAdding(false))} />
        </div>
      )}
    </fieldset>
  );
}
