// Контентные страницы и страницы записей лекций → web/src/content/pages.
//
// Это готовая вёрстка из админки действующего сайта. Она переносится как контент,
// а её стили собираются в css.mjs под отдельным классом, чтобы не задевать наши.
import { chromium } from 'playwright-core';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, sleep, BASE } from './http.mjs';
import { parseTilda, tildaContent, pack } from './courses.mjs';
import { buildCss, scopeCss } from './css.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'web/src/content/pages');
const TILDA = ['/page/corporate', '/page/corporate-gift', '/page/corporate-platform', '/page/vacancy', '/page/checklists', '/page/fashionguide', '/page/photoguide', '/plus'];
const EDU = ['archmoscow', 'byzantinum', 'european-art', 'holland', 'howtoread', 'icons', 'impressionism', 'interiorstyles', 'istorijakino', 'lubov', 'modern', 'perovserov', 'photohistory', 'picasso'];
const RENDERED = ['/gift', '/books', '/trainer', '/edu', ...EDU.map(s => `/edu/${s}`), '/mail/berlin', '/mail/berlin-guide', '/mail/japan',
  '/page/shpora', '/page/recordingsrules', '/page/personal-data', '/agreement', '/personal-data'];

export const fileFor = url => url.replace(/^\//, '').replace(/\//g, '__') + '.json.gz';

// Выполняется в браузере: чистка <main> от всего, что без их приложения не нужно.
export function clean({ html, paths }) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const main = doc.querySelector('main') ?? doc.body;
  const text = el => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  main.querySelectorAll('script, noscript, link, input[type=hidden], #cart_app, .shopping-cart, .bfbar, #cookie-banner, .cookie-banner, .grecaptcha-badge, iframe[src*="recaptcha"]').forEach(e => e.remove());
  main.querySelectorAll('*').forEach(el => [...el.attributes].filter(a => a.name.startsWith('on') || a.name.startsWith('@')).forEach(a => el.removeAttribute(a.name)));
  main.querySelectorAll('form').forEach(f => { f.removeAttribute('action'); f.setAttribute('data-lv-form', ''); });
  const abs = v => (v && v.startsWith('/') && !v.startsWith('//') ? 'https://levelvan.ru' + v : v);
  main.querySelectorAll('[data-src], [data-original]').forEach(el => {
    const url = abs(el.getAttribute('data-src') || el.getAttribute('data-original'));
    if (!url || !/\.(png|jpe?g|webp|gif|svg)/i.test(url)) return;
    if (el.tagName === 'IMG') el.setAttribute('src', url);
    else el.setAttribute('style', `${el.getAttribute('style') ?? ''};background-image:url('${url}')`);
  });
  main.querySelectorAll('[src], [poster]').forEach(el => { for (const a of ['src', 'poster']) if (el.hasAttribute(a)) el.setAttribute(a, abs(el.getAttribute(a))); });
  main.querySelectorAll('[style*="url("]').forEach(el => el.setAttribute('style', el.getAttribute('style').replace(/url\((['"]?)\/(?!\/)/g, 'url($1https://levelvan.ru/')));
  main.querySelectorAll('img').forEach(i => i.setAttribute('loading', 'lazy'));
  main.querySelectorAll('a[href]').forEach(a => a.setAttribute('href', a.getAttribute('href').replace(/^https?:\/\/(www\.)?levelvan\.ru(?=\/|$)/, '') || '/'));
  // карточки подборок у них открывались скриптом: даём им адрес товара
  main.querySelectorAll('.product-card').forEach(card => {
    const target = paths[text(card.querySelector('.image-overlay'))];
    if (target) card.setAttribute('data-lv-href', target);
  });
  // места их приложения, где у нас свои компоненты
  const buy = main.querySelector('#enroll_recording_app');
  if (buy) { const slot = doc.createElement('div'); slot.setAttribute('data-lv-slot', 'buy'); buy.replaceWith(slot); }
  main.querySelectorAll('#poll_app, #rec_belts_app').forEach(e => e.remove());
  return { html: main.innerHTML.replace(/\s{2,}/g, ' '), title: doc.title.trim() };
}

export async function importPages(data) {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  const paths = Object.fromEntries(data.courses.map(c => [c.title, c.kind === 'course' ? `/courses/${c.slug}` : `/lectures/show/${c.slug.replace('lecture-', '')}`]));

  const browser = await chromium.launch({ channel: 'chrome' });
  const offline = await browser.newPage();
  await offline.route('**/*', r => r.abort());
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
  await ctx.route('**/*', r => /mc\.yandex|mindbox|facebook|amplitude|tawk|advcake|googletag|recaptcha/.test(r.request().url()) || !['GET', 'HEAD'].includes(r.request().method()) ? r.abort() : r.continue());
  const failed = [];
  const sharedCss = new Map();
  const used = { main: [], product: [] };

  const save = async (url, content) => {
    if (content.html !== undefined) {
      content.html = await scopeInlineStyles(content.html);
      used[content.css].push(content.html);
    }
    await writeFile(path.join(OUT, fileFor(url)), pack(content));
  };

  for (const url of TILDA) {
    try {
      const source = await get(BASE + url);
      const parsed = await offline.evaluate(parseTilda, { source, slots: [] });
      const title = /<title>([\s\S]*?)<\/title>/.exec(source)?.[1].trim() ?? '';
      const content = await tildaContent(parsed.landing, sharedCss);
      // у чек-листов сетка и два нижних блока лежат вне лендинга
      if (url === '/page/checklists') Object.assign(content, { shared: ['tilda-grid-3.0.css', ...content.shared.filter(n => n !== 'tilda-grid-3.0.css')], extra: ['about', 'subscribe'] });
      await save(url, { kind: 'tilda', title, tabs: tabsOf(source), ...content });
    } catch (e) { failed.push(url); console.log(' ', url, e.message.split('\n')[0]); }
  }
  console.log('страницы Tilda готовы');

  for (const url of RENDERED) {
    const page = await ctx.newPage();
    try {
      await page.goto(BASE + url, { waitUntil: 'load', timeout: 90000 });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.evaluate(async () => { for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 60000); y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } });
      await page.waitForTimeout(1200);
      const { html, title } = await offline.evaluate(clean, { html: await page.content(), paths });
      await save(url, { kind: 'legacy', css: 'main', title, html });
    } catch (e) { failed.push(url); console.log(' ', url, e.message.split('\n')[0]); }
    await page.close();
  }
  console.log('обычные страницы готовы');

  // страницы записей: сервер отдаёт их целиком, скрипты не нужны
  const recordings = data.courses.filter(c => c.kind === 'recording');
  let done = 0;
  for (const product of recordings) {
    const url = `/lectures/show/${product.slug.replace('lecture-', '')}`;
    try {
      const { html, title } = await offline.evaluate(clean, { html: await get(BASE + url), paths });
      await save(url, { kind: 'legacy', css: 'product', title, html });
    } catch (e) { failed.push(url); console.log(' ', url, e.message.split('\n')[0]); }
    if (++done % 50 === 0) console.log(`  записи ${done}/${recordings.length}`);
    await sleep(100);
  }
  await browser.close();
  await buildCss(used);
  console.log(JSON.stringify({ tilda: TILDA.length, rendered: RENDERED.length, recordings: recordings.length, failed }));
}

/** Вкладки на Plus переключал их скрипт: забираем из него только номера блоков. */
export function tabsOf(source) {
  const rows = /var hideblock = (\[[\s\S]*?\]\s*\]);/.exec(source)?.[1];
  if (!rows) return undefined;
  return {
    menus: [...source.matchAll(/\$\('#(rec\d+)'\)\.addClass\('tabmenu\d+'\)/g)].map(m => m[1]),
    rows: JSON.parse(rows.replace(/'/g, '"').replace(/,\s*\]/g, ']')).map(row => row.map(id => id.slice(1))),
    active: Number(/var numberactive = (\d+)/.exec(source)?.[1] ?? 1) - 1,
  };
}

/** Стили, лежащие прямо в тексте страницы, тоже привязываются к её контейнеру. */
export async function scopeInlineStyles(html) {
  const parts = html.split(/(<style\b[^>]*>[\s\S]*?<\/style>)/);
  return (await Promise.all(parts.map(async part => {
    const m = /^(<style\b[^>]*>)([\s\S]*?)<\/style>$/.exec(part);
    return m ? `${m[1]}${await scopeCss(m[2])}</style>` : part;
  }))).join('');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = JSON.parse(await readFile(path.join(ROOT, 'api/internal/seed/catalog.json'), 'utf8'));
  await importPages(data);
}
