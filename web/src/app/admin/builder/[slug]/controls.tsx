"use client";

// Поля панели настроек: число, выбор из кнопок, цвет, картинка.
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import styles from "./Editor.module.css";
import { Icon } from "./icons";

export type Picture = { url: string; title: string };

/** Значение поля, которое сохраняется не на каждую букву, а когда человек остановился. */
function useDelayed(value: string, commit: (value: string) => void) {
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setText(value);
  }, [value]);
  const flush = (next: string) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (next !== value) commit(next);
  };
  return {
    value: text,
    onFocus: () => (editing.current = true),
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value;
      setText(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => flush(next), 500);
    },
    onBlur: () => {
      editing.current = false;
      if (timer.current) flush(text);
    },
    onKeyDown: (event: React.KeyboardEvent) => event.key === "Enter" && flush(text),
  };
}

type NumberProps = { title: string; value: number | undefined; min?: number; onCommit: (value: number | null) => void; bare?: boolean; mark?: string; placeholder?: string };

/** bare — без подписи на экране: рядом и так понятно, что это за число. mark — значок вместо подписи. */
export function NumberField({ title, value, min = 0, onCommit, bare, mark, placeholder }: NumberProps) {
  const field = useDelayed(value === undefined ? "" : String(value), (raw) => {
    const next = raw.trim() === "" ? null : Math.round(Math.min(Math.max(Number(raw), min), 5000));
    if (!Number.isNaN(next)) onCommit(next);
  });
  return (
    <label className={styles.number} title={bare || mark ? title : undefined}>
      {mark && <span aria-hidden>{mark}</span>}
      <span className={bare || mark ? styles.unseen : undefined}>{title}</span>
      <input type="number" min={min} placeholder={placeholder} {...field} />
    </label>
  );
}

export function TextField({ title, value, onCommit }: { title: string; value: string; onCommit: (value: string) => void }) {
  const field = useDelayed(value, onCommit);
  return (
    <label className={styles.number}>
      <span>{title}</span>
      <input type="text" maxLength={300} {...field} />
    </label>
  );
}

/** Значок вместо слов: тогда название — во всплывающей подсказке. */
export function Choice<T>({ options, value, onPick }: { options: [T, string, React.ReactNode?][]; value: T; onPick: (value: T) => void }) {
  return (
    <div className={options.some(([, , icon]) => icon) ? `${styles.choice} ${styles.icons}` : styles.choice}>
      {options.map(([option, title, icon]) => (
        <button key={title} type="button" title={icon ? title : undefined} aria-label={icon ? title : undefined} aria-pressed={JSON.stringify(option) === JSON.stringify(value)} onClick={() => onPick(option)}>
          {icon || title}
        </button>
      ))}
    </div>
  );
}

export function Corners({ value, onPick }: { value: number | undefined; onPick: (value: number | null) => void }) {
  return (
    <div className={styles.line}>
      <Choice<number>
        options={[
          [0, "Прямые", <Icon key="i" name="cornerNone" />],
          [8, "Мягкие", <Icon key="i" name="cornerSoft" />],
          [20, "Круглые", <Icon key="i" name="cornerRound" />],
          [999, "Овал", <Icon key="i" name="cornerOval" />],
        ]}
        value={value ?? 0}
        onPick={onPick}
      />
      <NumberField bare title="Скругление, px" placeholder="0" value={value} onCommit={onPick} />
    </div>
  );
}

const brand = [
  ["#ffffff", "Белый"],
  ["#fffbf6", "Кремовый"],
  ["#fff2c7", "Светло-жёлтый"],
  ["#ffc000", "Жёлтый"],
  ["#777777", "Серый"],
  ["#000000", "Чёрный"],
];

export function ColorField({ title, value, onPick }: { title: string; value: string | undefined; onPick: (value: string) => void }) {
  const exact = /^#[0-9a-f]{6}$/i.test(value ?? "") ? value! : "#888888";
  const field = useDelayed(exact, onPick);
  const custom = value && !brand.some(([color]) => color === value.toLowerCase()) ? value : undefined;
  return (
    <div className={styles.swatches} role="group" aria-label={title}>
      {brand.map(([color, name]) => (
        <button key={color} type="button" title={name} aria-label={name} aria-pressed={value?.toLowerCase() === color} style={{ background: color }} onClick={() => onPick(color)} />
      ))}
      <label className={styles.anyColor} title="Любой цвет">
        <span data-on={custom ? true : undefined} style={custom ? { background: custom } : undefined} />
        <input type="color" aria-label={`${title}: свой цвет`} {...field} />
      </label>
    </div>
  );
}

export function Pictures({ library, current, onPick, onUpload }: { library: Picture[]; current?: string; onPick: (url: string) => void; onUpload: (file: File) => Promise<string> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function take(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      onPick(await onUpload(file));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Не получилось загрузить картинку.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.pictures} onDragOver={(event) => event.preventDefault()} onDrop={(event) => (event.preventDefault(), take(event.dataTransfer.files[0]))}>
      <label className={styles.upload}>
        {busy ? "Загружаю…" : "Загрузить с компьютера"}
        <small>или перетащите файл сюда</small>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          disabled={busy}
          onChange={(event) => {
            take(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.thumbs}>
        {library.map((picture) => (
          <button key={picture.url} type="button" title={picture.title} aria-pressed={picture.url === current} onClick={() => onPick(picture.url)}>
            <img src={picture.url} alt={picture.title} loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  );
}
