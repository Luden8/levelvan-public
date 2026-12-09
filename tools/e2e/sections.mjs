import { chromium } from 'playwright-core';
const base = 'http://127.0.0.1:3100';
const b = await chromium.launch({ channel: 'chrome' });
let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, extra); };
const errors = [];
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.setDefaultTimeout(10000);
p.on('pageerror', e => errors.push(e.message));
p.on('console', m => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text().slice(0, 100)));
const go = path => p.goto(base + path, { waitUntil: 'networkidle' });

await go('/lecturers');
await p.locator('main li a').first().click();
await p.waitForURL(/\/lecturer\/\d+$/);
await p.getByRole('heading', { level: 1 }).waitFor();
check('lecturer list opens a profile', true, new URL(p.url()).pathname);

await go('/timetable');
const count = () => p.locator('main li h3').count();
const all = await count();
await p.getByRole('button', { name: 'живая лекция' }).click();
const live = await count();
await p.getByRole('button', { name: 'живая лекция' }).click();
await p.getByRole('combobox', { name: 'Ещё темы' }).selectOption('history');
const history = await count();
check('schedule filters', all > 50 && live < all && history < all && history > 0, `all=${all} live=${live} history=${history}`);

await go('/recordings');
const art = await p.locator('#topic h3').count();
await p.getByRole('navigation', { name: 'Темы записей' }).getByRole('link', { name: 'История' }).click();
await p.waitForURL(/topic=history/);
await p.locator('#topic > h2', { hasText: 'История' }).waitFor();
check('recordings switch topic', art > 0 && (await p.locator('#topic article').count()) > 0);

await go('/lectures/show/136');
await p.getByRole('button', { name: 'Купить', exact: true }).click();
await p.waitForURL(/\/cart$/);
check('recording can be bought', (await p.getByRole('link', { name: 'Корзина, курсов: 1' }).count()) > 0);
await go('/lectures/show/136');
check('related products shown', (await p.locator('.lv-legacy [data-lv-slot="related"] article').count()) === 3);

await go('/plus');
await p.waitForTimeout(1500);
const visibleRows = () => p.evaluate(() => ['rec262222219', 'rec262587405', 'rec262588241', 'rec262587841'].map(id => document.getElementById(id)?.offsetHeight > 0));
const before = await visibleRows();
await p.locator('#rec262221314 [data-elem-type="button"]').first().click();
await p.waitForTimeout(1200);
const after = await visibleRows();
check('Plus tabs switch', before.filter(Boolean).length === 1 && after[0] && after.filter(Boolean).length === 1, `${before} -> ${after}`);

await go('/page/corporate');
await p.waitForTimeout(1500);
const slide = () => p.evaluate(() => [...document.querySelectorAll('#allrecords .t-slds')].filter(s => !s.closest('.t396'))[0]?.getAttribute('data-lv-slide'));
const first = await slide();
await p.locator('#allrecords .t-slds__arrow_wrapper-right').first().click();
check('review slider turns', first === '0' && (await slide()) === '1', `${first} -> ${await slide()}`);

await go('/gift');
await p.locator('.lv-legacy button').filter({ visible: true }).first().click();
check('unported button says so', await p.getByText('Эта функция ещё не перенесена').waitFor().then(() => true, () => false));
const card = p.locator('.lv-legacy [data-lv-href]').first();
const target = await card.getAttribute('data-lv-href');
await card.click();
check('cards on content pages open products', await p.waitForURL(u => u.pathname === target).then(() => true, () => false), target);

await go('/edu/impressionism');
check('practicum page renders', (await p.locator('.lv-legacy').innerText()).includes('Импрессионизм'));
await p.getByRole('contentinfo').getByRole('link', { name: 'Пользовательское соглашение' }).click();
await p.waitForURL(/\/agreement$/);
check('footer link to agreement', await p.locator('.lv-legacy').waitFor().then(() => true, () => false));
check('unknown address is 404', (await go('/page/nope')).status() === 404);
check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await b.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
