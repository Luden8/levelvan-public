"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./LegacyRuntime.module.css";

/** Оживляет перенесённую вёрстку: ссылки карточек, раскрывашки и свои блоки. */
export function LegacyRuntime({ slots = {} }: { slots?: Record<string, React.ReactNode> }) {
  const router = useRouter();
  const [targets, setTargets] = useState<[string, Element][]>([]);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const root = document.querySelector(".lv-legacy");
    if (!root) return;
    // «похожие курсы» ставятся после раздела с кнопкой покупки, как в оригинале
    let section: Element | null = root.querySelector("[data-lv-slot='buy']");
    while (section && section.parentElement !== root) section = section.parentElement;
    let related = root.querySelector("[data-lv-slot='related']");
    if (!related && section) {
      related = document.createElement("div");
      related.setAttribute("data-lv-slot", "related");
      section.after(related);
    }
    setTargets([...root.querySelectorAll("[data-lv-slot]")].map((el) => [el.getAttribute("data-lv-slot")!, el]));
    const notPorted = () => setNotice("Эта функция ещё не перенесена.");

    const click = (event: Event) => {
      const target = event.target as HTMLElement;
      if (target.closest("[data-lv-slot]")) return; // там наши компоненты
      const card = target.closest<HTMLElement>("[data-lv-href]");
      if (card) return router.push(card.dataset.lvHref!);
      const toggle = target.closest<HTMLElement>("[data-toggle='collapse']");
      if (toggle) {
        event.preventDefault();
        const selector = toggle.getAttribute("data-target") ?? toggle.getAttribute("href");
        if (selector?.startsWith("#")) root.querySelector(selector)?.classList.toggle("show");
        return;
      }
      const link = target.closest("a");
      if (link) {
        const href = link.getAttribute("href") ?? "";
        const anchor = href.length > 1 && href.startsWith("#") ? root.querySelector(`[id="${CSS.escape(href.slice(1))}"], a[name="${CSS.escape(href.slice(1))}"]`) : null;
        if (anchor) return;
        if (href === "" || href.startsWith("#")) {
          event.preventDefault();
          notPorted();
        }
        return;
      }
      if (target.closest("button, [role='button'], .btn") && !target.closest("summary")) notPorted();
    };
    const submit = (event: Event) => {
      if ((event.target as HTMLElement).closest("[data-lv-slot]")) return;
      event.preventDefault();
      notPorted();
    };
    root.addEventListener("click", click);
    root.addEventListener("submit", submit);
    return () => {
      root.removeEventListener("click", click);
      root.removeEventListener("submit", submit);
    };
  }, [router]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <>
      {targets.map(([name, el]) => slots[name] && createPortal(slots[name], el, name))}
      <p className={styles.notice} role="status" hidden={!notice}>
        {notice}
      </p>
    </>
  );
}
