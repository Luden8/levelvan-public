// Поведение страницы урока: это article.js действующего сайта почти без изменений.
// Отличия: вместо запуска при загрузке есть mountLesson() с отключением (переходы без
// перезагрузки) и убраны цели Яндекс.Метрики.
//
/* Article page /pcontent/ (step 1 of the relaunch, 28.11.2026): new.pages.pcontent-article.
   Contents spy and % read, smooth jumps, a card by each term, click-to-load video, pictures, quiz, phone bars, Metrika goals.
   Every part checks that its block is on the page: an article without extras has none of them. */
export function mountLesson(mx) {
  "use strict";
  var abort = new AbortController();
  var signal = abort.signal;
  var observer = null;
  // скрипт перестраивает разметку и вешает обработчики на сами элементы: при отключении
  // возвращается исходная разметка, и повторное подключение не задваивает ответы в тесте
  var original = mx.innerHTML;
  mx.classList.add("mx-js");

  /* --- what is fixed at the top of the screen (the site header is not, today) --- */
  function topOffset() {
    var max = 0;
    [].forEach.call(document.querySelectorAll("body > header, header[x-data], .pbar"), function (el) {
      var pos = getComputedStyle(el).position;
      if (pos === "fixed" || pos === "sticky") {
        var r = el.getBoundingClientRect();
        if (r.top <= 0 && r.bottom > max) max = r.bottom;
      }
    });
    return max;
  }
  function setTop() { mx.style.setProperty("--mx-top", topOffset() + "px"); }
  setTop();

  var now = mx.querySelector(".mx-now");
  function jumpOffset() {
    var extra = now && getComputedStyle(now).display !== "none" ? now.offsetHeight : 0;
    return topOffset() + extra + 12;
  }
  function jumpTo(el) {
    if (!el) return;
    var smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.pageYOffset - jumpOffset(), behavior: smooth ? "smooth" : "auto" });
  }

  /* --- contents: the section in view and % read --- */
  var links = [].slice.call(mx.querySelectorAll(".mx-toc a[data-mx-scroll]"));
  var targets = links.map(function (a) { return document.getElementById(a.getAttribute("data-mx-scroll")); });
  var body = mx.querySelector("[data-mx-body]");
  var label = mx.querySelector("[data-mx-current]");
  var title = label ? label.textContent : "";
  var pcts = [].slice.call(mx.querySelectorAll("[data-mx-pct]"));
  var ticking = false;

  function spy() {
    ticking = false;
    var line = window.innerHeight * 0.33, current = -1;
    targets.forEach(function (el, i) { if (el && el.getBoundingClientRect().top <= line) current = i; });
    links.forEach(function (a, i) {
      a.classList.toggle("is-active", i === current);
      a.classList.toggle("is-passed", i < current);
    });
    if (label) label.textContent = current >= 0 ? (links[current].getAttribute("data-mx-label") || links[current].textContent) : title;
    if (body && pcts.length) {
      var r = body.getBoundingClientRect();
      var p = Math.max(0, Math.min(1, (window.innerHeight * 0.6 - r.top) / Math.max(1, r.height)));
      mx.style.setProperty("--mx-progress", p.toFixed(4));
      var text = Math.round(p * 100) + "%";
      pcts.forEach(function (el) { el.textContent = text; });
    }
    bar();
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(spy); } }
  window.addEventListener("scroll", onScroll, { passive: true, signal: signal });
  window.addEventListener("resize", function () { setTop(); onScroll(); }, { signal: signal });

  /* --- phone bar with the course: after the reader passes the course inset (or a third of the text) --- */
  var courseBar = mx.querySelector("[data-mx-bar]");
  var mid = mx.querySelector("[data-mx-mid]");
  var endBlock = mx.querySelector("[data-mx-end]");
  var barClosed = false;
  try { barClosed = window.sessionStorage.getItem("mx-bar-closed") === "1"; } catch (e) { /* private mode: the bar just comes back */ }
  function bar() {
    if (!courseBar || barClosed) return;
    var passed = mid ? mid.getBoundingClientRect().bottom < 0 : (body && body.getBoundingClientRect().top < -window.innerHeight);
    var atEnd = endBlock && endBlock.getBoundingClientRect().top < window.innerHeight;
    courseBar.classList.toggle("is-shown", !!passed && !atEnd);
  }
  if (courseBar) {
    courseBar.hidden = false;
    var close = courseBar.querySelector("[data-mx-bar-close]");
    if (close) close.addEventListener("click", function () {
      barClosed = true;
      courseBar.classList.remove("is-shown");
      try { window.sessionStorage.setItem("mx-bar-closed", "1"); } catch (e) { /* the bar stays closed until reload */ }
    });
  }
  spy();

  /* --- the rail: only the contents, sticky while it fits the screen; taller — it scrolls with the page --- */
  var rail = mx.querySelector(".mx-rail");
  function railFit() {
    if (!rail) return;
    rail.classList.remove("is-tall");
    if (getComputedStyle(rail).position === "sticky" && rail.offsetHeight > window.innerHeight - topOffset() - 40) rail.classList.add("is-tall");
  }
  railFit();
  window.addEventListener("resize", railFit, { signal: signal });

  /* --- clicks: in-page jumps, goals, terms, video --- */
  mx.addEventListener("click", function (e) {
    var jump = e.target.closest("[data-mx-scroll]");
    if (jump) {
      var el = document.getElementById(jump.getAttribute("data-mx-scroll"));
      if (el) {
        e.preventDefault();
        // «Все термины статьи» in the card: the list at the end, with this term lit
        if (tip && tip.contains(jump)) litTerm(closeTip());
        jumpTo(el);
      }
      return;
    }
    var term = e.target.closest("a.mx-term");
    if (term) {
      if (!termOf(term)) return;
      e.preventDefault();
      // a second click on the same word closes the card; a click after hover or focus keeps it open
      if (tipFor === term && tipPinned) closeTip();
      else if (tipFor === term) tipPinned = true;
      else openTip(term, true);
      return;
    }
    var video = e.target.closest("[data-video-src]");
    if (video) {
      var f = document.createElement("iframe");
      f.src = video.getAttribute("data-video-src");
      f.title = "Видео";
      f.allow = "autoplay; fullscreen; picture-in-picture; encrypted-media; gyroscope; accelerometer; clipboard-write";
      f.allowFullscreen = true;
      video.parentNode.replaceChild(f, video);
      return;
    }
    // a quiz clip: a file of the site (2–28 MB), so nothing loads until the click
    var file = e.target.closest("[data-video-file]");
    if (file) {
      var v = document.createElement("video");
      v.src = file.getAttribute("data-video-file");
      v.controls = true;
      v.autoplay = true;
      v.playsInline = true;
      v.setAttribute("aria-label", file.getAttribute("aria-label") || "Видео");
      file.parentNode.replaceChild(v, file);
    }
  }, { signal: signal });
  // one clip plays at a time: two answer clips side by side would talk over each other
  mx.addEventListener("play", function (e) {
    [].forEach.call(mx.querySelectorAll("video"), function (x) { if (x !== e.target) x.pause(); });
  }, { capture: true, signal: signal });
  /* --- terms: the first use of a term in the text is a link to the list after the text (#mx-term-N);
     here it opens a small card right by the word instead: on a tap or click, and on hover and keyboard
     focus with a mouse. It closes on a click outside, on Esc and on a second click. --- */
  var termList = document.getElementById("mx-terminy");
  var tip = null, tipFor = null, tipPinned = false, tipTimer = 0, tipQuiet = false;
  function termOf(link) {
    var dt = document.getElementById(link.getAttribute("data-term"));
    return dt && termList && termList.contains(dt) ? dt : null;
  }
  function litTerm(id) {
    [].forEach.call(termList.querySelectorAll("[data-term-def]"), function (x) { x.classList.toggle("is-lit", x.getAttribute("data-term-def") === id); });
  }
  function placeTip() {
    var r = tipFor.getClientRects()[0] || tipFor.getBoundingClientRect();
    var vw = document.documentElement.clientWidth, pad = 12, gap = 8;
    var bottom = window.innerHeight - pad;
    if (courseBar && courseBar.classList.contains("is-shown")) bottom -= courseBar.offsetHeight;
    tip.style.left = "0px";
    tip.style.top = "0px";
    var w = tip.offsetWidth, h = tip.offsetHeight;
    var left = Math.max(pad, Math.min(r.left, vw - pad - w));
    var top = r.bottom + gap;
    // below the word; above it when the card would not fit under it near the bottom of the screen
    if (top + h > bottom && r.top - gap - h >= topOffset() + pad) top = r.top - gap - h;
    var box = tip.offsetParent || document.body, o = box.getBoundingClientRect();
    tip.style.left = Math.round(left - o.left - box.clientLeft) + "px";
    tip.style.top = Math.round(top - o.top - box.clientTop) + "px";
  }
  function openTip(link, pinned) {
    var dt = termOf(link);
    if (!dt) return;
    clearTimeout(tipTimer);
    if (tipFor && tipFor !== link) tipFor.setAttribute("aria-expanded", "false");
    tip.querySelector(".mx-tip__t").textContent = dt.textContent;
    tip.querySelector(".mx-tip__d").textContent = dt.nextElementSibling ? dt.nextElementSibling.textContent : "";
    tip.setAttribute("data-term-for", dt.id);
    // right after the word: the card's link comes next in the Tab order and is read with the word
    link.parentNode.insertBefore(tip, link.nextSibling);
    tip.hidden = false;
    tipFor = link;
    tipPinned = !!pinned;
    link.setAttribute("aria-expanded", "true");
    placeTip();
  }
  function closeTip() {
    clearTimeout(tipTimer);
    if (!tipFor) return null;
    var id = tip.getAttribute("data-term-for");
    tip.hidden = true;
    tipFor.setAttribute("aria-expanded", "false");
    tipFor = null;
    tipPinned = false;
    return id;
  }
  var termLinks = [].slice.call(mx.querySelectorAll(".mx-prose a.mx-term"));
  if (termList && termLinks.length) {
    tip = document.createElement("span");
    tip.className = "mx-tip";
    tip.id = "mx-tip";
    tip.hidden = true;
    tip.setAttribute("role", "dialog");
    tip.setAttribute("aria-labelledby", "mx-tip-t");
    tip.innerHTML = '<span class="mx-tip__t" id="mx-tip-t"></span><span class="mx-tip__d"></span>'
      + '<a class="mx-tip__all" href="#mx-terminy" data-mx-scroll="mx-terminy">Все термины статьи</a>';
    termLinks.forEach(function (a) {
      a.setAttribute("aria-expanded", "false");
      a.setAttribute("aria-controls", "mx-tip");
      a.setAttribute("aria-haspopup", "dialog");
    });
    var inTip = function (node) { return !!node && !!tipFor && (node === tipFor || tipFor.contains(node) || tip.contains(node)); };
    // hover with a mouse: opens at once, closes a moment after the pointer leaves the word and the card
    mx.addEventListener("pointerover", function (e) {
      if (e.pointerType !== "mouse") return;
      var link = e.target.closest("a.mx-term");
      if (link && tipFor !== link && termOf(link)) openTip(link, false);
      else if (inTip(e.target)) clearTimeout(tipTimer);
    }, { signal: signal });
    mx.addEventListener("pointerout", function (e) {
      if (e.pointerType !== "mouse" || !tipFor || tipPinned || !inTip(e.target) || inTip(e.relatedTarget)) return;
      tipTimer = setTimeout(function () { if (!tipPinned) closeTip(); }, 250);
    }, { signal: signal });
    mx.addEventListener("focusin", function (e) {
      var link = !tipQuiet && e.target.closest && e.target.closest("a.mx-term");
      if (link && tipFor !== link && termOf(link)) openTip(link, false);
    }, { signal: signal });
    mx.addEventListener("focusout", function (e) {
      if (!tipFor || inTip(e.relatedTarget)) return;
      // focus went elsewhere by keyboard — close; a click outside closes a pinned card below
      if (e.relatedTarget || !tipPinned) closeTip();
    }, { signal: signal });
    document.addEventListener("click", function (e) {
      if (tipFor && !inTip(e.target) && !e.target.closest("a.mx-term")) closeTip();
    }, { signal: signal });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !tipFor) return;
      var link = tipFor;
      closeTip();
      // back to the word without opening the card again
      tipQuiet = true;
      link.focus();
      tipQuiet = false;
    }, { signal: signal });
    window.addEventListener("resize", function () { if (tipFor) placeTip(); }, { signal: signal });
  }

  /* --- pictures (prototypes/pictures.html): rows of one height without cropping, a strip from five,
     full screen on a click. The server sends every picture with its size, alt and caption; this only
     sets widths, flips the strip and opens the viewer. Sizes the server did not know come from the
     loaded file. --- */
  var GAP = 8;
  function el(tag, cls) { var node = document.createElement(tag); if (cls) node.className = cls; return node; }
  function ratioOf(img) {
    if (img.complete && img.naturalWidth && img.naturalHeight) return img.naturalWidth / img.naturalHeight;
    var w = Number(img.getAttribute("width")), h = Number(img.getAttribute("height"));
    return w > 0 && h > 0 ? w / h : 1.5;
  }
  // Pictures in order split into rows of one height each; returns row sizes. Cost of a row is
  // ((height - target) / target)^2, a row of several pictures lower than minH is not allowed.
  // Same result as the mockup's brute force, without trying every split. A row's ratios are summed
  // left to right as there, not as a difference of running sums: a row exactly at minH (1 and 1.5 at
  // 358 px) must not drop below it by rounding.
  function bestRows(ratios, width, target, minH) {
    var n = ratios.length, cost = [0], last = [0], i, start, end;
    for (end = 1; end <= n; end++) {
      cost[end] = Infinity; last[end] = 1;
      for (start = 0; start < end; start++) {
        var len = end - start, sum = 0;
        for (i = start; i < end; i++) sum += ratios[i];
        var h = (width - GAP * (len - 1)) / sum;
        if (len > 1 && h < minH) continue;
        var c = cost[start] + Math.pow((h - target) / target, 2);
        if (c < cost[end]) { cost[end] = c; last[end] = len; }
      }
    }
    var sizes = [];
    for (i = n; i > 0; i -= last[i]) sizes.unshift(last[i]);
    return sizes;
  }
  function setSize(cell, width, ratio) {
    cell.style.width = width + "px";
    cell.querySelector(".mx-gal__pic").style.aspectRatio = String(ratio);
  }
  function layoutRows(g) {
    var W = g.fig.clientWidth;
    if (!W) return;
    var narrow = W < 520, target = narrow ? 200 : 260, minH = narrow ? 140 : 170, maxH = narrow ? 360 : 380;
    g.ratios = g.imgs.map(ratioOf);
    g.fig.classList.add("is-laid");
    g.box.textContent = "";
    if (g.cells.length === 1) {
      var r = g.ratios[0], w = W;
      if (r < 0.87) w = W * (narrow ? 0.82 : 0.58);
      var cap = narrow ? Math.round(window.innerHeight * 0.72) : 560;
      if (w / r > cap) w = cap * r;
      var one = el("div", "mx-gal__row");
      setSize(g.cells[0], Math.floor(Math.min(w, W)), r);
      one.appendChild(g.cells[0]);
      g.box.appendChild(one);
      return;
    }
    var from = 0;
    bestRows(g.ratios, W, target, minH).forEach(function (len) {
      var sum = 0, k;
      for (k = from; k < from + len; k++) sum += g.ratios[k];
      var h = Math.min((W - GAP * (len - 1)) / sum, maxH);
      var row = el("div", "mx-gal__row");
      for (k = from; k < from + len; k++) {
        setSize(g.cells[k], Math.floor(h * g.ratios[k]), g.ratios[k]);
        row.appendChild(g.cells[k]);
      }
      g.box.appendChild(row);
      from += len;
    });
  }
  function showStrip(g, i) {
    var n = g.cells.length;
    g.index = Math.max(0, Math.min(n - 1, i));
    g.cells.forEach(function (c, k) { c.classList.toggle("is-current", k === g.index); });
    if (g.imgs[g.index + 1]) g.imgs[g.index + 1].loading = "eager"; // the next one is ready before the reader flips
    g.counter.textContent = String(g.index + 1);
    g.prev.disabled = g.index === 0;
    g.next.disabled = g.index === n - 1;
    g.thumbs.forEach(function (t, k) { t.setAttribute("aria-current", k === g.index ? "true" : "false"); });
    var t = g.thumbs[g.index], strip = t.parentNode;
    strip.scrollLeft = Math.max(0, t.offsetLeft - strip.clientWidth / 2 + t.clientWidth / 2);
  }
  function onSwipe(node, step) {
    var x0 = null;
    node.addEventListener("pointerdown", function (e) { x0 = e.clientX; });
    node.addEventListener("pointercancel", function () { x0 = null; });
    node.addEventListener("pointerup", function (e) {
      if (x0 === null) return;
      var dx = e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 40) { node.swiped = true; step(dx < 0 ? 1 : -1); }
    });
  }

  var gals = [].map.call(mx.querySelectorAll("[data-mx-gal]"), function (fig) {
    var cells = [].slice.call(fig.querySelectorAll(".mx-gal__cell"));
    var g = { fig: fig, layout: fig.getAttribute("data-mx-gal"), box: fig.querySelector(".mx-gal__cells"), cells: cells,
      imgs: cells.map(function (c) { return c.querySelector(".mx-gal__pic img"); }), index: 0, ratios: [] };
    if (g.layout === "strip") {
      g.counter = fig.querySelector("[data-mx-gal-n]");
      g.prev = fig.querySelector('[data-mx-gal-step="-1"]');
      g.next = fig.querySelector('[data-mx-gal-step="1"]');
      g.thumbs = [].slice.call(fig.querySelectorAll("[data-mx-gal-go]"));
      onSwipe(g.box, function (d) { showStrip(g, g.index + d); });
    } else {
      // a picture whose real shape differs from the size we had: lay the row out again
      g.imgs.forEach(function (img, i) {
        img.addEventListener("load", function () {
          var was = g.ratios[i];
          if (was && Math.abs(ratioOf(img) - was) / was > 0.02) layoutRows(g);
        });
      });
      layoutRows(g);
    }
    fig.addEventListener("click", function (e) {
      var step = e.target.closest("[data-mx-gal-step]");
      if (step) { showStrip(g, g.index + Number(step.getAttribute("data-mx-gal-step"))); return; }
      var go = e.target.closest("[data-mx-gal-go]");
      if (go) { showStrip(g, Number(go.getAttribute("data-mx-gal-go"))); return; }
      var zoom = e.target.closest("[data-mx-zoom]");
      if (zoom) {
        if (g.box.swiped) { g.box.swiped = false; return; }
        openViewer(g, g.cells.indexOf(zoom.parentNode));
      }
    });
    return g;
  });
  if (gals.length) {
    var pendingLayout = null;
    var relayout = function () {
      if (pendingLayout) cancelAnimationFrame(pendingLayout);
      pendingLayout = requestAnimationFrame(function () {
        gals.forEach(function (g) { if (g.layout !== "strip") layoutRows(g); });
      });
    };
    if (window.ResizeObserver && body) {
      var bodyWidth = body.clientWidth;
      observer = new ResizeObserver(function () {
        if (body.clientWidth !== bodyWidth) { bodyWidth = body.clientWidth; relayout(); }
      });
      observer.observe(body);
    } else {
      window.addEventListener("resize", relayout, { signal: signal });
    }
  }

  /* full screen: the picture, its caption (or its number and the shared caption), the counter */
  var viewer = null, viewing = null, lastFocus = null;
  function captionOf(g, i) {
    var own = g.cells[i].querySelector(".mx-gal__cap");
    if (own) return own.textContent;
    var text = g.fig.querySelector("[data-mx-gal-text]");
    var shared = text ? [].map.call(text.children, function (s) { return s.textContent.trim(); }).join("\n") : "";
    var badge = g.cells[i].querySelector(".mx-gal__badge");
    return badge ? "Картинка " + badge.textContent + (shared ? "\n" + shared : "") : shared;
  }
  function buildViewer() {
    viewer = el("div", "mx-lb");
    viewer.hidden = true;
    viewer.setAttribute("role", "dialog");
    viewer.setAttribute("aria-modal", "true");
    viewer.setAttribute("aria-label", "Картинка на весь экран");
    viewer.innerHTML = '<div class="mx-lb__top"><span class="mx-lb__count"></span><button type="button" class="mx-lb__close">Закрыть</button></div>'
      + '<div class="mx-lb__mid"><button type="button" class="mx-lb__arrow mx-lb__prev" aria-label="Предыдущая картинка">‹</button>'
      + '<img class="mx-lb__img" alt=""><button type="button" class="mx-lb__arrow mx-lb__next" aria-label="Следующая картинка">›</button></div>'
      + '<p class="mx-lb__cap"></p>';
    mx.appendChild(viewer);
    viewer.querySelector(".mx-lb__close").addEventListener("click", closeViewer);
    viewer.querySelector(".mx-lb__prev").addEventListener("click", function () { stepViewer(-1); });
    viewer.querySelector(".mx-lb__next").addEventListener("click", function () { stepViewer(1); });
    var mid = viewer.querySelector(".mx-lb__mid");
    mid.addEventListener("click", function (e) {
      if (mid.swiped) { mid.swiped = false; return; }
      if (e.target === mid) closeViewer();
    });
    onSwipe(mid, stepViewer);
    document.addEventListener("keydown", function (e) {
      if (!viewing) return;
      if (e.key === "Escape") { e.preventDefault(); closeViewer(); }
      else if (e.key === "ArrowLeft") stepViewer(-1);
      else if (e.key === "ArrowRight") stepViewer(1);
      else if (e.key === "Tab") {
        // focus stays inside the viewer
        var all = [].filter.call(viewer.querySelectorAll("button"), function (b) { return !b.disabled && !b.hidden; });
        var at = all.indexOf(document.activeElement);
        e.preventDefault();
        all[(at + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
      }
    }, { signal: signal });
  }
  function drawViewer() {
    var g = viewing.g, i = viewing.i, n = g.cells.length, img = g.imgs[i];
    var big = viewer.querySelector(".mx-lb__img");
    big.src = img.currentSrc || img.src;
    big.alt = img.alt;
    viewer.querySelector(".mx-lb__count").textContent = n > 1 ? (i + 1) + " из " + n : "";
    viewer.querySelector(".mx-lb__cap").textContent = captionOf(g, i);
    var prev = viewer.querySelector(".mx-lb__prev"), next = viewer.querySelector(".mx-lb__next");
    prev.hidden = next.hidden = n === 1;
    prev.disabled = i === 0;
    next.disabled = i === n - 1;
  }
  function openViewer(g, i) {
    if (i < 0) return;
    if (!viewer) buildViewer();
    lastFocus = document.activeElement;
    viewing = { g: g, i: i };
    drawViewer();
    viewer.hidden = false;
    document.documentElement.classList.add("mx-lb-open");
    viewer.querySelector(".mx-lb__close").focus();
  }
  function closeViewer() {
    if (!viewing) return;
    var g = viewing.g, i = viewing.i;
    viewing = null;
    viewer.hidden = true;
    document.documentElement.classList.remove("mx-lb-open");
    if (g.layout === "strip") showStrip(g, i); // the strip shows the picture the reader stopped at
    var back = g.cells[i].querySelector("[data-mx-zoom]");
    (back || lastFocus || document.body).focus({ preventScroll: true });
  }
  function stepViewer(d) {
    if (!viewing) return;
    var n = viewing.i + d;
    if (n < 0 || n >= viewing.g.cells.length) return;
    viewing.i = n;
    drawViewer();
  }

  /* --- quiz: every question answers on its own; after the last one, the score and what to reread --- */
  var qs = [].slice.call(mx.querySelectorAll("[data-mx-q]"));
  var answered = 0, right = 0;
  function showScore() {
    var score = mx.querySelector("[data-mx-score]");
    if (!score) return;
    var box = score.querySelector("[data-mx-reread]"), list = box ? box.querySelector("ul") : null, seen = {};
    var wrong = qs.filter(function (q) { return q.getAttribute("data-wrong") === "1" && q.getAttribute("data-sec"); });
    wrong.sort(function (a, b) { return Number(a.getAttribute("data-sec-n")) - Number(b.getAttribute("data-sec-n")); });
    wrong.forEach(function (q) {
      var id = q.getAttribute("data-sec");
      if (seen[id] || !list) return;
      seen[id] = true;
      var li = document.createElement("li"), a = document.createElement("a");
      a.href = "#" + id; a.setAttribute("data-mx-scroll", id); a.textContent = q.getAttribute("data-sec-name");
      li.appendChild(a); list.appendChild(li);
    });
    if (box) box.hidden = !list || !list.children.length;
    score.hidden = false;
  }
  qs.forEach(function (q) {
    var opts = [].slice.call(q.querySelectorAll(".mx-opt"));
    opts.forEach(function (o, i) {
      o.addEventListener("click", function () {
        var ok = o.getAttribute("data-ok") === "1";
        opts.forEach(function (x) { x.disabled = true; if (x.getAttribute("data-ok") === "1") x.classList.add("is-correct"); });
        if (!ok) o.classList.add("is-wrong");
        var fb = q.querySelector('.mx-fb[data-i="' + i + '"]');
        if (fb) fb.hidden = false;
        // film names under the answer clips give the answer away: shown only now
        [].forEach.call(q.querySelectorAll("[data-mx-reveal]"), function (x) { x.hidden = false; });
        answered++;
        if (ok) right++; else q.setAttribute("data-wrong", "1");
        var counter = mx.querySelector("[data-mx-right]");
        if (counter) counter.textContent = right;
        if (answered === qs.length) showScore();
      });
    });
  });

  return function () {
    abort.abort();
    if (observer) observer.disconnect();
    document.documentElement.classList.remove("mx-lb-open");
    mx.classList.remove("mx-js");
    mx.innerHTML = original;
  };
}
