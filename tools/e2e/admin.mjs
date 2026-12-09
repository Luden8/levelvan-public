// Админка в браузере. Меняет локальный каталог и в конце возвращает как было.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const out = process.argv[2] ?? `${tmpdir()}/levelvan-e2e`, base = 'http://127.0.0.1:3100', api = 'http://127.0.0.1:8090';
const root = fileURLToPath(new URL('../..', import.meta.url));
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, extra); };
const seen = loc => loc.first().waitFor({ timeout: 8000 }).then(() => true, () => false);
const errors = [];
const open = async () => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text()));
  return p;
};
const signUp = async (page, mail) => {
  await page.goto(`${base}/?auth=register&next=/account`, { waitUntil: 'networkidle' });
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Имя и фамилия').fill('Ольга Админова');
  await dlg.getByLabel('Email').fill(mail);
  await dlg.getByLabel('Придумайте пароль').fill('correct horse');
  await dlg.getByRole('checkbox', { name: /Я принимаю/ }).check();
  await dlg.getByRole('checkbox', { name: /Я даю согласие/ }).check();
  await dlg.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await page.waitForURL(`${base}/account`);
};
const make = (target, mail) => execFileSync('make', [target, `EMAIL=${mail}`], { cwd: root, stdio: 'pipe' });
const email = `admin-${Date.now()}@example.com`, slug = 'empirecourse';

const guest = await open();
await guest.goto(`${base}/admin`);
check('guest is asked to log in', /auth=login&next=%2Fadmin/.test(guest.url()), guest.url());

const p = await open();
await signUp(p, email);
check('ordinary user gets 404', (await p.goto(`${base}/admin`)).status() === 404);
await p.goto(`${base}/account`);
check('no admin link for ordinary user', (await p.getByRole('link', { name: 'Управление сайтом' }).count()) === 0);

make('admin', email);
const token = (await p.context().cookies()).find(c => c.name === 'session').value;
const request = async (method, path, body) => {
  const res = await fetch(api + path, { method, headers: { Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status}`);
  return res.status === 204 ? null : res.json();
};
const before = {
  course: await request('GET', `/api/v1/admin/courses/${slug}`),
  promo: await request('GET', '/api/v1/promo'),
  belts: await request('GET', '/api/v1/admin/belts/home'),
};
const save = async () => {
  await p.getByRole('button', { name: 'Сохранить' }).click();
  return seen(p.getByText('Сохранено.'));
};

try {
  await p.goto(`${base}/account`);
  await p.getByRole('link', { name: 'Управление сайтом' }).click();
  check('admin link opens the list', await seen(p.getByRole('heading', { name: 'Курсы и записи' })));
  await p.getByRole('searchbox', { name: 'Найти товар' }).fill('Российская империя');
  await p.getByRole('button', { name: 'Найти' }).click();
  await p.getByRole('link', { name: before.course.title }).click();
  await p.waitForURL(new RegExp(`/admin/courses/${slug}$`));

  // цена и дата
  const price = p.getByLabel('Цена без скидки').first();
  await price.fill('10000');
  await p.getByLabel('Старт курса').fill('2027-03-15T19:30');
  check('course saved', await save());
  await p.reload({ waitUntil: 'networkidle' });
  check('values survive reload', (await price.inputValue()) === '10000' && (await p.getByLabel('Старт курса').inputValue()) === '2027-03-15T19:30');
  await p.screenshot({ path: `${out}/admin-course.png`, fullPage: true });
  await guest.goto(`${base}/courses/${slug}`, { waitUntil: 'networkidle' });
  const sale = 10000 * (100 - before.promo.discountPercent) / 100;
  check('new price on the public page', (await guest.locator('body').innerText()).replace(/\s/g, '').includes(String(sale)), `${sale}`);

  // ошибка не стирает набранное
  await p.getByLabel('Название тарифа').first().fill('   ');
  await p.getByLabel('Подзаголовок').fill('Набранный текст');
  await p.getByRole('button', { name: 'Сохранить' }).click();
  check('error is shown', await seen(p.getByText('У каждого тарифа должно быть название')));
  check('typed text is kept after error', (await p.getByLabel('Подзаголовок').inputValue()) === 'Набранный текст');

  // акция
  await p.goto(`${base}/admin/promo`, { waitUntil: 'networkidle' });
  await p.getByLabel('Название на плашке').fill('Проверка акции');
  await p.getByLabel('За один курс').fill('10');
  await p.getByLabel('За два курса').fill('20');
  await p.getByLabel('За три и больше').fill('30');
  check('promo saved', await save());
  check('promo bar updates without reload', await seen(p.getByText('Проверка акции')));
  await p.getByLabel('Акция идёт').uncheck();
  check('promo switched off', await save());
  await guest.goto(`${base}/`, { waitUntil: 'networkidle' });
  check('no promo bar when the sale is off', (await guest.getByRole('button', { name: 'Условия скидок' }).count()) === 0);

  // подборки
  await p.goto(`${base}/admin/belts?page=home`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Добавить подборку' }).click();
  const added = p.locator('fieldset').last();
  await added.getByLabel('Название').fill('Проверочная подборка');
  await added.locator('summary').click();
  await added.getByLabel('Добавить товар в подборку').fill(slug);
  await added.getByLabel('Добавить товар в подборку').press('Enter');
  check('Enter adds a product, not saves', (await seen(added.getByText('Товары: 1'))) && (await p.getByText('Сохранено.').count()) === 0);
  for (let i = before.belts.belts.length; i > 0; i--) {
    await p.locator('fieldset').nth(i).getByRole('button', { name: 'Подборку выше' }).click();
  }
  check('belts saved', await save());
  await p.screenshot({ path: `${out}/admin-belts.png`, fullPage: true });
  await guest.goto(`${base}/`, { waitUntil: 'networkidle' });
  check('new belt is first on the home page', (await guest.locator('#belts h2').first().innerText()) === 'Проверочная подборка');

  for (const width of [320, 390, 1440]) {
    await p.setViewportSize({ width, height: 900 });
    const bad = [];
    for (const path of ['/admin', `/admin/courses/${slug}`, '/admin/promo', '/admin/belts', '/account']) {
      await p.goto(base + path, { waitUntil: 'networkidle' });
      if (path === '/admin/belts') await p.locator('summary').first().click();
      const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (o > 0) bad.push(`${path}:${o}`);
      if (width === 390) await p.screenshot({ path: `${out}/m${path.replace(/\W+/g, '-')}.png` });
    }
    check(`no horizontal scroll at ${width}`, bad.length === 0, bad.join(' '));
  }
} finally {
  const { title, subtitle, startsAt, tariffs } = before.course;
  await request('PUT', `/api/v1/admin/courses/${slug}`, { title, subtitle, startsAt, tariffs });
  await request('PUT', '/api/v1/admin/promo', before.promo);
  await request('PUT', '/api/v1/admin/belts/home', before.belts);
  make('admin-revoke', email);
}
check('revoked admin gets 404', (await p.goto(`${base}/admin`)).status() === 404);
check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await b.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exitCode = failed ? 1 : 0;
