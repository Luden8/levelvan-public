"use client";

import { useEffect, useRef } from "react";
import { useFavorites } from "@/components/Favorites";
import { openAuth } from "@/components/modals/open";
import type { Landing } from "@/lib/landing";

declare global {
  interface Window {
    t396_init?: (record: string) => void;
    t_lazyload_update?: () => void;
  }
}

const loaded = new Map<string, Promise<void>>();

function run(lib: string) {
  const script = document.createElement("script");
  script.src = `/vendor/tilda/${lib}.js`;
  script.async = false;
  const done = new Promise<void>((resolve, reject) => {
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`не загрузился ${lib}`));
  });
  document.head.append(script);
  return { script, done };
}

function load(lib: string) {
  let promise = loaded.get(lib);
  if (!promise) {
    promise = run(lib).done;
    loaded.set(lib, promise);
  }
  return promise;
}

// Анимация запускается сама в момент выполнения и только для того, что уже на
// странице. Поэтому она идёт после раскладки и выполняется заново на каждой.
const isAnimation = (lib: string) => lib.startsWith("tilda-animation");

function reveal() {
  for (const el of document.querySelectorAll<HTMLElement>("#allrecords [data-original]")) {
    const url = el.dataset.original!;
    if (el instanceof HTMLImageElement) el.src = url;
    else el.style.backgroundImage = `url("${url.replace(/"/g, "%22")}")`;
  }
}

/** Обычные слайдеры Tilda запускал её скрипт блока; без него все слайды занимают место. */
function showSlide(slider: Element, index: number) {
  if (slider.closest(".t396")) return; // карусели внутри Zero Block ведёт её собственный скрипт
  const items = slider.querySelectorAll<HTMLElement>(".t-slds__item:not([data-slide-index='0']):not([data-slide-index='" + (slider.querySelectorAll(".t-slds__item").length - 1) + "'])");
  const slides = items.length ? items : slider.querySelectorAll<HTMLElement>(".t-slds__item");
  if (!slides.length) return;
  const current = (index + slides.length) % slides.length;
  slider.setAttribute("data-lv-slide", String(current));
  slider.querySelectorAll<HTMLElement>(".t-slds__item").forEach((item) => (item.style.display = "none"));
  slides[current].style.display = "block";
  slides[current].style.opacity = "1";
  const track = slider.querySelector<HTMLElement>(".t-slds__items-wrapper");
  if (track) {
    track.style.transform = "none";
    track.style.height = "auto";
  }
}

function showTab({ menus, rows }: NonNullable<Landing["tabs"]>, index: number) {
  for (const row of rows) {
    row.forEach((id, i) => {
      const block = document.getElementById(id);
      if (block) block.style.display = i === index ? "block" : "none";
    });
  }
  for (const id of menus) {
    document.querySelectorAll<HTMLElement>(`#${id} [data-elem-type="button"] .tn-atom`).forEach((atom, i) => {
      atom.style.background = i === index ? "#ffc000" : "";
    });
  }
  // скрытым блокам Tilda не посчитала раскладку: просим пересчитать
  for (const row of rows) window.t396_init?.(row[index]?.replace("rec", "") ?? "");
}

/** Пустым кнопкам «в подарок» без своей картинки значок дорисовывало их приложение. */
function markEmptyGiftButtons() {
  for (const button of document.querySelectorAll<HTMLElement>('#allrecords a.tn-atom[href="#fillform"]')) {
    if (button.textContent?.trim()) continue;
    const box = button.getBoundingClientRect();
    const hasPicture = [...(button.closest(".t396")?.querySelectorAll("img") ?? [])].some((img) => {
      const r = img.getBoundingClientRect();
      return r.width > 0 && r.width <= 40 && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
    });
    button.classList.toggle("lv-gift", !hasPicture);
  }
}

/** Раскладка блоков Tilda и те их мелочи, что раньше делали её скрипты. */
export function TildaRuntime({ libs, tabs }: { libs: string[]; tabs?: Landing["tabs"] }) {
  // Сердечко в обложке — часть разметки лендинга, а не наш компонент.
  const favorites = useFavorites();
  const slug = () => /^\/courses\/([\w-]+)$/.exec(location.pathname)?.[1];
  const heart = useRef(() => {});
  useEffect(() => {
    // Слайдеры зовут модуль ленивой загрузки Tilda, который мы не берём: картинки
    // подставлены сразу, поэтому обновлять нечего.
    window.t_lazyload_update ??= () => {};
    const name = slug();
    heart.current = () => {
      if (!name) return;
      if (favorites.guest) openAuth("login", location.pathname);
      else favorites.set(name, !favorites.has(name));
    };
    for (const button of document.querySelectorAll("[data-lv-favorite]")) {
      button.setAttribute("aria-pressed", String(!!name && favorites.has(name)));
    }
  });
  useEffect(() => {
    let left = false;
    const animations: HTMLScriptElement[] = [];
    (async () => {
      for (const lib of libs) if (!isAnimation(lib)) await load(lib);
      if (left) return;
      for (const block of document.querySelectorAll("#allrecords .t396")) {
        const record = block.closest(".t-rec")?.id.replace("rec", "");
        if (record) window.t396_init?.(record);
      }
      markEmptyGiftButtons();
      for (const slider of document.querySelectorAll("#allrecords .t-slds")) showSlide(slider, 0);
      if (tabs) showTab(tabs, tabs.active);
      // карусели создаются скриптом с размытыми заглушками: подставляем настоящие картинки
      reveal();
      setTimeout(reveal, 1500);
      for (const lib of libs.filter(isAnimation)) {
        if (left) return;
        const { script, done } = run(lib);
        animations.push(script);
        await done;
      }
    })().catch((error) => console.error(error));

    const root = document.getElementById("allrecords");
    const click = (event: Event) => {
      const target = event.target as HTMLElement;
      // аккордеон вопросов (блок t585)
      const header = target.closest(".t585__header");
      if (header) {
        const content = header.parentElement?.querySelector<HTMLElement>(".t585__content");
        if (content) {
          const open = content.style.display !== "block";
          content.style.display = open ? "block" : "none";
          header.classList.toggle("t585__opened", open);
        }
      }
      if (target.closest("[data-lv-favorite]")) heart.current();
      const arrow = target.closest(".t-slds__arrow_wrapper");
      const slider = arrow?.closest(".t-slds");
      if (arrow && slider) showSlide(slider, Number(slider.getAttribute("data-lv-slide") ?? 0) + (arrow.matches('[data-slide-direction="left"], .t-slds__arrow_wrapper-left') ? -1 : 1));
      const button = target.closest('[data-elem-type="button"]');
      const menu = button?.closest(".t-rec");
      if (tabs && button && menu && tabs.menus.includes(menu.id)) {
        event.preventDefault();
        showTab(tabs, [...menu.querySelectorAll('[data-elem-type="button"]')].indexOf(button));
      }
    };
    // Формы Tilda слали данные в Tilda; у нас их пока принимать некому.
    // Только они: внутри тех же блоков стоят наши формы покупки.
    const submit = (event: Event) => {
      if ((event.target as HTMLElement).hasAttribute("data-lv-form")) event.preventDefault();
    };
    root?.addEventListener("click", click);
    root?.addEventListener("submit", submit);
    return () => {
      left = true;
      for (const script of animations) script.remove();
      root?.removeEventListener("click", click);
      root?.removeEventListener("submit", submit);
    };
  }, [libs, tabs]);
  return null;
}
