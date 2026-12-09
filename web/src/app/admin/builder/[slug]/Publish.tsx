"use client";

// Публикация: единственное, что меняет сайт. Только по нажатию человека и со вторым подтверждением.
import { useState } from "react";
import { publish, unpublish, type Published } from "@/app/builder-actions";
import { leftovers } from "@/lib/builder/blocks";
import type { DraftKey } from "@/lib/builder/store";
import type { Node, PageDoc } from "@/lib/builder/types";
import { children } from "@/lib/builder/validate";
import styles from "./Editor.module.css";

type Props = {
  page: DraftKey;
  doc: PageDoc;
  stamp: string;
  empty: boolean;
  waiting: boolean;
  published: Published | null;
  /** Адрес курса на сайте. */
  href: string;
  onChange: (published: Published | null) => void;
};

const some = (nodes: Node[], test: (node: Node) => boolean): boolean => nodes.some((node) => test(node) || some(children(node), test));

/** Что человек, скорее всего, не хотел выкладывать. */
const warnings = (doc: PageDoc) =>
  [
    !some(doc.sections, (n) => n.type === "widget" && n.name === "enroll") && "На странице нет блока «Тарифы и запись»: купить курс с неё будет нельзя.",
    some(doc.sections, (n) => n.type === "text" && leftovers.includes(n.text)) && "Остались тексты-заготовки вроде «Новый заголовок».",
  ].filter(Boolean) as string[];

export function Publish({ page, doc, stamp, empty, waiting, published, href, onChange }: Props) {
  const [asking, setAsking] = useState<"" | "publish" | "unpublish">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = published?.stamp !== stamp;

  const open = (what: typeof asking) => {
    setError("");
    setAsking(asking === what ? "" : what);
  };
  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const result = asking === "publish" ? await publish(page, stamp) : await unpublish(page);
      if (result.error) return setError(result.error);
      onChange(result.published ?? null);
      setAsking("");
    } catch {
      setError("Связь с сервером оборвалась. Обновите страницу и проверьте, что на сайте.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.publish}>
      <span className={styles.state} suppressHydrationWarning>
        {!published ? "Не опубликована" : changed ? "Есть неопубликованные изменения" : `На сайте с ${new Date(published.at).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`}
      </span>
      {published && (
        <>
          <a href={href} target="_blank" rel="noreferrer">
            Открыть на сайте
          </a>
          <button type="button" aria-expanded={asking === "unpublish"} onClick={() => open("unpublish")}>
            Снять с сайта
          </button>
        </>
      )}
      <button type="button" className={styles.send} aria-expanded={asking === "publish"} disabled={empty || waiting || !changed} onClick={() => open("publish")}>
        Опубликовать
      </button>
      {asking && (
        <div className={styles.dialog} role="dialog" aria-label={asking === "publish" ? "Публикация" : "Снятие с сайта"}>
          {asking === "publish" ? (
            <>
              <p>Посетители курса увидят эту страницу вместо {published ? "опубликованной раньше" : "прежней"}.</p>
              {warnings(doc).map((warning) => (
                <p key={warning} className={styles.warning}>
                  {warning}
                </p>
              ))}
            </>
          ) : (
            <p>На адресе курса снова будет прежняя страница. Черновик останется.</p>
          )}
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <div className={styles.choice}>
            <button type="button" className={styles.send} disabled={busy || waiting} onClick={confirm}>
              {busy ? "Подождите…" : asking === "publish" ? "Да, опубликовать" : "Да, снять"}
            </button>
            <button type="button" disabled={busy} onClick={() => setAsking("")}>
              Отмена
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
