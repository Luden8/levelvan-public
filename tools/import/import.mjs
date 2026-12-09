// Переносит каталог действующего сайта в демо-данные проекта.
// Только читает: все запросы, кроме GET/HEAD, и счётчики блокируются.
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { domOrder, sortLike, squash } from './order.mjs';
import { get, windowVar, BASE } from './http.mjs';
import { enrichCourses } from './courses.mjs';
import { importSections } from './sections.mjs';
import { importPages } from './pages.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MEDIA = path.join(ROOT, 'web/public/media');
const CATEGORIES = [
  ['history', 'История'], ['regions', 'Страны'], ['how-world-works', 'Устройство мира'], ['thinking', 'Мышление'],
  ['soft-skills', 'Навыки'], ['music', 'Музыка'], ['art', 'Искусство'], ['photo', 'Фотография'], ['arch', 'Архитектура'],
  ['kino', 'Кино'], ['wine', 'Вино'], ['philosophy', 'Философия'], ['religion', 'Религия'], ['literature', 'Литература'],
  ['psychology', 'Психология'], ['health', 'Здоровье'], ['fashion', 'Мода'], ['design', 'Дизайн'], ['cooking', 'Кулинария'],
];
// Темы без места в шапке, а также товары вне подборок догружает missing.mjs — в конце импорта.
const slugByName = Object.fromEntries(CATEGORIES.map(([slug, name]) => [name, slug]));

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
await ctx.route('**/*', route => {
  const req = route.request();
  if (/mc\.yandex|mindbox|facebook|amplitude|tawk|advcake|googletag|recaptcha/.test(req.url()) || !['GET', 'HEAD'].includes(req.method())) return route.abort();
  return route.continue();
});
const page = await ctx.newPage();

const products = new Map(); // slug -> данные карточки
const overlay = new Map(); // название -> цвет подписи на обложке
const belts = [];

function slugOf(p) {
  return p.type === 'course' ? p.url.split('/').filter(Boolean).pop() : `lecture-${p.url.split('/').filter(Boolean).pop()}`;
}

let order = new Map(); // порядок на последней открытой странице

function addBelt(pageName, title, list, extra = {}) {
  const items = [];
  for (const p of sortLike(list ?? [], order.get(squash(title)), p => p.name)) {
    if (!['course', 'lecture'].includes(p.type) || !p.url) continue;
    const slug = slugOf(p);
    if (!products.has(slug)) products.set(slug, p);
    if (!items.includes(slug)) items.push(slug);
  }
  if (items.length) belts.push({ page: pageName, title: squash(title), ...extra, items });
}

async function open(url) {
  await page.goto(BASE + url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForSelector('.product-card .image-overlay', { timeout: 15000 });
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 900) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); }
  });
  await page.waitForTimeout(1500);
  const colors = await page.evaluate(() => [...document.querySelectorAll('.product-card .image-overlay')].map(el => [el.textContent, el.style.color]));
  for (const [title, color] of colors) if (color) overlay.set(squash(title), color);
  order = await domOrder(page);
  return page.content();
}

console.log('главная');
let html = await open('/');
const bannerSource = await get(BASE + '/');
for (const belt of windowVar(html, 'customBelts') ?? windowVar(bannerSource, 'customBelts')) addBelt('home', belt.name, belt.attached_card_products);
const colors = {};
for (const group of windowVar(bannerSource, 'categories')) {
  const slug = slugByName[squash(group.name)];
  if (!slug) { console.log('  незнакомая тема', group.name); continue; }
  colors[slug] = group.color;
  addBelt('home', group.name, group.belts.flatMap(b => b.attached_card_products), { category: slug });
}

console.log('каталог');
await open('/bigcourses');
for (const belt of windowVar(await get(BASE + '/bigcourses'), 'customBelts')) addBelt('catalog', belt.name, belt.attached_card_products);

for (const [slug, name] of CATEGORIES) {
  console.log('тема', name);
  order = new Map();
  try { await open(`/category/${slug}`); } catch (e) { console.log('  без карточек:', e.message.split('\n')[0]); }
  const source = await get(`${BASE}/category/${slug}`);
  for (const belt of windowVar(source, 'coursesBelt') ?? []) addBelt(`category:${slug}`, 'Курсы', belt.attached_card_products, { group: 'courses' });
  for (const group of windowVar(source, 'categories') ?? [])
    for (const belt of group.belts ?? []) addBelt(`category:${slug}`, belt.name ?? '', belt.attached_card_products, { group: 'recordings' });
}

// лекторы: имя, тема, рейтинг и описание со страницы списка
await page.goto(BASE + '/lecturers', { waitUntil: 'load' });
const lecturerCards = await page.evaluate(() => [...document.querySelectorAll('.lecturer-card')].map(card => ({
  id: card.querySelector('a[href*="/lecturer/"]')?.getAttribute('href').split('/').pop(),
  name: card.querySelector('.lecturer-card__name')?.textContent.replace(/\s+/g, ' ').trim(),
  rating: Number(card.querySelector('.lecturer-card__rating')?.textContent.trim().replace(',', '.')) || 0,
  reviewsCount: Number(card.querySelector('.lecturer-card__stats > :last-child')?.textContent.replace(/\D/g, '')) || 0,
  title: card.querySelector('.lecturer-card__category')?.textContent.trim() ?? '',
  bio: card.querySelector('.lecturer-card__desc, .lecturer-card__description, .lecturer-card__text')?.textContent.replace(/\s+/g, ' ').trim()
    ?? '',
})).filter(l => l.id && l.name));

await page.goto(BASE + '/courses/artistscourse', { waitUntil: 'load' });
await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
const faq = await page.evaluate(() => [...document.querySelectorAll('details')].map(d => {
  const q = d.querySelector('summary')?.textContent.replace(/\s+/g, ' ').trim();
  const a = [...d.children].filter(c => c.tagName !== 'SUMMARY').map(c => c.textContent).join(' ').replace(/\s+/g, ' ').trim();
  return { question: q, answer: a };
}).filter(x => x.question?.endsWith('?') && x.answer));

await rm(MEDIA, { recursive: true, force: true });
await mkdir(path.join(MEDIA, 'cards'), { recursive: true });

console.log(`товаров: ${products.size}, читаю страницы курсов и обложки`);
const courses = [];
let done = 0, missingImages = 0;
for (const [slug, card] of products) {
  const course = {
    slug,
    kind: card.type === 'course' ? 'course' : 'recording',
    title: squash(card.name),
    subtitle: '',
    category: slugByName[squash(card.categoryName)] ?? '',
    lecturer: '',
    about: squash(card.lead),
    cover: { palette: 'night', motif: 'circles' },
    image: '',
    titleColor: overlay.get(squash(card.name)) ?? 'rgb(255, 255, 255)',
    startsAt: null,
    baseRubles: card.price ?? 0,
    durationMin: card.duration ?? 0,
    rating: Number(card.rating) || 0,
    ratingsCount: card.reviews_count ?? 0,
    lessons: [],
    tariffs: [],
  };
  if (course.kind === 'course' && !card.isPassedCourse && !card.isRecording) course.startsAt = card.courseStartEvent?.time ?? null;
  if (!course.lessons.length) course.lessons = [[course.title, '']];
  if (!course.tariffs.length)
    course.tariffs = [{ code: 't1', name: course.kind === 'course' ? 'Доступ к курсу' : 'Запись лекции', features: [], rubles: course.baseRubles, popular: false }];
  if (!course.category) { console.log('  без темы, пропущен:', slug, card.categoryName); continue; }

  const imageUrl = card.card_image || (card.description_image && BASE + card.description_image);
  if (imageUrl) {
    try {
      const file = `cards/${slug.replace(/[^\w-]/g, '_')}.webp`;
      await sharp(await get(new URL(imageUrl, BASE).href, 'buffer')).resize(520, 520, { fit: 'cover' }).webp({ quality: 78 }).toFile(path.join(MEDIA, file));
      course.image = `/media/${file}`;
    } catch (e) { missingImages++; console.log('   обложка', slug, e.message.slice(0, 80)); }
  }
  courses.push(course);
  if (++done % 50 === 0) console.log(`  ${done}/${products.size}`);
}

// баннер главной: самодостаточный блок оригинала со своими стилями
const from = bannerSource.lastIndexOf('<style', bannerSource.indexOf('class="main-banner'));
const open_ = bannerSource.indexOf('<div class="main-banner');
let banner = '';
if (open_ > 0) {
  let depth = 0, end = open_;
  for (const m of bannerSource.slice(open_).matchAll(/<(\/?)div\b[^>]*>/g)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) { end = open_ + m.index + m[0].length; break; }
  }
  banner = bannerSource.slice(from, end);
  await mkdir(path.join(MEDIA, 'banner'), { recursive: true });
  const refs = new Set([...banner.matchAll(/(?:url\(\s*['"]?|src=")((?:https?:\/\/|\/)[^'")\s]+)/g)].map(m => m[1]));
  for (const ref of refs) {
    const name = path.basename(new URL(ref, BASE).pathname);
    await writeFile(path.join(MEDIA, 'banner', name), await get(new URL(ref, BASE).href, 'buffer'));
    banner = banner.split(ref).join(`/media/banner/${name}`);
  }
  banner = banner.replace(/<script[\s\S]*?<\/script>/g, '').replace(/\son\w+="[^"]*"/g, '').replace(/<a([^>]*?)href="[^"]*"/g, '<a$1href="#belts"');
}
await mkdir(path.join(MEDIA, 'blocks'), { recursive: true });
const blocks = ['https://levelvan.ru/upload/media/sbsc-culture.png', 'https://levelvan.ru/upload/media/logo-shadow.png', 'https://levelvan.ru/upload/media/bf2026barbg.webp',
  ...['what-is-l1-bg', 'bf-lecturer', 'bf-like', 'bf-many'].map(n => `https://admin.levelvan.ru/upload/media/${n}.png`)];
for (const url of blocks) {
  const name = path.basename(url).replace(/\.\w+$/, '.webp');
  await sharp(await get(url, 'buffer')).webp({ quality: 82 }).toFile(path.join(MEDIA, 'blocks', name)).catch(e => console.log(name, e.message));
}
await browser.close();

const known = new Set(courses.map(c => c.slug));
const data = {
  promo: { title: 'Черная пятница', subtitle: 'Главная распродажа года', discountPercent: 35, tiers: [35, 40, 50] },
  categories: CATEGORIES.map(([slug, name]) => ({ slug, name, color: colors[slug] ?? '' })),
  lecturers: lecturerCards,
  faq,
  reviews: [],
  courses,
  belts: belts.map(b => ({ ...b, items: b.items.filter(s => known.has(s)) })).filter(b => b.items.length),
};
await enrichCourses(data);
await importSections(data);
await importPages(data);
await writeFile(path.join(ROOT, 'api/internal/seed/catalog.json'), JSON.stringify(data, null, 1) + '\n');
await mkdir(path.join(ROOT, 'web/src/content'), { recursive: true });
await writeFile(path.join(ROOT, 'web/src/content/home-banner.html'), banner + '\n');
console.log(JSON.stringify({
  courses: courses.filter(c => c.kind === 'course').length,
  recordings: courses.filter(c => c.kind === 'recording').length,
  lecturers: data.lecturers.length,
  belts: data.belts.length,
  faq: faq.length,
  missingImages,
  bannerBytes: banner.length,
}));
const { addMissing } = await import('./missing.mjs');
await addMissing();
