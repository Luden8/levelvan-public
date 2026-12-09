// Страницы курсов: лендинг (блоки Tilda) и данные общих блоков.
// Лендинг сохраняется сжатым в web/src/content/landings, остальное — в catalog.json.
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { squash } from './order.mjs';
import { get, windowVar, sleep, BASE } from './http.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LANDINGS = path.join(ROOT, 'web/src/content/landings');
const VENDOR = path.join(ROOT, 'web/public/vendor/tilda');
const PHOTOS = path.join(ROOT, 'web/public/media/lecturers');
// Библиотеки раскладки и анимации Tilda, в порядке их подключения. Аналитика и формы не берутся.
export const LIBS = ['jquery-1.10.2', 'tilda-scripts-3.0', 'tilda-animation-2.0', 'tilda-zero-1.1', 'tilda-zero-1.2',
  'tilda-animation-ext-1.0', 'tilda-animation-sbs-1.0', 'tilda-zero-scale-1.0', 'hammer', 'tilda-slds-1.4',
  'tilda-zero-gallery-1.0', 'tilda-zero-gallery-2.0', 'tilda-zero-video-1.0', 'tilda-zero-tooltip-1.0', 'tilda-zero-tooltip-1.1'];
const SLOTS = ['course_stats_app', 'review_slider_app', 'course-program', 'how_course_works_app', 'enroll_course_app'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

// Выполняется в браузере: разбор без исполнения чужих скриптов.
export function parseTilda({ source, slots }) {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const text = el => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const paragraphs = html => {
    const body = new DOMParser().parseFromString(String(html ?? '').replace(/<\/(p|li|div|h\d)>|<br\s*\/?>/g, '$&\n'), 'text/html').body;
    return body.textContent.split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  };
  const stars = el => el?.querySelectorAll('.rating-float__star--gold').length || 5;

  const slider = doc.querySelector('.reviews-slider');
  const panes = [...(slider?.querySelectorAll('.reviews-slider__top-pane') ?? [])].map(p => [text(p.querySelector('.label')), text(p.querySelector('.fsz-32'))]);
  const pane = name => Number((panes.find(([label]) => label.toLowerCase().includes(name))?.[1] ?? '').replace(',', '.').replace(/[^\d.]/g, '')) || 0;
  const featured = [...(slider?.querySelectorAll('.reviews-slider__item') ?? [])].map(item => {
    const message = item.querySelector('.reviews-slider__message');
    const clone = message?.cloneNode(true);
    clone?.querySelectorAll('a, button, .rating-float').forEach(e => e.remove());
    const rest = item.cloneNode(true);
    rest.querySelector('.reviews-slider__message')?.remove();
    const [author, lecture] = text(rest).split(/\s+о лекции\s+/);
    return { author, lecture: (lecture ?? '').replace(/^«|»$/g, ''), stars: stars(item), text: text(clone), date: '', featured: true };
  });
  const listed = [...doc.querySelectorAll('.product__reviews .js-reviews-item')].map(item => ({
    author: text(item.querySelector('.reviews__item-info-wrap .fsz-xs div')),
    date: text(item.querySelector('.reviews__date')),
    lecture: text(item.querySelector('.reviews__title')).replace(/^Лекция\s*«|»$/g, ''),
    stars: stars(item),
    text: text(item.querySelector('.reviews__message')),
    featured: false,
  }));
  const program = [];
  const lecturerName = text(slider?.querySelector('.lecturer-info__name'));
  const result = {
    lecturerName,
    reviews: [...featured, ...listed].filter(r => r.author && r.text),
    lecturer: slider ? { rating: pane('рейтинг'), reviewsCount: pane('отзыв'), lecturesCount: pane('лекц'), photo: slider.querySelector('.reviews-slider__lector_avatar img')?.getAttribute('src') ?? '' } : null,
    program,
    paragraphs: null,
    landing: null,
  };

  const records = doc.getElementById('allrecords');
  if (!records) return result;
  records.querySelectorAll('script, noscript, link, input[type=hidden]').forEach(e => e.remove());
  const walker = doc.createTreeWalker(records, NodeFilter.SHOW_COMMENT);
  const comments = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach(c => c.remove());
  records.querySelectorAll('form').forEach(f => { f.removeAttribute('action'); f.setAttribute('data-lv-form', ''); });
  records.querySelectorAll('*').forEach(el => [...el.attributes].filter(a => a.name.startsWith('on')).forEach(a => el.removeAttribute(a.name)));

  const abs = v => (v && v.startsWith('/') && !v.startsWith('//') ? 'https://levelvan.ru' + v : v);
  // отложенная загрузка: настоящий адрес подставляется сразу
  records.querySelectorAll('[data-original], [data-content-cover-bg]').forEach(el => {
    const url = abs(el.getAttribute('data-original') || el.getAttribute('data-content-cover-bg'));
    if (!url) return;
    if (el.tagName === 'IMG') { el.setAttribute('src', url); el.setAttribute('loading', 'lazy'); }
    else el.setAttribute('style', `${(el.getAttribute('style') ?? '').replace(/background-image\s*:\s*url\([^)]*\)\s*;?/g, '')};background-image:url('${url.replace(/'/g, '%27')}')`);
  });
  records.querySelectorAll('[src], [poster]').forEach(el => { for (const a of ['src', 'poster']) if (el.hasAttribute(a)) el.setAttribute(a, abs(el.getAttribute(a))); });
  records.querySelectorAll('a[href]').forEach(a => a.setAttribute('href', a.getAttribute('href').replace(/^https?:\/\/(www\.)?levelvan\.ru(?=\/|$)/, '') || '/'));
  // к кнопке записи их приложение добавляет сердечко; пустые кнопки это «в подарок», их не трогаем
  records.querySelectorAll('a.tn-atom[href="#fillform"]').forEach(a => {
    if (text(a) !== 'Записаться на курс') return;
    const group = doc.createElement('div');
    group.className = 'lv-fill';
    group.innerHTML = '<a href="#fillform">Записаться на курс</a><button type="button" data-lv-favorite aria-label="В избранное">♥</button>';
    a.replaceWith(group);
  });

  const segments = [];
  for (const record of records.children) {
    const mount = record.querySelector('[id$="_app"], #course-program');
    if (mount) {
      if (slots.includes(mount.id)) segments.push({ slot: mount.id, theme: mount.getAttribute('data-theme') ?? '' });
      continue;
    }
    // вопросы свёрстаны на их Tailwind, поэтому забираем только тексты
    const faq = [...record.querySelectorAll('details')].map(d => ({
      question: text(d.querySelector('summary')),
      answer: text({ textContent: [...d.children].filter(c => c.tagName !== 'SUMMARY').map(c => c.textContent).join(' ') }),
    }));
    if (faq.length && record.textContent.includes('Вопросы и ответы')) {
      segments.push({ slot: 'faq', theme: '', items: faq });
      continue;
    }
    if (!segments.length || segments.at(-1).slot) segments.push({ html: '' });
    segments.at(-1).html += record.outerHTML.replace(/\s{2,}/g, ' ');
  }
  const attrs = Object.fromEntries([...records.attributes].filter(a => a.name.startsWith('data-tilda') && !/formskey|stat|root/.test(a.name)).map(a => [a.name, a.value]));
  const styles = [...doc.querySelectorAll('link[rel=stylesheet]')].map(l => l.getAttribute('href')).filter(h => /tilda/.test(h) && !/_off(\?|$)/.test(h));
  const libs = [...doc.querySelectorAll('script[src*="tildacdn.com/js/"]')].map(s => s.getAttribute('src').split('/').pop().replace(/(\.min)?\.js.*$/, ''));
  result.landing = { attrs, segments, styles, libs };
  return result;
}

const date = value => {
  const m = /(\d+)\s+(\S+)\s+(\d{4})/.exec(value ?? '');
  const month = m ? MONTHS.indexOf(m[2]) : -1;
  return month < 0 ? null : `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}T12:00:00+03:00`;
};

export const pack = value => gzipSync(JSON.stringify(value), { level: 9 });

/** Лендинг Tilda с его стилями: общие файлы складываются в vendor, стили страницы внутрь. */
export async function tildaContent({ styles, libs, segments, attrs }, sharedCss) {
  const shared = [];
  let css = '';
  for (const href of styles) {
    const url = new URL(href, BASE).href;
    const name = url.split('/').pop().split('?')[0].replace('.min.css', '.css');
    // удалённые у Tilda файлы не получает и действующий сайт: пропускаем
    const body = sharedCss.has(name) ? '' : await get(url).catch(e => { console.log('  нет стиля', e.message.slice(-70)); return null; });
    if (body === null) continue;
    if (name.startsWith('tilda-blocks-page')) css += body;
    else {
      if (!sharedCss.has(name)) {
        sharedCss.set(name, true);
        await writeFile(path.join(VENDOR, name), body.replace(/url\((['"]?)(?!data:|https?:|\/\/)/g, 'url($1https://static.tildacdn.com/css/'));
      }
      shared.push(name);
    }
  }
  return { attrs, css: css.replace(/<\/style/gi, ''), shared, libs: LIBS.filter(l => libs.includes(l)), segments };
}

export async function enrichCourses(data) {
  for (const dir of [LANDINGS, VENDOR, PHOTOS]) { await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true }); }
  for (const lib of LIBS) await writeFile(path.join(VENDOR, `${lib}.js`), await get(`https://static.tildacdn.com/js/${lib}.min.js`));

  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.route('**/*', r => r.abort());

  const lecturers = new Map(data.lecturers.map(l => [l.id, l]));
  const byName = new Map(data.lecturers.map(l => [l.name, l]));
  const slugs = new Set(data.courses.map(c => c.slug));
  const sharedCss = new Map();
  const courses = data.courses.filter(c => c.kind === 'course');
  let done = 0, landings = 0;
  const failed = [];

  for (const course of courses) {
    try {
      const source = await get(`${BASE}/courses/${course.slug}`);
      const parsed = await page.evaluate(parseTilda, { source, slots: SLOTS });
      const product = windowVar(source, 'product') ?? {};
      const program = windowVar(source, 'courseProgram') ?? [];
      course.subtitle = squash(product.subtitle);
      course.about = squash(product.lead) || course.about;
      course.rating = Number(windowVar(source, 'averageStarsRating') ?? /window\.averageStarsRating\s*=\s*([\d.]+)/.exec(source)?.[1]) || course.rating;
      course.ratingsCount = Number(/window\.starsVotesAmount\s*=\s*(\d+)/.exec(source)?.[1]) || course.ratingsCount;
      if (program.length) {
        course.lessons = [];
        for (const lesson of program) {
          const body = await page.evaluate(h => (new DOMParser().parseFromString(String(h).replace(/<\/(p|li|div)>|<br\s*\/?>/g, '$&\n'), 'text/html').body.textContent || '').split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n'), lesson.description ?? '');
          course.lessons.push([squash(lesson.name), (body || squash(lesson.subtitle)).slice(0, 1500)]);
        }
      }
      {
        const name = squash(program.find(l => l.lecturer_name)?.lecturer_name) || squash(parsed.lecturerName);
        if (name) {
          if (!byName.has(name)) {
            const added = { id: `x${lecturers.size + 100}`, name, rating: 0, reviewsCount: 0, title: '', bio: '' };
            byName.set(name, added);
            lecturers.set(added.id, added);
          }
          course.lecturer = byName.get(name).id;
        }
      }
      const options = (windowVar(source, 'options') ?? []).filter(o => o.isActive !== false && o.price > 0);
      if (options.length) course.tariffs = options
        .sort((a, b) => Number(b.period === -1) - Number(a.period === -1))
        .map((o, i) => ({ code: `t${i + 1}`, name: squash(o.name), features: (o.content ?? []).map(squash).filter(Boolean), rubles: o.price, popular: i === 0, period: o.period ?? 0 }));
      course.bundle = (windowVar(source, 'courseBundle') ?? []).map(p => String(p.url ?? '').split('/').filter(Boolean).pop()).filter(s => slugs.has(s)).slice(0, 3);
      course.reviews = parsed.reviews.map(r => ({ ...r, date: date(r.date) }));

      const lecturer = lecturers.get(course.lecturer);
      if (lecturer && parsed.lecturer?.reviewsCount) {
        Object.assign(lecturer, { rating: parsed.lecturer.rating || lecturer.rating, reviewsCount: parsed.lecturer.reviewsCount, lecturesCount: parsed.lecturer.lecturesCount });
        if (parsed.lecturer.photo && !lecturer.photo) {
          const file = `${lecturer.id}.webp`;
          await sharp(await get(new URL(parsed.lecturer.photo, BASE).href, 'buffer')).resize(200, 200, { fit: 'cover' }).webp({ quality: 80 }).toFile(path.join(PHOTOS, file))
            .then(() => { lecturer.photo = `/media/lecturers/${file}`; })
            .catch(() => {});
        }
      }

      if (parsed.landing) {
        await writeFile(path.join(LANDINGS, `${course.slug}.json.gz`), pack(await tildaContent(parsed.landing, sharedCss)));
        landings++;
      }
    } catch (e) {
      failed.push(course.slug);
      console.log('  ', course.slug, e.message.split('\n')[0]);
    }
    if (++done % 25 === 0) console.log(`  курсы ${done}/${courses.length}`);
    await sleep(120);
  }
  await browser.close();
  const used = new Set(data.courses.map(c => c.lecturer));
  data.lecturers = [...lecturers.values()].filter(l => used.has(l.id));
  console.log(JSON.stringify({ landings, failed, reviews: data.courses.reduce((n, c) => n + (c.reviews?.length ?? 0), 0), lecturerPhotos: data.lecturers.filter(l => l.photo).length }));
}

// Запуск отдельно: дополняет уже перенесённый каталог, не трогая подборки.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = path.join(ROOT, 'api/internal/seed/catalog.json');
  const data = JSON.parse(await readFile(file, 'utf8'));
  await enrichCourses(data);
  await writeFile(file, JSON.stringify(data, null, 1) + '\n');
}
