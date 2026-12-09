"use client";

// Шрифт, тень, стекло, плитка и углы в правой панели.
import { useEffect, useState } from "react";
import { fontFace, fontFamily, fonts, uploadedFont, weightsOf } from "@/lib/builder/fonts";
import type { OwnFont } from "@/lib/builder/media";
import type { Shadow, Style } from "@/lib/builder/types";
import "@/components/builder/fonts.css";
import { Choice, ColorField } from "./controls";
import styles from "./Editor.module.css";

// ---- цвет с прозрачностью

function split(value: string | undefined): { hex: string; alpha: number } | undefined {
  if (!value) return;
  const named = { white: "#ffffff", black: "#000000", transparent: "#00000000" }[value.toLowerCase()];
  const text = named ?? value;
  const hex = /^#([0-9a-f]{3,8})$/i.exec(text)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
    return { hex: `#${full.slice(0, 6).toLowerCase()}`, alpha: full.length === 8 ? parseInt(full.slice(6), 16) / 255 : 1 };
  }
  const parts = /^rgba?\(([^)]+)\)$/i.exec(text)?.[1].split(/[\s,/]+/).filter(Boolean);
  if (!parts || parts.length < 3) return;
  const [r, g, b] = parts.slice(0, 3).map((part) => Math.round(parseFloat(part)).toString(16).padStart(2, "0"));
  const alpha = parts[3] === undefined ? 1 : parseFloat(parts[3]) / (parts[3].endsWith("%") ? 100 : 1);
  return { hex: `#${r}${g}${b}`, alpha };
}

function paint(hex: string, alpha: number) {
  if (alpha >= 1) return hex;
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return `rgba(${r},${g},${b},${Math.round(alpha * 100) / 100})`;
}

export const solid = (value: string | undefined) => split(value)?.hex;
/** Новый цвет с прежней густотой: иначе стекло и полупрозрачная подложка пропадали бы от щелчка. */
export const recolor = (next: string, before: string | undefined) => {
  const alpha = split(before)?.alpha;
  return alpha && alpha < 1 ? paint(next, alpha) : next;
};

export function Range({ title, value, min, max, unit = "", onCommit }: { title: string; value: number; min: number; max: number; unit?: string; onCommit: (value: number) => void }) {
  const [at, setAt] = useState(value);
  useEffect(() => setAt(value), [value]);
  // сохраняем, когда отпустили: пока идёт сохранение, панель выключена и тянуть нельзя
  const done = () => at !== value && onCommit(at);
  return (
    <label className={styles.range}>
      <span>
        {title}
        <output>
          {at}
          {unit}
        </output>
      </span>
      <input type="range" min={min} max={max} value={at} onChange={(event) => setAt(Number(event.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} />
    </label>
  );
}

/** Насколько плотен цвет фона. */
export function Density({ value, onPick }: { value: string | undefined; onPick: (value: string) => void }) {
  const now = split(value);
  if (!now) return null;
  return <Range title="Густота цвета" unit="%" min={0} max={100} value={Math.round(now.alpha * 100)} onCommit={(percent) => onPick(paint(now.hex, percent / 100))} />;
}

// ---- шрифт

const weightNames: Record<number, string> = { 300: "Тонкие", 400: "Обычные", 500: "Средние", 700: "Жирные", 900: "Самые жирные" };

type FontProps = {
  /** Свой у этого узла. */
  value: string | undefined;
  /** Какой достаётся от блока, в котором лежит. */
  inherited: string | undefined;
  weight: number | undefined;
  own: OwnFont[];
  onUpload: (file: File) => Promise<OwnFont>;
  onPick: (props: { font?: string | null; fontWeight?: Style["fontWeight"] }) => void;
};

export function FontField({ value, inherited, weight, own, onUpload, onPick }: FontProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = value ?? inherited ?? "graphik";
  const name = (font: string) => fonts.find((item) => item.id === font)?.name ?? own.find((item) => item.url === font)?.title ?? "Свой шрифт";
  const weights = weightsOf(current).filter((item) => item in weightNames);
  const groups = [...new Set(fonts.map((font) => font.group))];

  const option = (font: string, title: string) => (
    <button key={font} type="button" aria-pressed={font === current} style={{ fontFamily: fontFamily(font) }} onClick={() => (onPick({ font }), setOpen(false))}>
      {title}
    </button>
  );

  async function take(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      onPick({ font: (await onUpload(file)).url });
      setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Не получилось загрузить шрифт.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: own.map((font) => fontFace(font.url)).join("") }} />
      <button type="button" className={styles.font} aria-expanded={open} aria-label="Шрифт" onClick={() => setOpen(!open)}>
        <b style={{ fontFamily: fontFamily(current) }}>{name(current)}</b>
        <span aria-hidden>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className={styles.fontList}>
          {value && (
            <button type="button" onClick={() => (onPick({ font: null }), setOpen(false))}>
              Как у блока: {name(inherited ?? "graphik")}
            </button>
          )}
          {groups.map((group) => (
            <div key={group}>
              <small>{group}</small>
              {fonts.filter((font) => font.group === group).map((font) => option(font.id, font.name))}
            </div>
          ))}
          <div>
            <small>Свои</small>
            {own.map((font) => option(font.url, font.title))}
            <label className={styles.upload}>
              {busy ? "Загружаю…" : "Загрузить шрифт"}
              <small>WOFF2, TTF, OTF с русскими буквами. Только тот, на который есть право.</small>
              <input
                type="file"
                accept=".woff2,.woff,.ttf,.otf"
                disabled={busy}
                onChange={(event) => {
                  take(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
          </div>
        </div>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {weights.length > 1 ? (
        <div className={styles.line}>
          <Choice<number>
            options={weights.map((item) => [
              item,
              weightNames[item],
              <span key="i" style={{ fontWeight: item, fontFamily: fontFamily(current) }}>
                Аа
              </span>,
            ])}
            value={weight ?? 0}
            onPick={(fontWeight) => onPick({ fontWeight: fontWeight as Style["fontWeight"] })}
          />
        </div>
      ) : (
        <p className={styles.hint}>{uploadedFont.test(current) ? "Свой шрифт — один файл, поэтому и жирность одна." : "У этого шрифта одна жирность."}</p>
      )}
    </>
  );
}

// ---- тень

const shadows: [key: string, title: string, shadow: Shadow][] = [
  ["soft", "Мягкая тень", { y: 8, blur: 30, color: "rgba(0,0,0,0.18)" }],
  ["deep", "Глубокая тень", { y: 24, blur: 48, color: "rgba(0,0,0,0.4)" }],
  ["hard", "Жёсткая тень", { x: 6, y: 6, color: "#000000" }],
  ["glow", "Свечение", { blur: 28, color: "rgba(255,192,0,0.85)" }],
];
const same = (a: Shadow, b: Shadow) => (["x", "y", "blur", "spread"] as const).every((key) => (a[key] ?? 0) === (b[key] ?? 0)) && a.color === b.color;

/** box — у блока тень можно ещё и расширить; у букв и картинок такого нет. */
export function ShadowField({ value, box, onPick }: { value: Style["shadow"]; box: boolean; onPick: (shadow: Shadow | null) => void }) {
  // прежняя «просто тень» настраивается как мягкая
  const shadow: Shadow | undefined = value === true ? { y: 8, blur: 30, color: "rgba(0,0,0,0.08)" } : value || undefined;
  const picked = !shadow ? "none" : value === true ? "soft" : (shadows.find(([, , preset]) => same(preset, shadow))?.[0] ?? "");
  const color = split(shadow?.color);
  const change = (props: Partial<Shadow>) => shadow && onPick({ ...shadow, ...props });
  return (
    <>
      <div className={styles.shades}>
        {[["none", "Без тени", undefined] as const, ...shadows].map(([key, title, preset]) => (
          <button key={key} type="button" title={title} aria-label={title} aria-pressed={picked === key} onClick={() => onPick(preset ?? null)}>
            <i style={preset && { boxShadow: `${(preset.x ?? 0) / 3}px ${(preset.y ?? 0) / 4}px ${(preset.blur ?? 0) / 4}px ${preset.color}` }} data-none={!preset || undefined} />
          </button>
        ))}
      </div>
      {shadow && color && (
        <details>
          <summary>Настроить тень</summary>
          <Range title="Вниз" min={-60} max={80} value={shadow.y ?? 0} onCommit={(y) => change({ y })} />
          <Range title="Вбок" min={-60} max={60} value={shadow.x ?? 0} onCommit={(x) => change({ x })} />
          <Range title="Размытие" min={0} max={120} value={shadow.blur ?? 0} onCommit={(blur) => change({ blur })} />
          {box && <Range title="Шире блока" min={-30} max={40} value={shadow.spread ?? 0} onCommit={(spread) => change({ spread })} />}
          <Range title="Густота" unit="%" min={5} max={100} value={Math.round(color.alpha * 100)} onCommit={(percent) => change({ color: paint(color.hex, percent / 100) })} />
          <ColorField title="Цвет тени" value={color.hex} onPick={(next) => change({ color: paint(next, color.alpha) })} />
        </details>
      )}
    </>
  );
}

// ---- стекло

export function GlassField({ value, background, onPick }: { value: number | undefined; background: string | undefined; onPick: (props: { glass: number | null; background?: string }) => void }) {
  const toggle = (on: boolean) => {
    if (!on) return onPick({ glass: null });
    const now = split(background);
    // через сплошной цвет стекла не видно, поэтому делаем фон полупрозрачным
    const see = !now ? "rgba(255,255,255,0.25)" : now.alpha >= 0.9 || now.alpha === 0 ? paint(now.alpha ? now.hex : "#ffffff", 0.3) : background!;
    onPick({ glass: 14, background: see });
  };
  return (
    <>
      <label className={styles.check} title="Размывает то, что лежит под блоком">
        <input type="checkbox" checked={!!value} onChange={(event) => toggle(event.target.checked)} />
        Матовое стекло
      </label>
      {!!value && <Range title="Размытие под блоком" min={2} max={40} value={value} onCommit={(glass) => onPick({ glass })} />}
    </>
  );
}

// ---- плитка

export function TileField({ value, onPick }: { value: number | undefined; onPick: (tile: number | null) => void }) {
  return (
    <>
      <label className={styles.check} title="Картинка повторяется узором, а не растягивается на весь блок">
        <input type="checkbox" checked={!!value} onChange={(event) => onPick(event.target.checked ? 120 : null)} />
        Повторять плиткой
      </label>
      {!!value && <Range title="Ширина плитки" min={10} max={600} value={value} onCommit={onPick} />}
    </>
  );
}

// ---- углы

/** Углы либо скруглены, либо срезаны наискось; children — выбор скругления. */
export function CornerField({ cut, onKind, onSize, children }: { cut: number | undefined; onKind: (cut: boolean) => void; onSize: (cut: number) => void; children: React.ReactNode }) {
  return (
    <>
      <Choice<boolean>
        options={[
          [false, "Скруглить"],
          [true, "Срезать"],
        ]}
        value={!!cut}
        onPick={(next) => next !== !!cut && onKind(next)}
      />
      {cut ? <Range title="Размер среза" min={2} max={60} value={cut} onCommit={onSize} /> : children}
    </>
  );
}
