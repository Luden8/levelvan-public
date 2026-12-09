// За входом: избранное, кабинет, отзывы, приглашение друга, скидки, письма, админка.
// Заказы и пользователи остаются в локальной базе; отзывы и промокод убираются.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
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
  await ctx.route('**/*', r => (new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort()));
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => m.type() === 'error' && !/status of 404|ERR_FAILED|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return p;
};
const stamp = Date.now(), slug = 'empirecourse', title = 'Российская империя';
const signUp = async (page, mail, name) => {
  await page.goto(`${base}/?auth=register&next=/account`, { waitUntil: 'networkidle' });
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Имя и фамилия').fill(name);
  await dlg.getByLabel('Email').fill(mail);
  await dlg.getByLabel('Придумайте пароль').fill('correct horse');
  await dlg.getByRole('checkbox', { name: /Я принимаю/ }).check();
  await dlg.getByRole('checkbox', { name: /Я даю согласие/ }).check();
  await dlg.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await page.waitForURL(`${base}/account`);
};
const total = async page => Number((await page.getByTestId('total').innerText()).replace(/\D/g, ''));
const buyFromCart = async page => {
  await page.getByRole('button', { name: 'Перейти к оплате' }).click();
  await page.waitForURL(/\/pay\//);
  await page.getByRole('button', { name: 'Оплата прошла' }).click();
  await page.waitForURL(/\/account/);
};
const addCourse = async (page, url) => {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Купить', exact: true }).first().click();
  await page.waitForURL(/\/cart$/);
};
const make = (target, mail) => execFileSync('make', [target, `EMAIL=${mail}`], { cwd: root, stdio: 'pipe' });
const sql = q => execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'levelvan', '-d', 'levelvan', '-tAc', q], { cwd: root }).toString().trim();

const inviterMail = `inviter-${stamp}@example.com`, friendMail = `friend-${stamp}@example.com`, bossMail = `boss-${stamp}@example.com`;
const a = await open(), f = await open(), boss = await open();
try {
  await signUp(a, inviterMail, 'Анна Приглашающая');

  // --- избранное ---
  await a.goto(`${base}/courses/${slug}`, { waitUntil: 'networkidle' });
  const hero = a.locator('[data-lv-favorite]').first();
  await hero.evaluate(e => e.click());
  check('heart is filled', await a.waitForFunction(() => document.querySelector('[data-lv-favorite]').getAttribute('aria-pressed') === 'true').then(() => true, () => false));
  await a.waitForTimeout(800);
  await a.goto(`${base}/account/favorites`, { waitUntil: 'networkidle' });
  check('favorite is in the cabinet', await seen(a.locator('main article').filter({ hasText: title })));
  await a.reload({ waitUntil: 'networkidle' });
  check('heart stays pressed after reload', await seen(a.getByRole('button', { name: /^Убрать из избранного/ })));

  // --- приглашение друга ---
  await a.goto(`${base}/account/bonuses`, { waitUntil: 'networkidle' });
  check('newcomer has no discount', (await a.locator('main').innerText()).includes('До скидки 2%'));
  const link = await a.getByLabel('Ваша ссылка для друга').inputValue();
  const code = new URL(link).searchParams.get('friend');
  check('personal link is shown', /^[A-Z0-9]{10}$/.test(code ?? ''), link);

  await signUp(f, friendMail, 'Фёдор Друг');
  await f.goto(`${base}/courses/${slug}?friend=${code}`, { waitUntil: 'networkidle' });
  await addCourse(f, `${base}/courses/${slug}`);
  check('friend gets 700 off', await seen(f.getByText('Скидка от друга')));
  const withFriend = await total(f);
  await f.screenshot({ path: `${out}/member-cart.png`, fullPage: true });
  await buyFromCart(f);

  await a.goto(`${base}/account/bonuses`, { waitUntil: 'networkidle' });
  check('inviter gets the bonus', (await seen(a.getByRole('heading', { name: 'Бонусы: 700 ₽' }))) && (await seen(a.getByText('Друг купил по вашей ссылке'))));

  // --- бонус списывается при покупке, лояльность растёт ---
  await addCourse(a, `${base}/courses/${slug}`);
  check('bonus is applied', (await seen(a.getByText('Бонусы', { exact: true }))) && (await total(a)) === withFriend + 700 - 700, `${await total(a)} vs ${withFriend}`);
  await buyFromCart(a);
  await a.goto(`${base}/loyalty`, { waitUntil: 'networkidle' });
  check('loyalty discount appears', /Ваша текущая скидка — [34]%/.test(await a.locator('main').innerText()));
  await a.goto(`${base}/account/recommendations`, { waitUntil: 'networkidle' });
  check('recommendations exclude what is bought', (await seen(a.locator('main article'))) && (await a.locator(`main article a[href="/courses/${slug}"]`).count()) === 0);

  // --- кабинет курса: повышение тарифа и отзыв ---
  await f.goto(`${base}/account/courses/${slug}`, { waitUntil: 'networkidle' });
  const upgrade = f.getByRole('button', { name: /доплата [\d\s]+₽/ });
  check('upgrade is offered', await seen(upgrade));
  const course = f.getByRole('form', { name: 'Ваш отзыв о курсе' });
  if (await course.count()) {
    await course.getByRole('radio', { name: '5 из 5' }).click();
    await course.getByLabel('Текст отзыва').fill(`Проверочный отзыв ${stamp}`);
    check('high mark is public by default', !(await course.getByRole('checkbox').isChecked()));
    await course.getByRole('button', { name: 'Отправить отзыв' }).click();
    check('review sent', await seen(course.getByText('отправлен на проверку')));
  } else {
    check('course review form (course has not started)', false);
  }
  await f.screenshot({ path: `${out}/member-course.png`, fullPage: true });
  await upgrade.first().click();
  await f.waitForURL(/\/pay\//);
  await f.getByRole('button', { name: 'Оплата прошла' }).click();
  await f.waitForURL(/\/account/);
  check('upgrade is in purchases', await seen(f.getByText(/: тариф «/)));

  // --- отзыв о практикуме: низкая оценка не публикуется сама ---
  await f.goto(`${base}/edu/impressionism`, { waitUntil: 'networkidle' });
  const practicum = f.getByRole('form', { name: 'Ваш отзыв о практикуме' });
  await practicum.scrollIntoViewIfNeeded();
  await practicum.getByRole('radio', { name: '2 из 5' }).click();
  check('low mark is private by default', await practicum.getByRole('checkbox').isChecked());
  await practicum.getByLabel('Текст отзыва').fill(`Закрытый отзыв ${stamp}`);
  await practicum.getByRole('button', { name: 'Отправить отзыв' }).click();
  check('practicum review sent', await seen(practicum.getByText('отправлен на проверку')));

  // --- админка ---
  await signUp(boss, bossMail, 'Борис Админ');
  make('admin', bossMail);
  await boss.goto(`${base}/admin/reviews`, { waitUntil: 'networkidle' });
  const mine = boss.locator('main li').filter({ hasText: `Проверочный отзыв ${stamp}` });
  await mine.getByRole('button', { name: 'Опубликовать' }).click();
  await mine.waitFor({ state: 'detached' });
  check('private review has no publish button', (await boss.locator('main li').filter({ hasText: `Закрытый отзыв ${stamp}` }).getByRole('button', { name: 'Опубликовать' }).count()) === 0);
  const guest = await open();
  await guest.goto(`${base}/courses/${slug}`, { waitUntil: 'networkidle' });
  check('published review is on the course page', await seen(guest.getByText(`Проверочный отзыв ${stamp}`)));

  await boss.goto(`${base}/admin/promocodes`, { waitUntil: 'networkidle' });
  const fresh = boss.getByRole('form', { name: 'Новый промокод' });
  await fresh.getByLabel('Код').fill(`E2E${stamp}`);
  await fresh.getByRole('spinbutton', { name: 'Процент' }).fill('60');
  await fresh.getByRole('button', { name: 'Сохранить' }).click();
  check('promocode created', await seen(boss.getByRole('form', { name: `E2E${stamp}` })));
  await addCourse(guest, `${base}/courses/mainruslitcourse`);
  await guest.getByRole('textbox', { name: 'Промокод' }).fill(`e2e${stamp}`);
  await guest.getByRole('button', { name: 'Применить' }).click();
  check('bigger promocode replaces the sale', (await seen(guest.getByText('применён'))) && (await guest.getByText('Скидка распродажи').count()) === 0);

  await boss.goto(`${base}/admin/orders?q=${encodeURIComponent(friendMail)}`, { waitUntil: 'networkidle' });
  const upgraded = boss.locator('main li').first();
  await upgraded.getByRole('button', { name: 'Вернуть деньги' }).click();
  await upgraded.getByRole('button', { name: /Точно вернуть/ }).click();
  check('order refunded', await seen(boss.locator('main li').first().getByText('возвращён')));

  await boss.goto(`${base}/admin/mails`, { waitUntil: 'networkidle' });
  const text = await boss.locator('main').innerText();
  check('mails are queued', [friendMail, inviterMail, 'Оплата прошла', 'Возврат оформлен', 'Вам начислен бонус'].every(x => text.includes(x)));

  // --- восстановление пароля ---
  const lost = await open();
  await lost.goto(`${base}/?auth=login`, { waitUntil: 'networkidle' });
  const dlg = lost.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Напомнить пароль' }).click();
  await dlg.getByLabel('Email').fill(inviterMail);
  await dlg.getByRole('button', { name: 'Отправить' }).click();
  check('reset mail requested', await seen(dlg.getByText('Ссылка действует час')));
  const token = /token=(\S+)/.exec(sql(`SELECT body FROM mails WHERE recipient = '${inviterMail}' AND subject = 'Восстановление пароля'`))?.[1];
  await lost.goto(`${base}/password/reset?token=${token}`, { waitUntil: 'networkidle' });
  await lost.getByLabel('Новый пароль').fill('another horse');
  await lost.getByRole('button', { name: 'Сохранить пароль' }).click();
  await lost.waitForURL(/auth=login/);
  await lost.getByRole('dialog').getByLabel('Email').fill(inviterMail);
  await lost.getByRole('dialog').getByLabel('Пароль').fill('another horse');
  await lost.getByRole('dialog').getByRole('button', { name: 'Войти', exact: true }).click();
  check('new password works', await lost.waitForURL(`${base}/account`).then(() => true, () => false));

  for (const width of [320, 390]) {
    const bad = [];
    for (const [page, path] of [[f, '/account'], [f, '/account/bonuses'], [f, `/account/courses/${slug}`], [f, '/account/favorites'], [f, '/loyalty'], [boss, '/admin/orders'], [boss, '/admin/promocodes'], [boss, '/admin/mails'], [boss, '/admin/reviews']]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(base + path, { waitUntil: 'networkidle' });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 0) bad.push(`${path}:${over}`);
    }
    check(`no horizontal scroll at ${width}`, bad.length === 0, bad.join(' '));
  }
} finally {
  sql(`DELETE FROM user_reviews WHERE body LIKE '%${stamp}'; UPDATE promocodes SET active = false WHERE code = 'E2E${stamp}'; DELETE FROM promocodes WHERE code = 'E2E${stamp}'`);
  try { make('admin-revoke', bossMail); } catch { /* до регистрации администратора дело не дошло */ }
}
check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await b.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exitCode = failed ? 1 : 0;
