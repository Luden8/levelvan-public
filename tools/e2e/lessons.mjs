// Уроки в браузере: чтение перенесённого и создание своего через админку.
// Созданный урок в конце удаляется из локальной базы.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const out = process.argv[2] ?? `${tmpdir()}/levelvan-e2e`, base = 'http://127.0.0.1:3100';
const root = fileURLToPath(new URL('../..', import.meta.url));
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, extra); };
const seen = loc => loc.first().waitFor({ timeout: 8000 }).then(() => true, () => false);
const errors = [];
const open = async () => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  // картинки и видео лежат на чужих серверах: тесту они не нужны
  await ctx.route('**/*', r => (new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort()));
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => m.type() === 'error' && !/status of 404|ERR_FAILED|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return p;
};
const email = `lessons-${Date.now()}@example.com`, series = `e2e-${Date.now()}`, path = `${series}/intro`;

// --- перенесённый урок ---
const guest = await open();
await guest.goto(`${base}/pcontent/socrates-6/znakomstvo`, { waitUntil: 'networkidle' });
check('imported lesson opens', await seen(guest.getByRole('heading', { level: 1, name: /Сократ остался в истории/ })));
await guest.locator('.mx-prose a.mx-term').first().click();
check('term card opens', await seen(guest.locator('.mx-tip .mx-tip__d')));
await guest.keyboard.press('Escape');
await guest.locator('.mx-prose [data-video-src]').first().click();
check('video starts on click', (await guest.locator('.mx-prose iframe[src^="https://kinescope.io/embed/"]').count()) === 1);
const answer = async () => {
  const q = guest.locator('.mx-q').first();
  await q.locator('.mx-opt[data-ok="1"]').click();
  return guest.locator('[data-mx-right]').textContent();
};
check('quiz counts the answer', (await answer()) === '1');
// уход без перезагрузки и возврат: обработчики не должны задвоиться
await guest.getByRole('banner').getByRole('link', { name: 'Лекторы' }).first().click();
await guest.waitForURL(`${base}/lecturers`);
await guest.goBack({ waitUntil: 'networkidle' });
await guest.locator('.mx.mx-js').waitFor();
check('quiz works once after navigating back', (await answer()) === '1');
// чужие серверы тесту закрыты: картинка может прийти только из нашей копии
if (existsSync(`${root}/web/public/upload`)) {
  await guest.goto(`${base}/pcontent/confucianstvo-6/history`, { waitUntil: 'networkidle' });
  const picture = guest.locator('.mx-gal img').first();
  await picture.scrollIntoViewIfNeeded();
  const loaded = await guest.waitForFunction(() => document.querySelector('.mx-gal img').naturalWidth > 0, null, { timeout: 8000 }).then(() => true, () => false);
  check('picture comes from our copy', loaded && (await picture.getAttribute('src')).startsWith('/upload/'));
}
check('unknown lesson is 404', (await guest.goto(`${base}/pcontent/no/such`)).status() === 404);

// --- админка ---
await guest.goto(`${base}/admin/lessons`);
check('guest is asked to log in', /auth=login/.test(guest.url()), guest.url());

const p = await open();
await p.goto(`${base}/?auth=register&next=/account`, { waitUntil: 'networkidle' });
const dlg = p.getByRole('dialog');
await dlg.getByLabel('Имя и фамилия').fill('Ольга Редактор');
await dlg.getByLabel('Email').fill(email);
await dlg.getByLabel('Придумайте пароль').fill('correct horse');
await dlg.getByRole('checkbox', { name: /Я принимаю/ }).check();
await dlg.getByRole('checkbox', { name: /Я даю согласие/ }).check();
await dlg.getByRole('button', { name: 'Зарегистрироваться' }).click();
await p.waitForURL(`${base}/account`);
check('ordinary user gets 404', (await p.goto(`${base}/admin/lessons`)).status() === 404);
const make = target => execFileSync('make', [target, `EMAIL=${email}`], { cwd: root, stdio: 'pipe' });
make('admin');

try {
  await p.goto(`${base}/admin/lessons`, { waitUntil: 'networkidle' });
  await p.getByRole('searchbox', { name: 'Найти урок' }).fill('socrates-6');
  await p.getByRole('button', { name: 'Найти' }).click();
  check('search finds imported lessons', await seen(p.getByRole('link', { name: /Сократ остался/ })));

  // предпросмотр перенесённого совпадает со страницей читателя
  await p.getByRole('link', { name: /Сократ остался/ }).click();
  await p.waitForURL(/socrates-6/);
  await p.getByRole('button', { name: 'Предпросмотр' }).click();
  const markup = page => page.locator('.mx[data-mx-article] .mx-prose').innerText();
  const previewText = await markup(p);
  await guest.goto(`${base}/pcontent/socrates-6/znakomstvo`, { waitUntil: 'networkidle' });
  check('preview shows the same text as the page', previewText === (await markup(guest)));

  await p.goto(`${base}/admin/lessons`, { waitUntil: 'networkidle' });
  await p.getByLabel('Название', { exact: true }).fill('Проверочный урок');
  await p.getByLabel('Адрес после /pcontent/').fill(path);
  await p.getByRole('button', { name: 'Создать черновик' }).click();
  await p.waitForURL(new RegExp(series));
  await p.waitForLoadState('networkidle');
  check('draft is hidden from readers', (await guest.goto(`${base}/pcontent/${path}`)).status() === 404);

  const select = async (box, word) => box.evaluate((el, word) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const at = walker.currentNode.textContent.indexOf(word);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(walker.currentNode, at); range.setEnd(walker.currentNode, at + word.length);
      el.focus(); getSelection().removeAllRanges(); getSelection().addRange(range);
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      return;
    }
    throw new Error('no word ' + word);
  }, word);

  await p.getByRole('button', { name: 'Добавить термин' }).click();
  await p.getByLabel('Термин', { exact: true }).fill('Майевтика');
  await p.getByLabel('Объяснение', { exact: true }).fill('Искусство помогать рождаться мысли');
  await p.getByLabel('Заголовок (с ним раздел попадает в оглавление)').fill('Как он спорил');
  const text = p.getByRole('textbox', { name: 'Текст', exact: true });
  await text.click();
  await p.keyboard.type('Сократ задавал вопросы, это майевтика.');
  await select(text, 'вопросы');
  await p.getByRole('toolbar', { name: 'Оформление: Текст' }).getByRole('button', { name: 'Жирный' }).click();
  await select(text, 'майевтика');
  await p.getByLabel('Сделать выделенное термином').first().selectOption({ label: 'Майевтика' });
  await p.getByRole('button', { name: '+ Коротко' }).click();
  await p.getByRole('textbox', { name: 'Коротко', exact: true }).click();
  await p.keyboard.type('Спрашивать, а не поучать.');
  await p.getByRole('button', { name: 'Добавить пункт' }).click();
  await p.getByLabel('Пункт 1').fill('Вопросы важнее ответов');

  await p.getByRole('button', { name: 'Добавить вопрос' }).click();
  await p.getByLabel('Вопрос', { exact: true }).fill('Что делал Сократ?');
  await p.getByLabel('Где перечитать при ошибке').selectOption({ label: 'Как он спорил' });
  for (const [i, v] of ['Спрашивал', 'Писал книги', 'Молчал'].entries()) await p.getByLabel(`Вариант ${i + 1}`, { exact: true }).fill(v);
  await p.getByLabel('Объяснение к варианту 2').fill('Книг он не писал.');

  // пустой термин отклоняется, набранное остаётся
  await p.getByRole('button', { name: 'Добавить термин' }).click();
  await p.getByRole('button', { name: 'Сохранить' }).click();
  check('error is shown', await seen(p.getByText('У каждого термина должны быть название и объяснение.')));
  check('typed text is kept', (await text.innerText()).includes('Сократ задавал вопросы'));
  await p.getByRole('button', { name: 'Удалить: термин' }).last().click();

  await p.getByRole('checkbox', { name: 'Опубликован' }).check();
  await p.getByRole('button', { name: 'Сохранить' }).click();
  check('lesson saved', await seen(p.getByText('Сохранено.')));
  await p.screenshot({ path: `${out}/lesson-editor.png`, fullPage: true });

  await p.reload({ waitUntil: 'networkidle' });
  check('text survives reload', (await p.getByRole('textbox', { name: 'Текст', exact: true }).innerHTML()).includes('<b>вопросы</b>'));

  check('published lesson opens', (await guest.goto(`${base}/pcontent/${path}`, { waitUntil: 'networkidle' })).status() === 200);
  check('contents list the section', await seen(guest.locator('.mx-toc a', { hasText: 'Как он спорил' })));
  check('bold survives', (await guest.locator('.mx-prose b', { hasText: 'вопросы' }).count()) === 1);
  await guest.locator('.mx-prose a.mx-term').click();
  check('own term opens a card', await seen(guest.getByText('Искусство помогать рождаться мысли').first()));
  await guest.keyboard.press('Escape');
  await guest.locator('.mx-opt', { hasText: 'Писал книги' }).click();
  check('wrong answer is explained', await seen(guest.getByText('Книг он не писал.')));
  check('score names what to reread', await seen(guest.locator('.mx-reread a', { hasText: 'Как он спорил' })));
  await guest.screenshot({ path: `${out}/lesson-own.png`, fullPage: true });

  for (const width of [320, 390]) {
    const bad = [];
    for (const [page, url] of [[p, `/admin/lessons`], [p, `/admin/lessons/${path}`], [guest, `/pcontent/${path}`], [guest, '/pcontent/socrates-6/znakomstvo'], [guest, '/pcontent/confucianstvo-6/history']]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(base + url, { waitUntil: 'networkidle' });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 0) bad.push(`${url}:${over}`);
    }
    check(`no horizontal scroll at ${width}`, bad.length === 0, bad.join(' '));
  }
} finally {
  make('admin-revoke');
  execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'levelvan', '-d', 'levelvan', '-c', `DELETE FROM articles WHERE path = '${path}'`], { cwd: root, stdio: 'pipe' });
}
check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await b.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exitCode = failed ? 1 : 0;
