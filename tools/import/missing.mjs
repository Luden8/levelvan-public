// Догружает то, чего нет в подборках и потому не попало в основной импорт: темы без
// места в шапке и записи лекций из карты сайта и ссылок. Только GET.
//
//   node tools/import/missing.mjs [номера записей…] && make catalog
// Номерами догружаются записи, на которые нет ссылок ни в карте, ни в перенесённом.
import { chromium } from 'playwright-core';
import { readFile, writeFile, readdir, access } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, windowVar, sleep, BASE } from './http.mjs';
import { squash } from './order.mjs';
import { pack } from './courses.mjs';
import { addProduct } from './sections.mjs';
import { clean, fileFor, scopeInlineStyles } from './pages.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CATALOG = path.join(ROOT, 'api/internal/seed/catalog.json');
const PAGES = path.join(ROOT, 'web/src/content/pages');
const CONTENT = [PAGES, path.join(ROOT, 'web/src/content/landings')];

const sitemap = async name => [...(await get(`${BASE}/sitemap-${name}.xml`)).matchAll(/<loc>\s*(.*?)\s*<\/loc>/g)].map(m => new URL(m[1]).pathname);

/** Номера записей, на которые ссылаются уже перенесённые страницы. */
async function linkedRecordings() {
  const ids = new Set();
  for (const dir of CONTENT)
    for (const name of await readdir(dir)) {
      const text = gunzipSync(await readFile(path.join(dir, name))).toString('utf8');
      for (const [, id] of text.matchAll(/\/lectures\/show\/(\d+)/g)) ids.add(id);
    }
  return ids;
}

export async function addMissing() {
  const data = JSON.parse(await readFile(CATALOG, 'utf8'));
  const bySlug = new Map(data.courses.map(c => [c.slug, c]));
  const categories = new Map(data.categories.map(c => [c.name, c.slug]));
  const report = { categories: [], recordings: 0, pages: 0, skipped: [] };

  // темы из карты сайта, которых нет в шапке
  const newThemes = [];
  for (const url of await sitemap('catalog')) {
    const slug = /^\/category\/([\w-]+)$/.exec(url)?.[1];
    if (!slug || data.categories.some(c => c.slug === slug)) continue;
    const source = await get(BASE + url);
    const groups = windowVar(source, 'categories') ?? [];
    const name = squash(groups[0]?.name);
    if (!name) { report.skipped.push(`${url}: нет названия`); continue; }
    data.categories.push({ slug, name, color: groups[0].color ?? '', hidden: true });
    categories.set(name, slug);
    newThemes.push({ slug, source });
    report.categories.push(name);
  }
  for (const { slug, source } of newThemes) {
    const add = async (title, cards, group) => {
      const items = [];
      for (const card of cards ?? []) {
        const product = await addProduct(data, bySlug, card, categories);
        if (product && !items.includes(product)) items.push(product);
      }
      if (items.length) data.belts.push({ page: `category:${slug}`, title: squash(title), group, items });
    };
    for (const belt of windowVar(source, 'coursesBelt') ?? []) await add('Курсы', belt.attached_card_products, 'courses');
    for (const group of windowVar(source, 'categories') ?? [])
      for (const belt of group.belts ?? []) await add(belt.name ?? '', belt.attached_card_products, 'recordings');
  }

  // записи из карты сайта и ссылок
  const ids = await linkedRecordings();
  for (const url of await sitemap('recordings')) ids.add(url.split('/').pop());
  process.argv.slice(2).filter(a => /^\d+$/.test(a)).forEach(a => ids.add(a));
  for (const id of ids) {
    if (bySlug.has(`lecture-${id}`)) continue;
    let source;
    try { source = await get(`${BASE}/lectures/show/${id}`); } catch (e) { report.skipped.push(`запись ${id}: ${e.message.slice(-20)}`); continue; }
    const p = windowVar(source, 'product');
    const added = p && await addProduct(data, bySlug, {
      type: 'lecture', url: `/lectures/show/${id}`, name: p.name, categoryName: p.category?.name, lead: p.lead, card_image: p.card_image,
      price: Number(p.price) || 0, duration: Number(p.duration) || 0, rating: p.rating, reviews_count: Number(p.reviews_count) || 0,
    }, categories);
    if (!added) report.skipped.push(`запись ${id}: ${p ? `тема «${p.category?.name}»` : 'нет данных'}`);
    await sleep(120);
  }

  // страницы тех записей, у которых их ещё нет
  const paths = Object.fromEntries(data.courses.map(c => [c.title, c.kind === 'course' ? `/courses/${c.slug}` : `/lectures/show/${c.slug.replace('lecture-', '')}`]));
  const browser = await chromium.launch({ channel: 'chrome' });
  const offline = await browser.newPage();
  await offline.route('**/*', r => r.abort());
  for (const product of data.courses.filter(c => c.kind === 'recording')) {
    const url = `/lectures/show/${product.slug.replace('lecture-', '')}`;
    const file = path.join(PAGES, fileFor(url));
    try { await access(file); continue; } catch { /* ещё нет */ }
    try {
      const { html, title } = await offline.evaluate(clean, { html: await get(BASE + url), paths });
      await writeFile(file, pack({ kind: 'legacy', css: 'product', title, html: await scopeInlineStyles(html) }));
      report.pages++;
    } catch (e) { report.skipped.push(`${url}: ${e.message.split('\n')[0]}`); }
    await sleep(120);
  }
  // практикум вне списка на /edu: страница собирается их скриптом, поэтому открываем
  const rendered = ['/edu/picasso'];
  const live = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
  await live.route('**/*', r => /mc\.yandex|mindbox|facebook|amplitude|tawk|advcake|googletag|recaptcha/.test(r.request().url()) || !['GET', 'HEAD'].includes(r.request().method()) ? r.abort() : r.continue());
  for (const url of rendered) {
    const file = path.join(PAGES, fileFor(url));
    try { await access(file); continue; } catch { /* ещё нет */ }
    const page = await live.newPage();
    await page.goto(BASE + url, { waitUntil: 'load', timeout: 90000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await page.evaluate(async () => { for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 60000); y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } });
    await page.waitForTimeout(1200);
    const { html, title } = await offline.evaluate(clean, { html: await page.content(), paths });
    await writeFile(file, pack({ kind: 'legacy', css: 'main', title, html: await scopeInlineStyles(html) }));
    report.pages++;
    await page.close();
  }
  await browser.close();

  report.recordings = data.courses.length - JSON.parse(await readFile(CATALOG, 'utf8')).courses.length;
  await writeFile(CATALOG, JSON.stringify(data, null, 1) + '\n');
  console.log(JSON.stringify(report, null, 1));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await addMissing();
