// Лекторы с профилями, расписание и подборки каталога записей → catalog.json.
// Запуск отдельно дополняет уже перенесённый каталог.
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { squash, sortLike } from './order.mjs';
import { get, windowVar, sleep, BASE } from './http.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PHOTOS = path.join(ROOT, 'web/public/media/lecturers');
const CARDS = path.join(ROOT, 'web/public/media/cards');
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

const isoDate = value => {
  const m = /(\d+)\s+(\S+)\s+(\d{4})/.exec(value ?? '');
  const month = m ? MONTHS.indexOf(m[2]) : -1;
  return month < 0 ? null : `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}T12:00:00+03:00`;
};

function parseList(source) {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const text = el => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  return [...doc.querySelectorAll('.lecturer-card')].map(card => {
    const link = card.querySelector('a[href*="/lecturer/"]');
    return {
      id: link?.getAttribute('href').split('/').pop(),
      name: text(card.querySelector('.lecturer-card__name')),
      title: text(card.querySelector('.lecturer-card__category')),
      color: card.querySelector('.lecturer-card__category')?.style.color ?? '',
      rating: Number(text(card.querySelector('.lecturer-card__rating')).replace(',', '.')) || 0,
      likes: Number(text(card.querySelector('.lecturer-card__likes')).replace(/\D/g, '')) || 0,
      bio: text(card.querySelector('.lecturer-card__descr')),
      image: /url\(['"]?([^'")]+)/.exec(card.querySelector('.lecturer-card__photo')?.getAttribute('style') ?? '')?.[1] ?? '',
      video: card.querySelector('a[href*="youtu"]')?.getAttribute('href') ?? '',
    };
  }).filter(l => l.id && l.name);
}

function parseProfile(source) {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const text = el => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  // из описания остаются только абзацы и выделения: чужие классы и стили не нужны
  const clean = node => {
    if (node.nodeType === 3) return node.textContent.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    if (node.nodeType !== 1) return '';
    const inner = [...node.childNodes].map(clean).join('');
    const tag = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', P: 'p', LI: 'li', UL: 'ul', OL: 'ul', DIV: 'p' }[node.tagName];
    if (node.tagName === 'BR') return '<br>';
    return tag ? (inner.trim() ? `<${tag}>${inner}</${tag}>` : '') : inner;
  };
  const info = doc.querySelector('.lecturer-info');
  const stats = Object.fromEntries([...doc.querySelectorAll('.lecturer-stat')].map(s => [text(s.querySelector('.lecturer-stat__label')).toLowerCase(), text(s.querySelector('.lecturer-stat__value'))]));
  const number = name => Number((Object.entries(stats).find(([k]) => k.startsWith(name))?.[1] ?? '').replace(',', '.').replace(/[^\d.]/g, '')) || 0;
  const bio = info?.querySelector('.lecturer-info__bio');
  const quote = doc.querySelector('.lecturer-quote__text');
  const aboutNode = quote?.closest('.lecturer-quote')?.parentElement?.querySelector(':scope > .lecturer-quote ~ *')
    ?? doc.querySelector('.lecturer-info__review, .lecturer-detail__text');
  return {
    headline: text(bio?.querySelector('h2, h3, strong, .fw-m')) || '',
    summary: text(bio),
    quote: text(quote),
    about: aboutNode ? clean(aboutNode).trim() : '',
    lecturesCount: number('лекц'),
    reviewsCount: number('отзыв'),
    rating: number('рейтинг'),
    reviews: [...doc.querySelectorAll('.js-reviews-item')].map(item => ({
      author: text(item.querySelector('.reviews__item-info-wrap .fsz-xs div')),
      date: text(item.querySelector('.reviews__date')),
      lecture: text(item.querySelector('.reviews__title')).replace(/^Лекция\s*«|»$/g, ''),
      stars: item.querySelectorAll('.rating-float__star--gold').length || 5,
      text: text(item.querySelector('.reviews__message')),
      featured: false,
    })).filter(r => r.author && r.text),
  };
}

// Как у них (getImageBottomBrightness): светлый низ обложки — подпись чёрная.
export async function titleColor(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let sum = 0, count = 0;
  for (let i = Math.floor(info.height * 0.75) * info.width * info.channels; i < data.length; i += info.channels, count++)
    sum += (299 * data[i] + 587 * data[i + 1] + 114 * data[i + 2]) / 1000;
  return sum / count > 128 ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)';
}

/** Товар из карточки подборки, если его ещё нет в каталоге. */
export async function addProduct(data, bySlug, card, categories) {
  if (!['course', 'lecture'].includes(card.type) || !card.url) return null;
  const last = card.url.split('/').filter(Boolean).pop();
  const slug = card.type === 'course' ? last : `lecture-${last}`;
  if (bySlug.has(slug)) return slug;
  const category = categories.get(squash(card.categoryName));
  if (!category) return null;
  const product = {
    slug, kind: card.type === 'course' ? 'course' : 'recording', title: squash(card.name), subtitle: '', category, lecturer: '',
    about: squash(card.lead), cover: { palette: 'night', motif: 'circles' }, image: '', titleColor: 'rgb(255, 255, 255)', startsAt: null,
    baseRubles: card.price ?? 0, durationMin: card.duration ?? 0, rating: Number(card.rating) || 0, ratingsCount: card.reviews_count ?? 0,
    lessons: [[squash(card.name), '']],
    tariffs: [{ code: 't1', name: card.type === 'course' ? 'Доступ к курсу' : 'Запись лекции', features: [], rubles: card.price ?? 0, popular: false }],
  };
  if (card.card_image) {
    const file = `${slug.replace(/[^\w-]/g, '_')}.webp`;
    await sharp(await get(new URL(card.card_image, BASE).href, 'buffer')).resize(520, 520, { fit: 'cover' }).webp({ quality: 78 }).toFile(path.join(CARDS, file))
      .then(async () => {
        product.image = `/media/cards/${file}`;
        product.titleColor = await titleColor(path.join(CARDS, file));
      }).catch(() => {});
  }
  data.courses.push(product);
  bySlug.set(slug, product);
  return slug;
}

export async function importSections(data) {
  await mkdir(PHOTOS, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.route('**/*', r => r.abort());

  // лекторы
  const list = await page.evaluate(parseList, await get(`${BASE}/lecturers`));
  const old = new Map(data.lecturers.map(l => [l.id, l]));
  const byName = new Map(list.map(l => [l.name, l]));
  console.log(`лекторов в списке: ${list.length}`);
  // курсы ссылались на временные номера лекторов: переводим на настоящие по имени
  for (const course of data.courses) {
    const known = old.get(course.lecturer);
    if (known && byName.has(known.name)) course.lecturer = byName.get(known.name).id;
  }
  const extra = data.lecturers.filter(l => !byName.has(l.name) && data.courses.some(c => c.lecturer === l.id)).map(l => ({ ...l, listed: false }));

  let done = 0;
  for (const lecturer of list) {
    try {
      const source = await get(`${BASE}/lecturer/${lecturer.id}`);
      const profile = await page.evaluate(parseProfile, source);
      Object.assign(lecturer, {
        headline: profile.headline, summary: profile.summary, quote: profile.quote, about: profile.about,
        lecturesCount: profile.lecturesCount, reviewsCount: profile.reviewsCount, rating: profile.rating || lecturer.rating,
        reviews: profile.reviews.map(r => ({ ...r, date: isoDate(r.date) })), listed: true,
      });
    } catch (e) { console.log('  лектор', lecturer.id, e.message.split('\n')[0]); lecturer.listed = true; }
    if (lecturer.image) {
      const file = `${lecturer.id}.webp`;
      await sharp(await get(new URL(lecturer.image, BASE).href, 'buffer')).resize(260, 260, { fit: 'cover' }).webp({ quality: 80 }).toFile(path.join(PHOTOS, file))
        .then(() => { lecturer.photo = `/media/lecturers/${file}`; }).catch(() => {});
    }
    delete lecturer.image;
    if (++done % 40 === 0) console.log(`  профили ${done}/${list.length}`);
    await sleep(100);
  }
  data.lecturers = [...list, ...extra];

  // расписание
  const events = windowVar(await get(`${BASE}/timetable`), 'allEvents') ?? [];
  const bySlug = new Map(data.courses.map(c => [c.slug, c]));
  const slugs = new Set(data.categories.map(c => c.slug));
  data.events = events.filter(e => slugs.has(e.category?.translit) && !e.lectureIsHidden).map(e => {
    const course = /\/courses\/([\w-]+)/.exec(e.url ?? '')?.[1];
    return {
      id: e.id,
      startsAt: `${e.date}T${e.time || '19:00'}:00+03:00`,
      type: e.type === 0 ? 'webinar' : e.type === 2 ? 'tour' : 'live',
      title: squash(e.name),
      category: e.category.translit,
      group: squash(e.category.in_groups?.[0]?.name),
      lecturer: squash(e.lecturerName),
      place: squash(e.meetingPointName),
      rubles: e.price ?? 0,
      course: course && bySlug.has(course) ? course : '',
      inCourse: Boolean(e.isCourse),
      filled: Boolean(e.isFilled),
    };
  });

  // каталог записей
  const categories = new Map(data.categories.map(c => [c.name, c.slug]));
  const source = await get(`${BASE}/recordings`);
  data.belts = data.belts.filter(b => b.page !== 'recordings');
  const addBelt = async (title, cards, extraFields = {}) => {
    const items = [];
    for (const card of cards ?? []) {
      const slug = await addProduct(data, bySlug, card, categories);
      if (slug && !items.includes(slug)) items.push(slug);
    }
    if (items.length) data.belts.push({ page: 'recordings', title: squash(title), ...extraFields, items });
  };
  for (const belt of windowVar(source, 'customBelts') ?? []) await addBelt(belt.name, belt.attached_card_products);
  for (const group of windowVar(source, 'categories') ?? []) {
    const slug = categories.get(squash(group.name));
    if (slug) await addBelt(group.name, group.belts.flatMap(b => b.attached_card_products), { category: slug });
  }

  await browser.close();
  console.log(JSON.stringify({
    lecturers: data.lecturers.length,
    lecturerReviews: data.lecturers.reduce((n, l) => n + (l.reviews?.length ?? 0), 0),
    events: data.events.length,
    recordingBelts: data.belts.filter(b => b.page === 'recordings').length,
    products: data.courses.length,
  }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = path.join(ROOT, 'api/internal/seed/catalog.json');
  const data = JSON.parse(await readFile(file, 'utf8'));
  await importSections(data);
  await writeFile(file, JSON.stringify(data, null, 1) + '\n');
}
