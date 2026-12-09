import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
// снимки шагов; по умолчанию во временную папку
const out = process.argv[2] ?? `${tmpdir()}/levelvan-e2e`, base = 'http://127.0.0.1:3100';
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, extra); };
const seen = async loc => loc.first().waitFor({ timeout: 8000 }).then(() => true, () => false);
const url = async (p, re) => p.waitForURL(re, { timeout: 8000 }).then(() => true, () => false);
const errors = [];
const open = async (opts = {}) => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text()));
  return p;
};
const dlg = page => page.getByRole('dialog');
const signUp = async (page, name, mail) => {
  await dlg(page).getByLabel('Имя и фамилия').fill(name);
  await dlg(page).getByLabel('Email').fill(mail);
  await dlg(page).getByLabel('Придумайте пароль').fill(pass);
  await dlg(page).getByRole('checkbox', { name: /Я принимаю/ }).check();
  await dlg(page).getByRole('checkbox', { name: /Я даю согласие/ }).check();
  await dlg(page).getByRole('button', { name: 'Зарегистрироваться' }).click();
};
const signIn = async (page, mail, password) => {
  await dlg(page).getByLabel('Email').fill(mail);
  await dlg(page).getByLabel('Пароль').fill(password);
  await dlg(page).getByRole('button', { name: 'Войти', exact: true }).click();
};
const money = async p => Number((await p.getByTestId('total').innerText()).replace(/\D/g, ''));
const stamp = Date.now(), email = `flow-${stamp}@example.com`, pass = 'correct horse';

const p = await open();
const buy = async slug => {
  await p.goto(`${base}/courses/${slug}`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Купить' }).first().click();
  await url(p, /\/cart$/);
};

// гость и корзина
await buy('empirecourse');
check('guest adds to cart', await seen(p.getByRole('link', { name: 'Корзина, курсов: 1' })));
await buy('mainruslitcourse');
check('badge shows 2', await seen(p.getByRole('link', { name: 'Корзина, курсов: 2' })));
const full = await money(p);
check('two courses get 40%', full === 4320 * 2, `total=${full}`);
await p.getByRole('textbox', { name: 'Промокод' }).fill('nope');
await p.getByRole('button', { name: 'Применить' }).click();
check('bad promocode', await seen(p.getByText('Такого промокода нет')));
await p.getByRole('textbox', { name: 'Промокод' }).fill('welcome');
await p.getByRole('button', { name: 'Применить' }).click();
await seen(p.getByText('применён'));
check('small promocode does not stack with the sale', (await money(p)) === full && (await seen(p.getByText('Промокод не суммируется'))), `total=${await money(p)}`);
await p.getByRole('button', { name: 'убрать', exact: true }).last().click();
await p.getByRole('textbox', { name: 'Промокод' }).waitFor();
check('promocode removed', (await money(p)) === full);
await buy('politicscourse');
await p.getByTestId('total').filter({ hasText: '10' }).waitFor();
check('three courses get 50%', (await money(p)) === 3600 * 3, `total=${await money(p)}`);
await p.getByRole('button', { name: "\u0423\u0431\u0440\u0430\u0442\u044c \u00ab\u0412\u044b \u0437\u0430 \u043b\u0435\u0432\u044b\u0445 \u0438\u043b\u0438 \u0437\u0430 \u043f\u0440\u0430\u0432\u044b\u0445? \u041a\u0430\u043a \u0440\u0430\u0437\u0431\u0438\u0440\u0430\u0442\u044c\u0441\u044f \u0432 \u043f\u043e\u043b\u0438\u0442\u0438\u043a\u0435\u00bb" }).click();
check('item removed', await seen(p.getByRole('link', { name: 'Корзина, курсов: 2' })));
await p.screenshot({ path: `${out}/flow-cart.png`, fullPage: true });

// регистрация из корзины
await p.getByRole('button', { name: 'Зарегистрироваться и оплатить' }).click();
check('registration opens in a dialog, URL unchanged', (await seen(dlg(p))) && p.url().endsWith('/cart'), p.url());
await signUp(p, 'Анна Проверкина', email);
check('register keeps you on the cart', (await seen(p.getByRole('button', { name: 'Перейти к оплате' }))) && (await dlg(p).count()) === 0);
check('header shows name', await seen(p.getByRole('link', { name: 'Анна' })));
const cookie = (await p.context().cookies()).find(c => c.name === 'session');
check('session cookie is httpOnly, lax', cookie?.httpOnly === true && cookie?.sameSite === 'Lax');

// оплата
await p.getByRole('button', { name: 'Перейти к оплате' }).click();
check('order created', await url(p, /\/pay\//));
const payUrl = p.url();
await p.screenshot({ path: `${out}/flow-pay.png`, fullPage: true });
await p.getByRole('button', { name: 'Банк отклонил' }).click();
check('decline shows message', await seen(p.getByText('Платёж отклонён')));
await p.goto(`${base}/account`);
check('unpaid order offered in account', await seen(p.getByText('Есть неоплаченный заказ')));
check('no course before payment', await seen(p.getByText('Пока курсов нет')));
await p.goto(payUrl, { waitUntil: 'networkidle' });
await p.getByLabel('Долями').check();
await p.getByRole('button', { name: 'Оплата прошла' }).click();
check('payment succeeds', await url(p, /\/account\?paid=1/));
check('both courses in account', (await seen(p.getByRole('heading', { name: "\u0420\u043e\u0441\u0441\u0438\u0439\u0441\u043a\u0430\u044f \u0438\u043c\u043f\u0435\u0440\u0438\u044f: \u043e\u0442 \u041f\u0435\u0442\u0440\u0430 I \u0434\u043e \u041d\u0438\u043a\u043e\u043b\u0430\u044f II" }))) && (await seen(p.getByRole('heading', { name: "\u0413\u043b\u0430\u0432\u043d\u044b\u0435 \u043a\u043d\u0438\u0433\u0438 \u0440\u0443\u0441\u0441\u043a\u043e\u0439 \u043b\u0438\u0442\u0435\u0440\u0430\u0442\u0443\u0440\u044b" }))));
check('cart emptied', await seen(p.getByRole('link', { name: 'Корзина, курсов: 0' })));
await p.goto(payUrl);
check('paid order cannot be paid again', await url(p, /\/account$/));

// кабинет курса
await p.goto(`${base}/account/courses/empirecourse`, { waitUntil: 'networkidle' });
await p.getByRole('button', { name: 'Смотреть' }).click();
await p.waitForTimeout(3300);
let saved = p.waitForResponse(r => r.request().method() === 'POST');
await p.getByRole('button', { name: 'Пауза' }).click();
await saved;
const before = await p.getByTestId('position').innerText();
await p.reload({ waitUntil: 'networkidle' });
const after = await p.getByTestId('position').innerText();
check('position survives reload', before === after && !after.startsWith('0:00 '), `${before} -> ${after}`);
await p.getByRole('slider').focus();
saved = p.waitForResponse(r => r.request().method() === 'POST');
await p.keyboard.press('PageUp');
await saved;
const sought = await p.getByTestId('position').innerText();
await p.reload({ waitUntil: 'networkidle' });
check('seek is saved', (await p.getByTestId('position').innerText()) === sought && sought !== after, sought);
await p.getByRole('button', { name: 'Отметить просмотренной' }).click();
check('lesson marked watched', await seen(p.getByText('✓ просмотрено')));
await p.screenshot({ path: `${out}/flow-lessons.png`, fullPage: true });
await p.goto(`${base}/account`, { waitUntil: 'networkidle' });
check('account shows progress', await seen(p.getByText('1 из 6 лекций')));
await p.screenshot({ path: `${out}/flow-account.png`, fullPage: true });
await p.goto(`${base}/account/courses/mainruslitcourse?lesson=6`, { waitUntil: 'networkidle' });
check('locked lesson not opened by URL', (await seen(p.getByText('Откроется'))) && !(await p.getByRole('heading', { level: 2, name: /^6\./ }).count()));

// уже купленное
await p.goto(`${base}/courses/empirecourse`, { waitUntil: 'networkidle' });
await p.getByRole('button', { name: 'Купить' }).first().click();
check('owned course is not sold twice', await seen(p.getByText('Этот курс у вас уже есть')));

// выход и вход
await p.goto(`${base}/account`, { waitUntil: 'networkidle' });
await p.getByRole('button', { name: 'Выйти' }).click();
check('logout', await seen(p.getByRole('banner').getByRole('button', { name: 'Войти' })));
check('cookies cleared', !(await p.context().cookies()).some(c => ['session', 'cart'].includes(c.name)));
await p.goto(`${base}/account`);
check('account asks to log in', (await url(p, /\/\?auth=login&next=%2Faccount/)) && (await seen(dlg(p))), p.url());
await signIn(p, email, 'wrong password');
check('wrong password', await seen(dlg(p).getByText('Неверная почта или пароль')));
check('email kept, password cleared', (await dlg(p).getByLabel('Email').inputValue()) === email && (await dlg(p).getByLabel('Пароль').inputValue()) === '');
await signIn(p, email, pass);
check('login returns to the protected page', await url(p, /\/account$/), p.url());
await p.getByRole('button', { name: 'Выйти' }).click();
await p.getByRole('banner').getByRole('button', { name: 'Войти' }).waitFor();
await p.goto(`${base}/?auth=login&next=//example.org`, { waitUntil: 'networkidle' });
await signIn(p, email, pass);
check('no open redirect', await url(p, new RegExp(`^${base}/account$`)), p.url());

// чужой пользователь
const other = await open();
await other.goto(`${base}/?auth=register&next=/account`, { waitUntil: 'networkidle' });
await signUp(other, 'Борис Чужой', `other-${stamp}@example.com`);
await url(other, new RegExp(`^${base}/account$`));
check('foreign order hidden', (await other.goto(payUrl)).status() === 404);
check('foreign course hidden', (await other.goto(`${base}/account/courses/empirecourse`)).status() === 404);

// пропавшая корзина (как после перезапуска API)
const stale = await open();
await stale.context().addCookies([{ name: 'cart', value: 'gone', url: base }, { name: 'session', value: 'expired', url: base }]);
await stale.goto(`${base}/courses/monetpicassocourse`, { waitUntil: 'networkidle' });
await stale.getByRole('button', { name: 'Купить' }).first().click();
check('stale cookies recover', (await url(stale, /\/cart$/)) && (await seen(stale.getByRole('link', { name: 'Корзина, курсов: 1' }))));
await stale.goto(`${base}/courses/mysterycourse`);
check('upcoming still buyable as guest', await seen(stale.getByRole('button', { name: 'Купить' })));

// вёрстка на разных ширинах, под вошедшим с длинным именем
for (const width of [320, 390, 800, 961, 1440]) {
  await p.setViewportSize({ width, height: 900 });
  await stale.setViewportSize({ width, height: 900 });
  const bad = [];
  for (const [page, path] of [[p, '/'], [p, '/account'], [p, '/account/courses/empirecourse'], [stale, '/cart'], [stale, '/?auth=login'], [stale, '/?auth=register']]) {
    await page.goto(base + path, { waitUntil: 'networkidle' });
    const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (o > 0) bad.push(`${path}:${o}`);
    if (width === 390) await page.screenshot({ path: `${out}/m${path.replace(/\W+/g, '-')}.png`, fullPage: true });
  }
  check(`no horizontal scroll at ${width}`, bad.length === 0, bad.join(' '));
}
check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await b.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
