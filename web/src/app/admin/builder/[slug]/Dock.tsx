"use client";

// Панель под страницей: добавить внутрь или после выбранного, позвать AI.
import { useState } from "react";
import { addition, type Edit, type Kind } from "@/lib/builder/blocks";
import type { PageDoc } from "@/lib/builder/types";
import { Pictures, type Picture } from "./controls";
import styles from "./Editor.module.css";
import { Icon, kindIcons } from "./icons";

const items: [Kind, string][] = [
  ["box", "Блок"],
  ["heading", "Заголовок"],
  ["text", "Текст"],
  ["button", "Кнопка"],
  ["image", "Картинка"],
];

type Props = {
  doc: PageDoc;
  selected: string;
  disabled: boolean;
  library: Picture[];
  onUpload: (file: File) => Promise<string>;
  onEdit: (edit: Edit) => void;
  onAi: () => void;
};

export function Dock({ doc, selected, disabled, library, onUpload, onEdit, onAi }: Props) {
  const [picture, setPicture] = useState(false);
  const add = (kind: Kind, src?: string) => (setPicture(false), onEdit(addition(doc, selected, kind, src)));
  return (
    <fieldset className={styles.dock} disabled={disabled} aria-label="Добавить на страницу">
      {picture && selected && (
        <div className={styles.dockPictures}>
          <Pictures library={library} onUpload={onUpload} onPick={(src) => add("image", src)} />
        </div>
      )}
      {items.map(([kind, title]) => (
        <button key={kind} type="button" disabled={!selected} title={selected ? `Добавить: ${title.toLowerCase()}` : "Сначала выберите, куда добавить"} aria-label={`Добавить: ${title}`} onClick={() => (kind === "image" ? setPicture(!picture) : add(kind))}>
          <Icon name={kindIcons[kind]!} />
        </button>
      ))}
      <button type="button" className={styles.spark} title="Попросить AI" aria-label="Попросить AI" onClick={onAi}>
        <Icon name="spark" />
      </button>
    </fieldset>
  );
}
