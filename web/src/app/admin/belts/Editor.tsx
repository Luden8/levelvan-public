"use client";

import { useRef, useState } from "react";
import { saveBelts } from "@/app/admin-actions";
import type { BeltForm } from "@/lib/admin";
import type { Category } from "@/lib/api";
import { SaveBar } from "../SaveBar";
import { useSave } from "../useSave";
import styles from "../admin.module.css";

type Product = { slug: string; title: string; recording: boolean };
type Row = BeltForm & { key: number };

type Props = { page: string; initial: BeltForm[]; categories: Category[]; products: Product[] };

function move<T>(list: T[], from: number, to: number) {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function Editor({ page, initial, categories, products }: Props) {
  const onCategoryPage = page.startsWith("category:");
  const [belts, setBelts] = useState<Row[]>(() => initial.map((belt, key) => ({ ...belt, key })));
  const nextKey = useRef(initial.length);
  const form = useSave(() => saveBelts(page, belts.map(({ title, category, group, items }) => ({ title, category, group, items }))));
  const names = new Map(products.map((p) => [p.slug, p.title]));

  const change = (next: Row[]) => {
    setBelts(next);
    form.touch();
  };
  const update = (key: number, patch: Partial<BeltForm>) => change(belts.map((b) => (b.key === key ? { ...b, ...patch } : b)));

  return (
    <form className={styles.form} onSubmit={form.onSubmit}>
      <datalist id="products">
        {products.map((p) => (
          <option key={p.slug} value={p.slug}>
            {p.title}
            {p.recording ? " (запись)" : ""}
          </option>
        ))}
      </datalist>

      {belts.length === 0 && <p>На этой странице пока нет подборок.</p>}
      {belts.map((belt, i) => (
        <fieldset key={belt.key}>
          <legend>Подборка {i + 1}</legend>
          <label>
            Название
            <input value={belt.title} onChange={(e) => update(belt.key, { title: e.target.value })} required maxLength={100} />
          </label>
          {onCategoryPage ? (
            <label>
              Раздел
              <select value={belt.group} onChange={(e) => update(belt.key, { group: e.target.value })}>
                <option value="courses">Курсы</option>
                <option value="recordings">Видеозаписи</option>
              </select>
            </label>
          ) : (
            <label>
              Тема (такие подборки показываются под фильтром «Мне интересны»)
              <select value={belt.category} onChange={(e) => update(belt.key, { category: e.target.value })}>
                <option value="">без темы</option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <details>
            <summary>Товары: {belt.items.length}</summary>
            <ol className={styles.items}>
              {belt.items.map((slug, n) => (
                <li key={slug}>
                  <span>{names.get(slug) ?? slug}</span>
                  <button type="button" disabled={n === 0} onClick={() => update(belt.key, { items: move(belt.items, n, n - 1) })} aria-label="Выше">
                    ↑
                  </button>
                  <button type="button" disabled={n === belt.items.length - 1} onClick={() => update(belt.key, { items: move(belt.items, n, n + 1) })} aria-label="Ниже">
                    ↓
                  </button>
                  <button type="button" onClick={() => update(belt.key, { items: belt.items.filter((s) => s !== slug) })} aria-label="Убрать">
                    ✕
                  </button>
                </li>
              ))}
            </ol>
            <AddProduct known={names} taken={belt.items} onAdd={(slug) => update(belt.key, { items: [...belt.items, slug] })} />
          </details>

          <div className={styles.actions}>
            <button type="button" disabled={i === 0} onClick={() => change(move(belts, i, i - 1))}>
              Подборку выше
            </button>
            <button type="button" disabled={i === belts.length - 1} onClick={() => change(move(belts, i, i + 1))}>
              Ниже
            </button>
            <button type="button" onClick={() => change(belts.filter((b) => b.key !== belt.key))}>
              Удалить подборку
            </button>
          </div>
        </fieldset>
      ))}

      <div className={styles.actions}>
        <button type="button" onClick={() => change([...belts, { key: nextKey.current++, title: "", category: "", group: onCategoryPage ? "courses" : "", items: [] }])}>
          Добавить подборку
        </button>
      </div>
      <SaveBar {...form} />
    </form>
  );
}

function AddProduct({ known, taken, onAdd }: { known: Map<string, string>; taken: string[]; onAdd: (slug: string) => void }) {
  const [value, setValue] = useState("");
  const slug = value.trim();
  const ready = known.has(slug) && !taken.includes(slug);
  const add = () => {
    if (!ready) return;
    onAdd(slug);
    setValue("");
  };
  return (
    <div className={styles.search}>
      <input
        list="products"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault(); // Enter добавляет товар, а не сохраняет страницу
          add();
        }}
        placeholder="Начните вводить название"
        aria-label="Добавить товар в подборку"
      />
      <button type="button" disabled={!ready} onClick={add}>
        Добавить
      </button>
    </div>
  );
}
