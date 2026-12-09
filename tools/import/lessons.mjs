// Разбирает скачанные уроки (lessons-fetch.mjs) в блоки и сразу сверяет: из блоков
// собирается разметка тем же кодом, что на сайте, и сравнивается с оригиналом.
//
//   node tools/import/lessons.mjs                     → api/internal/seed/lessons.jsonl.gz
//   node tools/import/lessons.mjs --api http://127.0.0.1:8090   сверить то, что отдаёт API
import { chromium } from 'playwright-core';
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileFor, OUT as SOURCE } from './lessons-fetch.mjs';
import { renderLesson } from '../../web/src/lib/lesson/render.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TARGET = path.join(ROOT, 'api/internal/seed/lessons.jsonl.gz');

// ---- всё до конца блока выполняется в браузере ----
function browserTools() {
  // Адреса приводятся к нашим: страницы относительные, файлы остаются на их сервере.
  function prepare(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const mx = doc.querySelector('.mx[data-mx-article]');
    if (!mx) return null;
    mx.querySelectorAll('script, style').forEach(e => e.remove());
    const walker = doc.createTreeWalker(mx, NodeFilter.SHOW_COMMENT);
    const comments = [];
    while (walker.nextNode()) comments.push(walker.currentNode);
    comments.forEach(c => c.remove());
    mx.querySelectorAll('[src], [data-video-file]').forEach(el => {
      for (const name of ['src', 'data-video-file']) {
        const v = el.getAttribute(name);
        if (v?.startsWith('/') && !v.startsWith('//')) el.setAttribute(name, 'https://levelvan.ru' + v);
      }
    });
    mx.querySelectorAll('a[href]').forEach(a => {
      const v = a.getAttribute('href');
      if (!/\/upload\//.test(v)) a.setAttribute('href', v.replace(/^https?:\/\/(www\.)?levelvan\.ru(?=\/|$)/, '') || '/');
    });
    return mx;
  }

  // Каноничный вид для сравнения: без пустых пробелов, атрибуты по алфавиту.
  function canon(node, out = []) {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        const text = child.textContent.replace(/\s+/g, ' ').trim();
        if (text) out.push(text);
      } else if (child.nodeType === 1) {
        const attrs = [...child.attributes].map(a => `${a.name}="${a.value.replace(/\s+/g, ' ').trim()}"`).sort();
        out.push(`<${child.tagName.toLowerCase()} ${attrs.join(' ')}>`);
        canon(child, out);
        out.push(`</${child.tagName.toLowerCase()}>`);
      }
    }
    return out;
  }

  function parse(html) {
    const mx = prepare(html);
    if (!mx) return null;
    const unknown = [];
    const text = el => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const inner = el => (el?.innerHTML ?? '').replace(/\s*\n\s*/g, '\n').trim();
    const name = el => el.tagName.toLowerCase() + (el.classList[0] ? '.' + el.classList[0] : '');

    const byline = [...mx.querySelectorAll('.mx-meta > span')].find(s => text(s).startsWith('Текст:'));
    const link = byline?.querySelector('a[href^="/lecturer/"]');
    const clock = mx.querySelector('.mx-i-clock')?.parentElement;

    const labels = {};
    mx.querySelectorAll('.mx-toc a[data-mx-scroll]').forEach(a => { labels[a.dataset.mxScroll] = text(a); });

    const picture = cell => {
      const img = cell.querySelector('img');
      return { src: img.getAttribute('src'), alt: img.getAttribute('alt') ?? '', caption: text(cell.querySelector('.mx-gal__cap')), badge: text(cell.querySelector('.mx-gal__badge')), eager: img.getAttribute('loading') !== 'lazy' };
    };
    const block = el => {
      switch (name(el)) {
        case 'div.mx-text': return { type: 'text', html: inner(el) };
        case 'h3.mx-h3': return { type: 'heading', html: inner(el) };
        case 'aside.mx-key': {
          const copy = el.cloneNode(true);
          copy.querySelector('.mx-key__label')?.remove();
          return { type: 'key', html: inner(copy) };
        }
        case 'blockquote.mx-quote': {
          const copy = el.cloneNode(true);
          const cite = copy.querySelector(':scope > cite');
          const label = text(cite);
          cite?.remove();
          return { type: 'quote', html: inner(copy), cite: label, long: el.classList.contains('mx-quote--long') };
        }
        case 'figure.mx-gal':
          return {
            type: 'gallery', layout: el.dataset.mxGal, intro: text(el.querySelector(':scope > .mx-gal__intro')),
            pictures: [...el.querySelectorAll('.mx-gal__cell')].map(picture), captionHtml: inner(el.querySelector(':scope > figcaption')),
          };
        case 'aside.mx-offer': return { type: 'offer' };
        default:
          unknown.push(`block ${name(el)}`);
          return null;
      }
    };

    const sections = [];
    let after = 0;
    for (const el of mx.querySelector('.mx-prose')?.children ?? []) {
      if (el.matches('aside.mx-offer')) { after = sections.length; continue; }
      if (!el.matches('section.mx-sec')) { unknown.push(`prose ${name(el)}`); continue; }
      const title = el.querySelector(':scope > h2');
      sections.push({
        title: text(title), toc: title ? labels[el.id] ?? '' : '',
        blocks: [...el.children].filter(c => c !== title).map(block).filter(Boolean),
      });
    }

    const terms = [...mx.querySelectorAll('.mx-terms__item')].map(el => ({
      id: Number(el.dataset.termDef.replace('mx-term-', '')), name: text(el.querySelector('dt')), definition: text(el.querySelector('dd')),
    }));

    const quiz = [...mx.querySelectorAll('.mx-q')].map(q => {
      const own = ['p.mx-q__by', 'h3.mx-q__text', 'div.mx-q__opts'];
      const media = [...q.children].filter(c => !own.includes(name(c)) && !c.hasAttribute('aria-live'));
      return {
        section: Number(q.dataset.secN ?? 0), by: text(q.querySelector(':scope > .mx-q__by')), mediaHtml: media.map(m => m.outerHTML).join(''),
        text: text(q.querySelector(':scope > .mx-q__text')),
        options: [...q.querySelectorAll('.mx-opt')].map((o, i) => ({
          html: inner(o.querySelector(':scope > span:last-child')), right: o.dataset.ok === '1', reply: text(q.querySelector(`.mx-fb[data-i="${i}"]`)),
        })),
      };
    });

    const promo = mx.querySelector('.mx-course');
    const course = promo ? {
      path: promo.querySelector('a.mx-btn').getAttribute('href'), title: text(promo.querySelector('.mx-course__title')),
      text: text(promo.querySelector('.mx-course__text')), meta: text(promo.querySelector('.mx-course__meta')), after,
    } : null;
    if (!promo && mx.querySelector('.mx-hcourse, .mx-offer, .mx-bar')) unknown.push('course inset without end block');

    const lect = mx.querySelector('.mx-lect');
    const person = root => ({
      name: text(root.querySelector(':scope > .mx-lect__head h2, :scope > .mx-lect__head h3')),
      photo: root.querySelector(':scope > .mx-lect__head img')?.getAttribute('src') ?? '',
      role: text(root.querySelector(':scope > .mx-lect__role')),
    });
    const main = lect ? person(lect) : null;
    const author = main ? {
      id: link ? link.getAttribute('href').replace('/lecturer/', '') : main.name, linked: !!link, ...main,
      stats: [...lect.querySelectorAll('.mx-lect__stats span')].map(text),
      quotes: [...lect.querySelectorAll('.mx-lect__q')].map(f => ({ text: text(f.querySelector('blockquote')), source: text(f.querySelector('figcaption')) })),
    } : null;
    const card = {
      label: text(lect?.querySelector(':scope > .mx-label')), coursesTitle: text(lect?.querySelector(':scope > .mx-lect__sub')),
      courses: [...(lect?.querySelectorAll('.mx-lcard') ?? [])].map(a => ({ path: a.getAttribute('href'), title: text(a.querySelector('.mx-lcard__t')), meta: text(a.querySelector('.mx-lcard__m')) })),
      coauthors: [...(lect?.querySelectorAll(':scope > .mx-lect__co') ?? [])].map(person),
    };
    if (!author) unknown.push('no author');
    // подпись после имени автора: должность или соавтор
    const signature = text(byline).replace(/^Текст:\s*/, '');
    const tail = author && signature.startsWith(author.name) ? signature.slice(author.name.length) : '';
    if (byline && author && !signature.startsWith(author.name)) unknown.push('byline without author name');

    const crumbs = [...mx.querySelector('.mx-crumbs').childNodes].filter(n => n.nodeType === 3).map(text).filter(Boolean);
    return {
      unknown,
      author,
      lesson: {
        title: text(mx.querySelector('h1')), crumbs, leadHtml: inner(mx.querySelector('.mx-lead')), authorId: author?.id ?? '',
        byline: tail, card, minutes: Number(/(\d+) мин/.exec(text(clock))?.[1] ?? 0),
        adult: !!mx.querySelector('.mx-age'),
        summary: [...mx.querySelectorAll('.mx-summary li')].map(inner), sections, terms, quiz, course, published: true,
      },
    };
  }

  window.lv = {
    parse,
    /** Первое расхождение оригинала и нашей разметки или null. */
    diff(html, rendered) {
      const original = canon(prepare(html));
      const doc = new DOMParser().parseFromString(`<div id="r">${rendered}</div>`, 'text/html');
      const ours = canon(doc.getElementById('r'));
      for (let i = 0; i < Math.max(original.length, ours.length); i++) {
        if (original[i] !== ours[i]) return { theirs: original.slice(i - 2, i + 3).join(' ').slice(0, 300), ours: ours.slice(i - 2, i + 3).join(' ').slice(0, 300) };
      }
      return null;
    },
  };
}

async function main() {
  const urls = JSON.parse(await readFile(path.join(SOURCE, 'urls.json'), 'utf8'));
  const api = process.argv.includes('--api') ? process.argv[process.argv.indexOf('--api') + 1] : '';
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.route('**/*', r => r.abort());
  await page.evaluate(browserTools);

  const lessons = [], authors = new Map(), variants = new Map(), unknown = new Map(), differ = [], missing = [];
  for (const url of urls) {
    let html;
    try { html = gunzipSync(await readFile(path.join(SOURCE, fileFor(url)))).toString(); } catch { missing.push(url); continue; }
    const parsed = await page.evaluate(h => window.lv.parse(h), html);
    if (!parsed) { missing.push(url); continue; }
    const lessonPath = decodeURIComponent(url.split('/pcontent/')[1]);
    const lesson = { path: lessonPath, ...parsed.lesson };
    parsed.unknown.forEach(u => unknown.set(u, [...(unknown.get(u) ?? []), lessonPath]));

    const author = parsed.author;
    if (author) {
      // соавторы и цифры могут отличаться от урока к уроку: такие карточки получают свой id
      const body = JSON.stringify(author);
      const seen = variants.get(author.id) ?? new Map();
      variants.set(author.id, seen.set(body, (seen.get(body) ?? 0) + 1));
    }
    let shown = { lesson, author };
    if (api) {
      const res = await fetch(`${api}/api/v1/articles/${lessonPath.split('/').map(encodeURIComponent).join('/')}`);
      if (!res.ok) { missing.push(`${url} API ${res.status}`); continue; }
      shown = await res.json();
    }
    const difference = await page.evaluate(([h, r]) => window.lv.diff(h, r), [html, renderLesson(shown.lesson, shown.author)]);
    if (difference) differ.push({ path: lessonPath, ...difference });
    lessons.push({ lesson, author });
    if (lessons.length % 500 === 0) console.log(`  ${lessons.length}/${urls.length}`);
  }
  await browser.close();

  console.log(JSON.stringify({ urls: urls.length, parsed: lessons.length, identical: lessons.length - differ.length, differ: differ.length, missing: missing.length }));
  for (const [key, list] of unknown) console.log('неизвестное:', key, list.length, list.slice(0, 3).join(' '));
  // у автора одна карточка на все уроки: берётся самая частая
  for (const [id, seen] of variants) authors.set(id, JSON.parse([...seen].sort((a, b) => b[1] - a[1])[0][0]));
  console.log('авторов:', authors.size);
  for (const [id, seen] of variants) {
    if (seen.size < 2) continue;
    const [a, b] = [...seen.keys()].map(JSON.parse);
    console.log('  карточки различаются:', id, Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(k => `${k}: ${JSON.stringify(a[k])} / ${JSON.stringify(b[k])}`).join('; ').slice(0, 300), [...seen.values()].join('/'));
  }
  const kinds = new Map();
  for (const d of differ) {
    const key = d.theirs.replace(/>[^<]*/g, '>').replace(/="[^"]*"/g, '').slice(0, 90);
    kinds.set(key, [...(kinds.get(key) ?? []), d]);
  }
  for (const [, list] of [...kinds].sort((a, b) => b[1].length - a[1].length).slice(0, Number(process.env.SHOW ?? 6))) {
    console.log(`\n× ${list.length}  ${list[0].path}\n  их:   ${list[0].theirs}\n  наше: ${list[0].ours}`);
  }
  missing.slice(0, 5).forEach(m => console.log('нет:', m));
  if (api || process.argv.includes('--dry')) return;
  const lines = [
    ...[...authors.values()].map(author => JSON.stringify({ author })),
    ...lessons.map(({ lesson }) => JSON.stringify({ lesson })),
  ];
  await writeFile(TARGET, gzipSync(lines.join('\n') + '\n', { level: 9 }));
}

await main();
