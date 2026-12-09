"use client";

// Что можно добавить: свои элементы и готовые блоки с данными курса.
import { useState } from "react";
import { widgetKinds, type Kind } from "@/lib/builder/blocks";
import { Pictures, type Picture } from "./controls";
import styles from "./Editor.module.css";
import { Icon, kindIcons } from "./icons";

type Props = {
  kinds: [Kind, string][];
  library: Picture[];
  onUpload: (file: File) => Promise<string>;
  onAdd: (kind: Kind, src?: string) => void;
};

export function AddMenu({ kinds, library, onUpload, onAdd }: Props) {
  const [picture, setPicture] = useState(false);
  if (picture) return <Pictures library={library} onUpload={onUpload} onPick={(src) => onAdd("image", src)} />;
  const ready = new Set<Kind>(widgetKinds.map(([name]) => name));
  const button = ([what, title]: [Kind, string]) => (
    <button key={what} type="button" onClick={() => (what === "image" ? setPicture(true) : onAdd(what))}>
      <Icon name={kindIcons[what] ?? "grid"} />
      <span>{title}</span>
    </button>
  );
  return (
    <>
      <div className={styles.kinds}>{kinds.filter(([what]) => !ready.has(what)).map(button)}</div>
      <p className={styles.hint}>Готовые блоки с данными курса</p>
      <div className={styles.ready}>{kinds.filter(([what]) => ready.has(what)).map(button)}</div>
    </>
  );
}
