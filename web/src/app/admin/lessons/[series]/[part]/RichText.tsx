"use client";

import { useEffect, useRef, useState } from "react";
import type { Term } from "@/lib/lesson/types";
import styles from "./editor.module.css";

const videoMarkup = (id: string, vertical: boolean) =>
  `<span class="mx-video${vertical ? ' mx-video--v" style="--mx-ratio:0.563' : ""}"><button type="button" class="mx-video__play mx-video__play--poster" data-video-src="https://kinescope.io/embed/${id}" aria-label="Смотреть видео"><img class="mx-video__poster" src="https://kinescope.io/${id}/poster/md.jpg" alt="" loading="lazy" decoding="async"><span class="mx-video__icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor"></path></svg></span></button></span>`;

/**
 * Правка разметки прямо в виде, в котором она будет на странице. Незнакомые теги
 * перенесённых уроков сохраняются как есть; лишнее отсеет API.
 */
export function RichText({
  value,
  onChange,
  label,
  look,
  terms,
  video,
}: {
  value: string;
  onChange: (html: string) => void;
  label: string;
  /** Классы статьи, чтобы текст выглядел как на сайте. */
  look: string;
  terms?: Term[];
  video?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const selection = useRef<Range | null>(null);
  const [source, setSource] = useState(false);
  const [ask, setAsk] = useState<"link" | "video" | null>(null);
  const [answer, setAnswer] = useState("");
  const [vertical, setVertical] = useState(false);

  // Поле неуправляемое: React, переписывающий разметку, сбивал бы курсор.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.innerHTML = value;
    el.querySelectorAll(".mx-video").forEach((v) => v.setAttribute("contenteditable", "false"));
    document.execCommand("defaultParagraphSeparator", false, "p");
  }, [source]); // eslint-disable-line react-hooks/exhaustive-deps

  const emit = () => {
    const copy = box.current!.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("[contenteditable]").forEach((e) => e.removeAttribute("contenteditable"));
    onChange(copy.innerHTML);
  };

  const remember = () => {
    const current = window.getSelection();
    if (current?.rangeCount && box.current?.contains(current.anchorNode)) selection.current = current.getRangeAt(0).cloneRange();
  };

  const restore = () => {
    box.current!.focus();
    if (!selection.current) return null;
    const current = window.getSelection()!;
    current.removeAllRanges();
    current.addRange(selection.current);
    return selection.current;
  };

  const command = (name: string) => {
    restore();
    document.execCommand(name);
    emit();
  };

  const wrap = (element: HTMLElement) => {
    const range = restore();
    if (!range || range.collapsed) return;
    element.append(range.extractContents());
    range.insertNode(element);
    emit();
  };

  const highlight = () => {
    const range = restore();
    const marked = range?.startContainer.parentElement?.closest(".mx-hl");
    if (marked && box.current!.contains(marked)) {
      marked.replaceWith(...marked.childNodes);
      return emit();
    }
    const span = document.createElement("span");
    span.className = "mx-hl";
    wrap(span);
  };

  const term = (id: string) => {
    const link = document.createElement("a");
    link.className = "mx-term";
    link.href = `#mx-term-${id}`;
    link.dataset.term = `mx-term-${id}`;
    wrap(link);
  };

  const apply = () => {
    const text = answer.trim();
    if (ask === "link" && /^(https?:\/\/|\/)/.test(text)) {
      const link = document.createElement("a");
      link.setAttribute("href", text);
      if (text.startsWith("http")) link.target = "_blank";
      wrap(link);
    }
    if (ask === "video") {
      const id = /^(?:https:\/\/kinescope\.io\/(?:embed\/)?)?([\w-]{8,})$/.exec(text)?.[1];
      if (!id) return;
      box.current!.insertAdjacentHTML("beforeend", videoMarkup(id, vertical));
      box.current!.lastElementChild!.setAttribute("contenteditable", "false");
      emit();
    }
    setAsk(null);
    setAnswer("");
  };

  // mousedown без действия по умолчанию: иначе кнопка забирает выделение.
  const tool = (title: string, text: string, run: () => void) => (
    <button type="button" title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={() => (remember(), run())}>
      {text}
    </button>
  );

  return (
    <div className={styles.rich}>
      <div className={styles.tools} role="toolbar" aria-label={`Оформление: ${label}`}>
        {!source && (
          <>
            {tool("Жирный", "Ж", () => command("bold"))}
            {tool("Курсив", "К", () => command("italic"))}
            {tool("Выделить маркером", "Маркер", highlight)}
            {tool("Ссылка", "Ссылка", () => setAsk("link"))}
            {tool("Убрать ссылку", "Без ссылки", () => command("unlink"))}
            {tool("Список", "• Список", () => command("insertUnorderedList"))}
            {video && tool("Вставить видео Kinescope", "Видео", () => setAsk("video"))}
            {terms && terms.length > 0 && (
              <select aria-label="Сделать выделенное термином" value="" onChange={(e) => term(e.target.value)}>
                <option value="">Термин…</option>
                {terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name || `термин ${t.id}`}
                  </option>
                ))}
              </select>
            )}
          </>
        )}
        <button type="button" aria-pressed={source} onClick={() => setSource(!source)}>
          HTML
        </button>
      </div>
      {ask && (
        <div className={styles.ask}>
          <input
            autoFocus
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), apply())}
            aria-label={ask === "link" ? "Адрес ссылки" : "Ссылка или номер видео Kinescope"}
            placeholder={ask === "link" ? "https://…" : "https://kinescope.io/…"}
          />
          {ask === "video" && (
            <label>
              <input type="checkbox" checked={vertical} onChange={(e) => setVertical(e.target.checked)} /> вертикальное
            </label>
          )}
          <button type="button" onClick={apply}>
            Вставить
          </button>
          <button type="button" onClick={() => setAsk(null)}>
            Отмена
          </button>
        </div>
      )}
      {source ? (
        <textarea aria-label={`${label}, HTML`} value={value} onChange={(e) => onChange(e.target.value)} rows={6} spellCheck={false} />
      ) : (
        <div
          ref={box}
          className={`mx ${look} ${styles.box}`}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={label}
          onInput={emit}
          onBlur={remember}
          onKeyUp={remember}
          onMouseUp={remember}
          // Чужое оформление из буфера не нужно: вставляется только текст.
          onPaste={(e) => {
            e.preventDefault();
            document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
          }}
          onClick={(e) => e.preventDefault()}
        />
      )}
    </div>
  );
}
