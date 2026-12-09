// Играет действия страницы на GreenSock: дорожки секций (по появлению или по прокрутке),
// щелчки и наведение. В редакторе ничего само не запускается: он ставит нужный момент.
import { eases, sorted, states, triggerOf } from "@/lib/builder/timeline";
import type { Action, Mask, Pose, Trigger } from "@/lib/builder/types";

/** Что редактор просит показать: какую секцию, какую её дорожку и в какой момент. */
export type Show = { editing: boolean; section: string; trigger: Trigger; time: number };

type Own = { actions?: Action[]; mask?: Mask; rotate?: number };
type Data = { w: (Own | 0)[]; by?: string; stagger?: boolean };
type Acted = { element: HTMLElement; targets: HTMLElement[]; actions: Action[]; mask: Mask; rotate: number; shade: string; each: object | number; delay: number };

type Gsap = typeof import("gsap").gsap;
type Timeline = ReturnType<Gsap["timeline"]>;
/** Повторяющееся действие: живёт отдельно от дорожки, потому что конца у него нет. */
type Loop = { start: () => void; stop: () => void };

const GHOST = 0.18; // в редакторе спрятанное видно бледно, чтобы его можно было взять

const clip = (mask: Mask, crop: number) => {
  const c = Math.min(Math.max(crop, 0), 100);
  if (mask === "circle") return `circle(${(100 - c) * 0.72}% at 50% 50%)`;
  if (mask === "window") return `inset(${c / 2}% ${c / 2}% ${c / 2}% ${c / 2}% round 16px)`;
  if (mask === "bottom") return `inset(${c}% 0% 0% 0%)`;
  return `inset(0% ${c}% 0% 0%)`;
};

/** alive — не ушли ли со страницы, пока грузился GreenSock: тогда не начинаем. */
export async function startTimelines(page: HTMLElement, alive: () => boolean) {
  const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
  if (!alive()) return;
  gsap.registerPlugin(ScrollTrigger);

  // редактор мог сказать, что показывать, ещё до того, как мы загрузились
  const asked = document.documentElement.dataset.lvMotion;
  let show: Show = asked ? (JSON.parse(asked) as Show) : { editing: new URLSearchParams(location.search).get("edit") === "1", section: "", trigger: "main", time: 0 };
  let context: ReturnType<Gsap["context"]> | undefined;
  let listeners: (() => void)[] = [];
  // дорожки редактора: чтобы двигать ползунок без пересборки
  let seekable: { section: string; trigger: Trigger; timeline: Timeline; home: number }[] = [];

  const width = () => (page.clientWidth < 640 ? 2 : page.clientWidth < 1024 ? 1 : 0);

  function read(element: HTMLElement, level: number): Acted | null {
    const data = JSON.parse(element.dataset.act!) as Data;
    const own = (key: keyof Own) => {
      for (let i = level; i >= 0; i--) {
        const value = (data.w[i] || {})[key];
        if (value !== undefined) return value;
      }
    };
    const actions = own("actions") as Action[] | undefined;
    if (!actions?.length) return null;
    const words = data.by ? [...element.querySelectorAll<HTMLElement>(".lv-w")] : [];
    const kids = data.stagger && !words.length && element.dataset.kind !== "text" && element.children.length > 1;
    const card = data.stagger && element.parentElement?.dataset.kind === "repeat";
    const targets = words.length ? words : kids && !card ? ([...element.children] as HTMLElement[]) : [element];
    return {
      element,
      targets,
      actions: sorted(actions),
      mask: (own("mask") as Mask) ?? "left",
      rotate: (own("rotate") as number) ?? 0,
      // тень картинки живёт в том же свойстве, что и размытие: запоминаем, чтобы не стереть
      shade: /drop-shadow\(.*\)$/.exec(getComputedStyle(targets[0]).filter)?.[0] ?? "",
      each: words.length ? { amount: 0.6 } : targets.length > 1 ? 0.15 : 0,
      delay: card ? [...element.parentElement!.children].indexOf(element) * 0.15 : 0,
    };
  }

  /** Свойства позы так, как их понимает GreenSock. */
  function css(pose: Pose, names: string[], acted: Acted) {
    const vars: Record<string, string | number> = {};
    for (const name of names as (keyof Pose)[]) {
      const value = pose[name];
      if (value === undefined) continue;
      if (name === "x") vars.x = (Number(value) / 100) * page.clientWidth;
      else if (name === "y") vars.y = (Number(value) / 100) * innerHeight;
      else if (name === "scale") vars.scale = Number(value);
      else if (name === "rotate") vars.rotation = acted.rotate + Number(value);
      else if (name === "opacity") {
        if (show.editing) vars.opacity = Math.max(Number(value), GHOST);
        else vars.autoAlpha = Number(value);
      } else if (name === "blur") vars.filter = `blur(${Number(value)}px) ${acted.shade}`.trim();
      else if (name === "crop") vars.clipPath = show.editing && Number(value) >= 100 ? clip(acted.mask, 0) : clip(acted.mask, Number(value));
      else vars[name === "color" ? "color" : "backgroundColor"] = String(value);
      // спрятанное шторкой в редакторе тоже должно быть видно
      if (name === "crop" && show.editing && Number(value) >= 100) vars.opacity = GHOST;
      if (name === "crop" && show.editing && Number(value) < 100) vars.opacity ??= pose.opacity === undefined ? 1 : Math.max(pose.opacity, GHOST);
    }
    return vars;
  }

  const named = (action: Action) => [...new Set([...Object.keys(action.from ?? {}), ...Object.keys(action.to ?? {})])];

  /** Без конца идёт отдельно от дорожки; остановленное возвращается к началу. */
  function repeating(action: Action, acted: Acted, from: object, home: object, to: object): Loop {
    const cycle = { repeat: -1, yoyo: action.repeat === "yoyo" };
    const each = typeof acted.each === "number" ? { each: acted.each } : acted.each;
    const tween = gsap.fromTo(acted.targets, from, {
      ...to,
      duration: action.long,
      ease: eases[action.ease ?? "out"]?.[1] ?? "power3.out",
      delay: action.at + acted.delay,
      immediateRender: false,
      paused: true,
      // у слов и вложенных повторяется каждый сам: получается волна
      ...(acted.targets.length > 1 ? { stagger: { ...each, ...cycle } } : cycle),
    });
    let back: ReturnType<Gsap["to"]> | undefined;
    return {
      start: () => {
        back?.kill();
        tween.restart(true);
      },
      stop: () => {
        tween.pause();
        back = gsap.to(acted.targets, { ...home, duration: 0.3 });
      },
    };
  }

  /**
   * Ставит действия элемента на дорожку: сразу показывает начало и добавляет переходы.
   * loops — куда складывать повторяющиеся; без него они проходят по дорожке один раз.
   */
  function put(timeline: Timeline, acted: Acted, trigger: Trigger, loops?: Loop[]) {
    const started = new Set<string>();
    // что меняет сама дорожка, она и вернёт назад
    const kept = new Set(acted.actions.filter((a) => triggerOf(a) === trigger && !a.repeat).flatMap(named));
    acted.actions.forEach((action, index) => {
      if (triggerOf(action) !== trigger) return;
      const names = named(action);
      if (!names.length) return;
      const state = states(acted.actions, index);
      // цвет «как обычно» берём с самого элемента
      const look = getComputedStyle(acted.targets[0]);
      const fill = (pose: Pose): Pose => ({ ...pose, color: pose.color ?? look.color, background: pose.background ?? look.backgroundColor });
      const from = css(fill(state.from), names, acted);
      const to = css(fill(state.to), names, acted);
      const start = Object.keys(action.from ?? {}).filter((name) => !started.has(name));
      if (start.length) gsap.set(acted.targets, css(state.from, start, acted));
      names.forEach((name) => started.add(name));
      if (loops && action.repeat) {
        loops.push(repeating(action, acted, from, css(state.from, names.filter((name) => !kept.has(name)), acted), to));
        return;
      }
      const vars = { ...to, duration: action.long, ease: eases[action.ease ?? "out"]?.[1] ?? "power3.out", stagger: acted.each, immediateRender: false };
      // по щелчку и под мышью начинаем с того, что есть сейчас, если «было» не задано
      if (trigger !== "main" && !action.from) timeline.to(acted.targets, vars, action.at + acted.delay);
      else timeline.fromTo(acted.targets, from, vars, action.at + acted.delay);
    });
  }

  /** Ближайший элемент с таким id: в карточке списка — свой, иначе любой выше. */
  const near = (element: HTMLElement, id: string) => {
    const selector = `[data-n="${CSS.escape(id)}"]`;
    for (let at: HTMLElement | null = element; at; at = at.parentElement) {
      const found = at.matches(selector) ? at : at.querySelector<HTMLElement>(selector);
      if (found) return found;
    }
    return element;
  };

  /** Секция элемента: самый верхний узел над ним. */
  const topOf = (element: HTMLElement) => {
    let top = element;
    for (let at = element.parentElement?.closest<HTMLElement>("[data-n]"); at; at = at.parentElement?.closest<HTMLElement>("[data-n]")) top = at;
    return top.dataset.n!;
  };

  function build() {
    listeners.forEach((stop) => stop());
    listeners = [];
    seekable = [];
    context?.revert();
    const level = width();
    // «уменьшить движение»: замирающие сцены без хода не прочитать, остальное стоит
    const still = !show.editing && matchMedia("(prefers-reduced-motion: reduce)").matches;

    context = gsap.context(() => {
      const elements = [...page.querySelectorAll<HTMLElement>("[data-act]")];
      const acted = elements.flatMap((element) => read(element, level) ?? []);
      const sections = new Map<HTMLElement, Acted[]>();
      for (const item of acted) {
        const section = item.element.closest<HTMLElement>("[data-timeline]");
        if (section) sections.set(section, [...(sections.get(section) ?? []), item]);
      }

      for (const [section, items] of sections) {
        const mode = section.dataset.timeline!;
        const length = Number(section.dataset.length) || 1;
        if (still && mode !== "pin") continue;
        const timeline = gsap.timeline({ paused: true });
        const loops: Loop[] = [];
        // повторять есть что только там, где идёт время: при прокрутке им управляет посетитель
        items.forEach((item) => put(timeline, item, "main", mode === "view" && !show.editing ? loops : undefined));
        timeline.set({}, {}, Math.max(length, timeline.duration()));
        if (show.editing) {
          seekable.push({ section: section.dataset.n!, trigger: "main", timeline, home: mode === "pin" ? 0 : timeline.duration() });
        } else if (mode === "view") {
          // первый экран уже на виду и прокрутки не дождётся, поэтому смотрим на видимость
          const seen = new IntersectionObserver(
            ([entry]) => {
              if (!entry.isIntersecting) return;
              seen.disconnect();
              timeline.play();
              loops.forEach((loop) => loop.start());
            },
            { rootMargin: "0px 0px -15% 0px" },
          );
          seen.observe(section);
          listeners.push(() => seen.disconnect());
        } else {
          // первый экран уже наверху и снизу не въедет: у него движение идёт, пока его уводят вверх
          const first = mode === "scroll" && section.getBoundingClientRect().top + scrollY < innerHeight * 0.5;
          ScrollTrigger.create({
            trigger: mode === "pin" ? section.parentElement : section,
            start: mode === "pin" ? "top top" : first ? 0 : "clamp(top 90%)",
            end: mode === "pin" ? "bottom bottom" : first ? () => `+=${Math.round(section.offsetHeight * 0.6)}` : "clamp(top 20%)",
            scrub: 0.3,
            animation: timeline,
          });
        }
      }

      for (const trigger of ["click", "hover"] as const) {
        // всё, что запускается одним источником, — одна дорожка
        const sources = new Map<HTMLElement, Acted[]>();
        for (const item of acted) {
          for (const id of new Set(item.actions.filter((a) => triggerOf(a) === trigger).map((a) => a.source ?? ""))) {
            const source = id ? near(item.element, id) : item.element;
            const own = { ...item, actions: item.actions.filter((a) => triggerOf(a) === trigger && (a.source ?? "") === id) };
            sources.set(source, [...(sources.get(source) ?? []), own]);
          }
        }
        for (const [source, items] of sources) {
          const section = topOf(source);
          if (show.editing) {
            // в редакторе чужие щелчки и наведения не мешают: показываем только выбранную дорожку
            if (show.trigger !== trigger || show.section !== section) continue;
          }
          const timeline = gsap.timeline({ paused: true });
          const loops: Loop[] = [];
          items.forEach((item) => put(timeline, item, trigger, show.editing || still ? undefined : loops));
          if (show.editing) {
            seekable.push({ section, trigger, timeline, home: 0 });
            continue;
          }
          const play = (forward: boolean) => {
            if (still) timeline.progress(forward ? 1 : 0).pause();
            else if (forward) timeline.play();
            else timeline.reverse();
            loops.forEach((loop) => (forward ? loop.start() : loop.stop()));
          };
          let on = false;
          const events: [string, (event: Event) => void][] =
            trigger === "click"
              ? [
                  ["click", () => play((on = !on))],
                  ["keydown", (event) => (event as KeyboardEvent).key === "Enter" && play((on = !on))],
                ]
              : [
                  ["pointerenter", () => play(true)],
                  ["pointerleave", () => play(false)],
                  ["focusin", () => play(true)],
                  ["focusout", () => play(false)],
                ];
          if (trigger === "click") {
            source.style.cursor = "pointer";
            if (!source.matches("a,button")) source.tabIndex = 0;
          }
          for (const [name, listener] of events) {
            source.addEventListener(name, listener);
            listeners.push(() => source.removeEventListener(name, listener));
          }
        }
      }
      seek();
    }, page);
    page.setAttribute("data-ready", "");
  }

  function seek() {
    for (const { section, trigger, timeline, home } of seekable) {
      const chosen = section === show.section && trigger === show.trigger;
      timeline.seek(chosen ? Math.min(show.time, timeline.duration()) : home, false);
    }
  }

  let queued = 0;
  const later = () => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(build);
  };

  const ask = (event: Event) => {
    const next = (event as CustomEvent<Show>).detail;
    const rebuild = next.editing !== show.editing || next.trigger !== show.trigger || (next.trigger !== "main" && next.section !== show.section);
    show = next;
    if (rebuild) later();
    else seek();
  };
  addEventListener("lv-motion", ask);

  // после правки в редакторе страница перерисовывается на месте
  const redraw = new MutationObserver((changes) => {
    if (changes.every((change) => (change.target as Element).closest?.(".lv-edit,.lv-help,.lv-paint,.lv-line,.lv-tag,.lv-pose"))) return;
    later();
  });
  redraw.observe(page, { subtree: true, childList: true, characterData: true, attributeFilter: ["data-act", "data-timeline", "data-length"] });
  let level = width();
  const resized = new ResizeObserver(() => {
    const next = width();
    if (next !== level) ((level = next), later());
    else ScrollTrigger.refresh();
  });
  resized.observe(page);

  build();
  return () => {
    cancelAnimationFrame(queued);
    removeEventListener("lv-motion", ask);
    redraw.disconnect();
    resized.disconnect();
    listeners.forEach((stop) => stop());
    context?.revert();
    page.removeAttribute("data-ready");
  };
}
