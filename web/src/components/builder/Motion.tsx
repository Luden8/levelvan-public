"use client";

// Запускает движение на странице: отмечает, до чего долистали (data-seen), считает положение
// при прокрутке (--lv-p) и где прилипать высоким блокам (--lv-top); эффекты — lib/builder/motion.ts.
// Действия (data-act) играет GreenSock, он подгружается только там, где они есть (timelines.ts).
import { useEffect } from "react";

export function Motion() {
  useEffect(() => {
    const root = document.documentElement;
    const seen = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          target.setAttribute("data-seen", "");
          seen.unobserve(target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );

    let scrolled: HTMLElement[] = [];
    let stuck: HTMLElement[] = [];
    let tick = 0;
    const place = () => {
      tick = 0;
      for (const element of scrolled) {
        // offsetTop не учитывает сдвиги эффектов, иначе элемент гнался бы сам за собой
        let top = -scrollY;
        for (let at: HTMLElement | null = element; at; at = at.offsetParent as HTMLElement | null) top += at.offsetTop;
        const progress = (innerHeight / 2 - top - element.offsetHeight / 2) / ((innerHeight + element.offsetHeight) / 2);
        element.style.setProperty("--lv-p", Math.max(-1, Math.min(progress, 1)).toFixed(3));
      }
      for (const element of stuck) {
        // выше экрана — прилипает, только когда долистан до низа, иначе низ не увидеть
        const stack = parseFloat(getComputedStyle(element).getPropertyValue("--lv-stack")) || 0;
        element.style.setProperty("--lv-top", `${Math.min(0, innerHeight - element.offsetHeight - stack)}px`);
      }
    };
    const later = () => void (tick ||= requestAnimationFrame(place));

    const collect = () => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-motion]")];
      all.filter((element) => !element.hasAttribute("data-seen")).forEach((element) => seen.observe(element));
      scrolled = all.filter((element) => element.dataset.motion!.includes('"scroll"'));
      timelines();
      stuck = [...document.querySelectorAll<HTMLElement>("[data-sticky]")];
      later();
    };
    // действия: подключаем GreenSock, как только на странице есть что играть
    let stop: (() => void) | undefined;
    let loading = false;
    let gone = false;
    function timelines() {
      const page = document.querySelector<HTMLElement>("[data-lv-page]");
      if (loading || !page?.querySelector("[data-act]")) return;
      loading = true;
      import("./timelines")
        .then(({ startTimelines }) => startTimelines(page, () => !gone))
        .then((cleanup) => (stop = cleanup));
    }
    // в редакторе переключили «Просмотр»: появления должны проиграться заново
    const mode = new MutationObserver(() => {
      seen.disconnect();
      document.querySelectorAll("[data-seen]").forEach((element) => element.removeAttribute("data-seen"));
      collect();
    });
    mode.observe(root, { attributeFilter: ["data-lv-picking"] });
    // после перерисовки появляются новые элементы
    const redraw = new MutationObserver(collect);
    redraw.observe(document.body, { subtree: true, childList: true, attributeFilter: ["data-motion", "data-act"] });

    addEventListener("scroll", later, { capture: true, passive: true });
    addEventListener("resize", later);
    collect();
    return () => {
      cancelAnimationFrame(tick);
      gone = true;
      stop?.();
      seen.disconnect();
      mode.disconnect();
      redraw.disconnect();
      removeEventListener("scroll", later, { capture: true });
      removeEventListener("resize", later);
    };
  }, []);
  return null;
}
