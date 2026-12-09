"use client";

// Живёт внутри предпросмотра: щелчок выделяет, перетаскивание двигает, двойной щелчок правит текст.
// Сама страницу не меняет, а сообщает редактору; тот сохраняет и просит перерисовать.
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { dropAt, isFree, nextNode, nodeParent, outer, type Drop } from "./drop";
import { boardOfItem, createOverlay, overlayCss } from "./overlay";
import { paint, paintCss, read } from "./paint";
import { serialize } from "@/lib/builder/rich";

const css = `html[data-lv-picking] body>:is(header,footer,aside),html[data-lv-picking] body>div:has(+aside){display:none!important}
[data-lv-hover]{outline:2px dashed #6256f5!important;outline-offset:-2px}
[data-lv-picking] [data-n]{cursor:pointer}[data-lv-picking] iframe{pointer-events:none}
[data-lv-dragging],[data-lv-dragging] [data-n]{cursor:grabbing!important;user-select:none}
.lv-line{position:fixed;z-index:1000;pointer-events:none;border-radius:2px;background:#6256f5}
.lv-line.lv-area{background:rgb(98 86 245/.18);outline:2px solid #6256f5}
.lv-tag{position:fixed;z-index:1001;pointer-events:none;max-width:260px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:4px 10px;border-radius:6px;background:#111;color:#fff;font:12px system-ui,sans-serif}
.lv-add{position:absolute;z-index:999;display:none;translate:-50% -50%;padding:6px 14px;border:0;border-radius:20px;background:#6256f5;color:#fff;font:600 13px system-ui,sans-serif;white-space:nowrap;box-shadow:0 2px 10px rgb(0 0 0/.25);cursor:pointer}
.lv-edit{position:absolute;z-index:1002;box-sizing:border-box;margin:0;outline:2px solid #6256f5;outline-offset:1px;white-space:pre-wrap;overflow-wrap:anywhere;cursor:text}
.lv-pose{position:fixed;display:none;z-index:998;box-sizing:border-box;outline:2px solid #6256f5;outline-offset:2px;cursor:move}
.lv-ghost{position:fixed;display:none;z-index:997;box-sizing:border-box;outline:2px dashed #6256f5;pointer-events:none}
.lv-pose b,.lv-ghost b{position:absolute;left:-2px;bottom:100%;margin-bottom:4px;padding:2px 7px;border-radius:5px;background:#6256f5;color:#fff;font:600 12px system-ui,sans-serif;white-space:nowrap}
.lv-ghost b{top:100%;bottom:auto;margin:4px 0 0;background:#fff;color:#5046e5;box-shadow:0 0 0 1px #6256f5}
.lv-pose i{position:absolute;width:14px;height:14px;border:2px solid #6256f5;background:#fff;box-sizing:border-box}
.lv-pose i[data-pose=scale]{right:-9px;bottom:-9px;cursor:nwse-resize}
.lv-pose i[data-pose=rotate]{left:calc(50% - 7px);top:-30px;border-radius:50%;cursor:grab}
.lv-pose i[data-pose=rotate]::after{content:"";position:absolute;left:4px;top:12px;width:2px;height:16px;background:#6256f5}
.lv-help{position:absolute;z-index:1002;max-width:340px;padding:6px 10px;border-radius:6px;background:#111;color:#fff;font:12px/1.4 system-ui,sans-serif}`;

/** Свойства, с которыми поле правки выглядит как сам текст. */
const copied = ["font", "color", "textAlign", "letterSpacing", "textTransform", "padding", "border", "borderRadius", "backgroundColor", "backgroundImage"] as const;

type Press = { x: number; y: number; element: HTMLElement };
type Drag = Press & { free: boolean; drop: Drop | null; at: { x: number; y: number }; timer: number; line: HTMLElement; tag: HTMLElement };

export function Picker() {
  const router = useRouter();
  useEffect(() => {
    let on = true;
    let locked = false;
    let selected = "";
    let name = "";
    let press: Press | null = null;
    let drag: Drag | null = null;
    let dragged = false;
    let target: HTMLElement | null = null; // на чём дважды щёлкнули
    let editor: { field: HTMLElement; bar?: HTMLElement; done: (save: boolean) => void } | null = null;

    type Ghost = { x: number; y: number; scale: number; rotate: number; label: string };
    let moment = { id: "", trigger: "main", time: 0, record: "", label: "", ghost: null as Ghost | null, playing: false }; // что показывает дорожка редактора

    // Выделение — правило CSS, а не пометка на элементе: оно переживает перерисовку.
    const style = document.createElement("style");
    const selection = document.createElement("style");
    const preview = document.createElement("style");
    style.textContent = css + overlayCss + paintCss;
    document.head.append(style, selection, preview);
    // анимации играет отдельный модуль страницы: говорим ему, какой момент показать
    const showTime = () => {
      const detail = { editing: on, section: moment.id, trigger: moment.trigger, time: moment.time };
      document.documentElement.dataset.lvMotion = JSON.stringify(detail);
      dispatchEvent(new CustomEvent("lv-motion", { detail }));
    };
    document.documentElement.setAttribute("data-lv-picking", "");

    const tell = (type: string, data?: object) => parent.postMessage({ type, ...data }, location.origin);

    // ---- движение: пока редактируют, всё стоит; показываем разок по просьбе и после изменения
    let playing = 0;
    const stopPlay = () => {
      clearTimeout(playing);
      playing = 0;
      document.querySelectorAll("[data-play]").forEach((element) => {
        element.removeAttribute("data-play");
        element.removeAttribute("data-seen");
      });
    };
    const play = (targets: Element[]) => {
      stopPlay();
      if (!on || !targets.length) return;
      void document.body.offsetWidth; // иначе браузер не начнёт заново
      for (const element of targets) {
        element.setAttribute("data-play", "");
        element.setAttribute("data-seen", "");
      }
      playing = window.setTimeout(stopPlay, 4000);
    };
    const changed = new MutationObserver((changes) => {
      const elements = changes.map((change) => change.target as Element).filter((element) => element.hasAttribute("data-motion"));
      if (elements.length) play(elements);
    });
    changed.observe(document.body, { subtree: true, attributeFilter: ["data-motion"] });
    const overlay = createOverlay(
      tell,
      () => {
        const element = on && !editor && selected ? document.querySelector(`[data-n="${selected}"]`) : null;
        // пока настраивают край полоски, сетка ни при чём
        return moment.record ? null : element;
      },
      (css) => {
        preview.textContent = css;
        whenRedrawn(() => (preview.textContent = ""));
      },
    );
    const select = (id: string, also: string[] = []) => {
      selected = /^n\d+$/.test(id) ? id : "";
      const all = [selected, ...also].filter((one) => /^n\d+$/.test(one));
      selection.textContent = all.length ? `${all.map((one) => `[data-n="${one}"]`).join(",")}{outline:2px solid #6256f5!important;outline-offset:-1px}` : "";
    };

    // ---- вид «в начале» и «в конце»: двигать, растягивать и крутить прямо на странице
    const pose = document.createElement("div");
    pose.className = "lv-pose";
    pose.innerHTML = '<b></b><i data-pose="rotate" title="Повернуть"></i><i data-pose="scale" title="Растянуть"></i>';
    const ghost = document.createElement("div");
    ghost.className = "lv-ghost";
    ghost.innerHTML = "<b></b>";
    document.body.append(ghost, pose);
    // подпись меняем, только когда она другая: за страницей следят наблюдатели
    const caption = (box: Element, text: string) => {
      const tag = box.querySelector("b")!;
      if (tag.textContent !== text) tag.textContent = text;
    };
    let posing: { kind: "move" | "scale" | "rotate"; id: string; x: number; y: number; cx: number; cy: number; dx: number; dy: number; scale: number; rotate: number } | null = null;
    const recorded = () => (on && moment.record ? document.querySelector<HTMLElement>(`[data-n="${moment.record}"]`) : null);
    const frame = () => {
      const element = recorded();
      const box = element?.getBoundingClientRect();
      pose.style.cssText = box ? `display:block;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px` : "display:none";
      caption(pose, moment.label);
      const other = box && !posing ? moment.ghost : null;
      if (!other) return void (ghost.style.cssText = "display:none");
      const page = document.querySelector("[data-lv-page]")?.clientWidth || innerWidth;
      const w = (element!.offsetWidth || box!.width) * other.scale;
      const h = (element!.offsetHeight || box!.height) * other.scale;
      const x = box!.left + box!.width / 2 + (other.x / 100) * page - w / 2;
      const y = box!.top + box!.height / 2 + (other.y / 100) * innerHeight - h / 2;
      ghost.style.cssText = `display:block;left:${x}px;top:${y}px;width:${w}px;height:${h}px;rotate:${other.rotate}deg`;
      caption(ghost, other.label);
    };

    // ---- «Проверить»: подъезжаем к секции и сами её пролистываем, пока человек не вмешается
    let demoTimer = 0;
    let demoFrame = 0;
    const stopDemo = () => {
      clearTimeout(demoTimer);
      cancelAnimationFrame(demoFrame);
    };
    const demo = (id: string) => {
      stopDemo();
      // ждём, пока уйдут панели редактора и анимации соберутся заново
      demoTimer = window.setTimeout(() => {
        const section = document.querySelector<HTMLElement>(`[data-n="${CSS.escape(id)}"]`);
        if (!section) return;
        const mode = section.dataset.timeline;
        const box = (mode === "pin" ? section.parentElement! : section).getBoundingClientRect();
        const top = box.top + scrollY;
        const end = document.documentElement.scrollHeight - innerHeight;
        const within = (y: number) => Math.min(Math.max(y, 0), end);
        const stuck = mode !== "pin" && (section.hasAttribute("data-sticky") || !!section.querySelector("[data-sticky]"));
        const [from, to] = (
          stuck
            ? [top - innerHeight * 0.3, top + box.height]
            : mode === "pin"
            ? [top, top + box.height - innerHeight]
            : mode !== "scroll"
              ? [top - innerHeight, top]
              : top < innerHeight * 0.5
                ? [0, box.height * 0.6]
                : [top - innerHeight * 0.9, top - innerHeight * 0.2]
        ).map(within);
        const lasts = mode === "pin" ? Math.max(3, Number(section.dataset.length) * 1.5) : stuck || mode === "scroll" ? 3 : 0.9;
        scrollTo({ top: from, behavior: "instant" });
        demoTimer = window.setTimeout(() => {
          const start = performance.now();
          const step = (now: number) => {
            const share = Math.min((now - start) / (lasts * 1000), 1);
            scrollTo({ top: from + (to - from) * share, behavior: "instant" });
            if (share < 1) demoFrame = requestAnimationFrame(step);
          };
          demoFrame = requestAnimationFrame(step);
        }, 500);
      }, 500);
    };
    const poseStart = (event: MouseEvent) => {
      const element = recorded();
      if (!element || locked) return false;
      const handle = pose.contains(event.target as globalThis.Node) ? (event.target as HTMLElement).dataset.pose : undefined;
      if (!pose.contains(event.target as globalThis.Node) && !element.contains(event.target as globalThis.Node)) return false;
      const box = element.getBoundingClientRect();
      posing = { kind: (handle as "scale" | "rotate") ?? "move", id: moment.record, x: event.clientX, y: event.clientY, cx: box.left + box.width / 2, cy: box.top + box.height / 2, dx: 0, dy: 0, scale: 1, rotate: 0 };
      return true;
    };
    const poseMove = (event: MouseEvent) => {
      if (!posing) return;
      const { kind, x, y, cx, cy } = posing;
      if (kind === "move") ((posing.dx = event.clientX - x), (posing.dy = event.clientY - y));
      if (kind === "scale") posing.scale = Math.hypot(event.clientX - cx, event.clientY - cy) / Math.max(8, Math.hypot(x - cx, y - cy));
      if (kind === "rotate") {
        const turn = ((Math.atan2(event.clientY - cy, event.clientX - cx) - Math.atan2(y - cy, x - cx)) * 180) / Math.PI;
        const near = ((((turn + 180) % 360) + 360) % 360) - 180;
        posing.rotate = event.shiftKey ? Math.round(near / 15) * 15 : Math.round(near);
      }
      preview.textContent = `[data-n="${posing.id}"]{translate:${posing.dx}px ${posing.dy}px!important;scale:${posing.scale}!important;rotate:${posing.rotate}deg!important}`;
      frame();
    };
    const poseEnd = (apply: boolean) => {
      if (!posing) return;
      const { id, dx, dy, scale, rotate } = posing;
      posing = null;
      if (!apply || (!dx && !dy && scale === 1 && !rotate)) return void (preview.textContent = "");
      const page = document.querySelector("[data-lv-page]")?.clientWidth || innerWidth;
      tell("lv-pose", { id, x: (dx / page) * 100, y: (dy / innerHeight) * 100, scale, rotate });
      // убираем набросок, когда страница получила новое и анимация пересобралась
      whenRedrawn(() => requestAnimationFrame(() => requestAnimationFrame(() => (preview.textContent = ""))));
    };
    const hover = (element: Element | null | undefined) => {
      document.querySelectorAll("[data-lv-hover]").forEach((el) => el.removeAttribute("data-lv-hover"));
      element?.setAttribute("data-lv-hover", "");
    };
    const at = (event: Event) => (event.target as Element).closest?.<HTMLElement>("[data-n]");
    const add = (className: string) => {
      const element = document.createElement("div");
      element.className = className;
      document.body.append(element);
      return element;
    };

    /** Показывает изменение, пока сервер не прислал новую страницу. */
    const whenRedrawn = (clean: () => void) => {
      const observer = new MutationObserver((changes) => {
        if (changes.every((c) => (c.target as Element).closest?.(".lv-edit,.lv-help,.lv-paint,.lv-line,.lv-tag,.lv-pose,.lv-ghost"))) return;
        done();
      });
      const done = () => {
        observer.disconnect();
        clearTimeout(timer);
        clean();
      };
      const timer = setTimeout(done, 5000);
      observer.observe(document.querySelector("main") ?? document.body, { subtree: true, childList: true, characterData: true, attributeFilter: ["data-act"] });
    };

    /** Сколько прокрутки элемент простоял бы один: насколько то, что рядом, выше него. */
    const room = (element: HTMLElement) => {
      const holder = element.parentElement;
      if (!holder) return 0;
      // растянутый по высоте ряда меряем своей высотой
      const before = element.style.alignSelf;
      element.style.alignSelf = "start";
      const left = holder.getBoundingClientRect().bottom - parseFloat(getComputedStyle(holder).paddingBottom) - element.getBoundingClientRect().bottom;
      element.style.alignSelf = before;
      return Math.round(left);
    };

    // ---- меню у блока рисует редактор: сообщаем ему, где сейчас выделенное
    let chosen: Element | null = null; // по какой из карточек списка щёлкнули
    let reported = "";
    let tick = 0;
    const report = () => {
      tick = requestAnimationFrame(report);
      if (!posing) frame();
      if (playing) return; // меню не должно ездить вслед за элементом
      let element: Element | null = null;
      if (on && selected && !editor && !drag && !overlay.busy) {
        element = chosen?.isConnected && chosen.getAttribute("data-n") === selected ? chosen : document.querySelector(`[data-n="${selected}"]`);
      }
      const box = element?.getBoundingClientRect();
      const look = element && getComputedStyle(element);
      const rect =
        look && box && (box.width || box.height)
          ? { id: selected, x: Math.round(box.left), y: Math.round(box.top), w: Math.round(box.width), h: Math.round(box.height), fontSize: parseFloat(look.fontSize), color: look.color, background: look.backgroundColor }
          : null;
      const next = JSON.stringify(rect);
      if (next === reported) return;
      reported = next;
      tell("lv-rect", { rect: rect && { ...rect, room: room(element as HTMLElement) } });
    };

    // ---- «+ секция» на границе секции под мышью
    const plus = add("lv-add");
    plus.textContent = "+ Добавить секцию";
    let before = "";
    const offer = (event: MouseEvent) => {
      if (event.target === plus) return;
      let section = on && !locked && !editor ? at(event) : null;
      while (section && nodeParent(section)) section = nodeParent(section);
      if (!section) return void (plus.style.display = "none");
      const box = section.getBoundingClientRect();
      // у самого верха страницы предлагаем поставить перед первой
      const above = !outer(section).previousElementSibling && event.clientY - box.top < 60;
      before = (above ? section : nextNode(section))?.getAttribute("data-n") ?? "";
      Object.assign(plus.style, { display: "block", left: `${box.left + box.width / 2 + scrollX}px`, top: `${(above ? Math.max(box.top, 16) : box.bottom) + scrollY}px` });
    };

    // ---- перетаскивание
    const startDrag = (from: Press, x: number, y: number) => {
      let element = from.element;
      // карточка списка — это шаблон: переносят весь список
      const up = nodeParent(element);
      if (up?.getAttribute("data-kind") === "repeat") element = up;
      const id = element.getAttribute("data-n")!;
      // на полотне элемент ездит по ячейкам, а не меняет порядок
      if (boardOfItem(element)) {
        select(id);
        tell("lv-picked", { id });
        overlay.startMove(element, from.x, from.y);
        overlay.move(x, y);
        press = null;
        return;
      }
      const tag = add("lv-tag");
      const free = isFree(element);
      tag.textContent = free ? "Двигаю" : `Переношу: ${id === selected && name ? name : element.textContent?.trim().slice(0, 40) || "элемент"}`;
      drag = { ...from, element, free, drop: null, at: { x, y }, line: add("lv-line"), tag, timer: window.setInterval(scroll, 30) };
      if (!free) preview.textContent = `[data-n="${id}"]{opacity:.35}`;
      document.documentElement.setAttribute("data-lv-dragging", "");
      hover(null);
    };
    const moveDrag = () => {
      if (!drag) return;
      const { x, y } = drag.at;
      drag.tag.style.cssText = `left:${x + 14}px;top:${y + 14}px`;
      if (drag.free) {
        preview.textContent = `[data-n="${drag.element.getAttribute("data-n")}"]{translate:${x - drag.x}px ${y - drag.y}px}`;
        return;
      }
      drag.drop = dropAt(drag.element, x, y);
      const line = drag.drop?.line;
      drag.line.className = `lv-line${line && line.h > 4 && line.w > 4 ? " lv-area" : ""}`;
      drag.line.style.cssText = line ? `left:${line.x}px;top:${line.y}px;width:${line.w}px;height:${line.h}px` : "display:none";
    };
    // у края окна страница едет сама, иначе секцию далеко не унести
    function scroll() {
      if (!drag) return;
      const step = drag.at.y < 60 ? -14 : drag.at.y > innerHeight - 90 ? 14 : 0;
      if (!step) return;
      scrollBy({ top: step, behavior: "instant" });
      if (drag.free) drag.y -= step;
      moveDrag();
    }
    const endDrag = (apply: boolean) => {
      if (!drag) return;
      const { element, free, drop, line, tag, timer, at: end, x, y } = drag;
      drag = null;
      clearInterval(timer);
      line.remove();
      tag.remove();
      document.documentElement.removeAttribute("data-lv-dragging");
      const id = element.getAttribute("data-n")!;
      const moved = free ? Math.round(end.x - x) || Math.round(end.y - y) : drop;
      if (!apply || !moved) {
        preview.textContent = "";
        return;
      }
      select(id);
      tell("lv-picked", { id });
      if (free) tell("lv-nudge", { id, dx: Math.round(end.x - x), dy: Math.round(end.y - y) });
      else tell("lv-move", { id, parent: drop!.parent, before: drop!.before });
      whenRedrawn(() => (preview.textContent = ""));
    };

    // ---- правка текста поверх самого текста: разметку React не трогаем
    const edit = (id: string, text: string, help: string) => {
      const element = target?.getAttribute("data-n") === id ? target : document.querySelector<HTMLElement>(`[data-n="${CSS.escape(id)}"]`);
      if (!element) return;
      editor?.done(true);
      stopPlay();
      element.scrollIntoView({ block: "nearest" });
      const box = element.getBoundingClientRect();
      const look = getComputedStyle(element);
      const field = add("lv-edit");
      field.contentEditable = "plaintext-only";
      for (const property of copied) field.style[property] = look[property];
      field.style.lineHeight = look.lineHeight;
      Object.assign(field.style, { left: `${box.left + scrollX}px`, top: `${box.top + scrollY}px`, width: `${Math.max(box.width, 80)}px`, minHeight: `${box.height}px` });
      // красить можно только тексты: у кнопки цвет задаётся целиком
      const palette = paint(field, text, look.getPropertyValue("--accent").trim() || "#ffc000", element.getAttribute("data-kind") === "text");
      const initial = serialize(read(field));
      if (palette) {
        const above = box.top - palette.bar.offsetHeight - 8;
        Object.assign(palette.bar.style, { left: `${Math.max(8, Math.min(box.left + scrollX, innerWidth - palette.bar.offsetWidth - 8))}px`, top: `${(above > 8 ? above : box.bottom + 56) + scrollY}px` });
      }
      const note = add("lv-help");
      note.textContent = help;
      const place = () => Object.assign(note.style, { left: `${Math.max(8, Math.min(box.left + scrollX, innerWidth - 350))}px`, top: `${field.getBoundingClientRect().bottom + scrollY + 8}px` });
      place();
      element.style.visibility = "hidden";
      const done = (save: boolean) => {
        if (editor?.field !== field) return;
        editor = null;
        const next = serialize(read(field)).replace(/\n+$/, "");
        note.remove();
        palette?.remove();
        const clean = () => {
          field.remove();
          element.style.visibility = "";
        };
        if (!save || next === initial) return clean();
        field.contentEditable = "false";
        tell("lv-text", { id, text: next });
        if (next.trim()) whenRedrawn(clean);
        else clean();
      };
      editor = { field, bar: palette?.bar, done };
      field.addEventListener("input", place);
      field.addEventListener("blur", () => setTimeout(() => !palette?.picking() && done(true)));
      field.addEventListener("keydown", (event) => {
        if (event.key === "Escape") done(false);
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          done(true);
        }
      });
      field.focus();
      getSelection()?.selectAllChildren(field);
    };

    // ---- мышь
    const inEditor = (event: Event) => !!editor && [editor.field, editor.bar].some((part) => part?.contains(event.target as globalThis.Node));
    const down = (event: MouseEvent) => {
      stopDemo();
      dragged = false;
      stopPlay();
      // нажатие на палитру не должно снимать выделение в тексте
      if (editor?.bar?.contains(event.target as globalThis.Node)) {
        if ((event.target as Element).tagName !== "INPUT") event.preventDefault();
        return;
      }
      if (!on || event.button !== 0 || inEditor(event)) return;
      event.preventDefault(); // иначе браузер выделяет текст и тащит картинки сам
      window.focus();
      if (event.target === plus || poseStart(event) || event.shiftKey) return;
      if (overlay.contains(event.target)) {
        if (!locked) overlay.down(event);
        return;
      }
      editor?.done(true);
      let element = at(event);
      if (!element || locked) return;
      // Внутри выделенного тащат выделенное. Кроме секции: её берут только за свободное
      // место, иначе вместо элемента уезжала бы вся секция.
      const chosen = selected ? element.closest<HTMLElement>(`[data-n="${selected}"]`) : null;
      if (chosen && nodeParent(chosen)) element = chosen;
      press = { x: event.clientX, y: event.clientY, element };
    };
    const move = (event: MouseEvent) => {
      if (posing) return poseMove(event);
      if (overlay.busy) {
        overlay.move(event.clientX, event.clientY);
        // у края окна страница едет сама
        if (event.clientY < 60 || event.clientY > innerHeight - 90) scrollBy({ top: event.clientY < 60 ? -12 : 12, behavior: "instant" });
      } else if (drag) {
        drag.at = { x: event.clientX, y: event.clientY };
        moveDrag();
      } else if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) {
        startDrag(press, event.clientX, event.clientY);
        moveDrag();
      } else if (on && !press) hover(at(event));
      if (!drag && !overlay.busy && !press) offer(event);
      else plus.style.display = "none";
    };
    const up = () => {
      press = null;
      if (posing) {
        dragged = true;
        return poseEnd(true);
      }
      if (overlay.busy) {
        dragged = true;
        overlay.up();
        return;
      }
      if (!drag) return;
      dragged = true;
      endDrag(true);
    };
    const out = () => {
      if (drag) return;
      hover(null);
      plus.style.display = "none";
    };
    const click = (event: Event) => {
      if (!on || inEditor(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (dragged) return void (dragged = false);
      if (overlay.contains(event.target) || pose.contains(event.target as globalThis.Node)) return;
      if (event.target === plus) {
        const box = plus.getBoundingClientRect();
        tell("lv-add", { before, x: Math.round(box.left + box.width / 2), y: Math.round(box.bottom) });
        return;
      }
      chosen = at(event) ?? null;
      const id = chosen?.getAttribute("data-n") ?? "";
      const more = (event as MouseEvent).shiftKey;
      // с Shift набирают несколько: что выделить, решает редактор
      if (!more) select(id);
      tell("lv-picked", { id, add: more });
    };
    const double = (event: Event) => {
      if (!on || locked || inEditor(event)) return;
      event.preventDefault();
      target = at(event) ?? null;
      if (target) tell("lv-edit-request", { id: target.getAttribute("data-n") });
    };
    const key = (event: KeyboardEvent) => {
      if ((event.key === "Delete" || event.key === "Backspace") && on && !locked && !editor && !drag && selected) {
        event.preventDefault();
        tell("lv-delete", { id: selected });
      }
      if (event.key === "Escape" && posing) poseEnd(false);
      if (event.key === "Escape" && overlay.busy) {
        dragged = true;
        overlay.cancel();
      }
      if (event.key === "Escape" && drag) {
        press = null;
        dragged = true;
        endDrag(false);
      }
    };
    const message = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== parent) return;
      const data = event.data ?? {};
      if (data.type === "lv-select") {
        if (selected !== String(data.id)) stopPlay();
        select(String(data.id), Array.isArray(data.also) ? data.also.map(String) : []);
        name = String(data.label ?? "");
        const show = () => document.querySelector(`[data-n="${selected}"]`)?.scrollIntoView({ block: "nearest" });
        // только что добавленного на странице ещё нет
        if (selected && !document.querySelector(`[data-n="${selected}"]`)) whenRedrawn(show);
        else if (selected) show();
      }
      if (data.type === "lv-mode") {
        on = !!data.on;
        stopDemo();
        selection.media = on ? "all" : "not all"; // посетитель рамок не видит
        document.documentElement.toggleAttribute("data-lv-picking", on);
        showTime();
        if (!on) {
          stopPlay();
          plus.style.display = "none";
          hover(null);
          editor?.done(true);
        }
      }
      if (data.type === "lv-time") {
        const record = String(data.record ?? "");
        moment = {
          id: String(data.id),
          trigger: String(data.trigger),
          time: Number(data.time) || 0,
          record: /^n\d+$/.test(record) ? record : "",
          label: String(data.label ?? ""),
          ghost: (data.ghost as Ghost | null) ?? null,
          playing: !!data.playing,
        };
        if (moment.playing) stopPlay();
        showTime();
      }
      if (data.type === "lv-demo") demo(String(data.id));
      if (data.type === "lv-play" && selected) play([...document.querySelectorAll(`[data-n="${selected}"]`)]);
      if (data.type === "lv-lock") locked = !!data.locked;
      if (data.type === "lv-measure") {
        const block = document.querySelector(`[data-n="${CSS.escape(String(data.id))}"]`);
        if (block) tell("lv-measured", { id: String(data.id), measured: overlay.measure(block) });
      }
      if (data.type === "lv-edit" && on && !locked) edit(String(data.id), String(data.text), String(data.help));
      // редактор только что открылся или перезагрузился: напомнить, где выделенное
      if (data.type === "lv-select") reported = "";
      if (data.type === "lv-refresh") router.refresh();
    };

    const listeners = { mousedown: down, mousemove: move, mouseup: up, click, dblclick: double, keydown: key } as unknown as Record<string, EventListener>;
    for (const [type, listener] of Object.entries(listeners)) addEventListener(type, listener, true);
    document.documentElement.addEventListener("mouseleave", out);
    addEventListener("wheel", stopDemo, { passive: true });
    addEventListener("touchstart", stopDemo, { passive: true });
    addEventListener("message", message);
    tell("lv-ready");
    report();
    return () => {
      cancelAnimationFrame(tick);
      changed.disconnect();
      stopPlay();
      plus.remove();
      pose.remove();
      ghost.remove();
      stopDemo();
      removeEventListener("wheel", stopDemo);
      removeEventListener("touchstart", stopDemo);
      delete document.documentElement.dataset.lvMotion;
      endDrag(false);
      editor?.done(false);
      overlay.destroy();
      style.remove();
      selection.remove();
      preview.remove();
      document.documentElement.removeAttribute("data-lv-picking");
      for (const [type, listener] of Object.entries(listeners)) removeEventListener(type, listener, true);
      document.documentElement.removeEventListener("mouseleave", out);
      removeEventListener("message", message);
    };
  }, [router]);
  return null;
}
