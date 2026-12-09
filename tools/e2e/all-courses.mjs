import { chromium } from 'playwright-core';
const base = 'http://127.0.0.1:3100';
const items = (await (await fetch('http://127.0.0.1:8090/api/v1/courses')).json()).items;
const courses = items.filter(c => c.kind === 'course').map(c => c.slug);
const b = await chromium.launch({ channel: 'chrome' });
const problems = [];
let done = 0;
async function worker() {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  await ctx.route(/tildacdn\.com|levelvan\.ru/, r => r.request().resourceType() === 'image' || r.request().resourceType() === 'media' ? r.abort() : r.continue());
  for (let slug; (slug = courses.pop()); ) {
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message.slice(0, 80)));
    try {
      const res = await p.goto(`${base}/courses/${slug}`, { waitUntil: 'load', timeout: 30000 });
      // раскладка идёт после загрузки библиотек: ждём её, а не фиксированное время
      await p.waitForFunction(() => document.querySelectorAll('#allrecords .t396__artboard:not(.rendered)').length === 0, null, { timeout: 8000 }).catch(() => {});
      await p.waitForTimeout(900);
      const info = await p.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        blocks: document.querySelectorAll('#allrecords .t396__artboard').length,
        rendered: document.querySelectorAll('#allrecords .t396__artboard.rendered').length,
        buy: [...document.querySelectorAll('button')].filter(x => x.textContent.trim() === 'Купить').length,
      }));
      if (res.status() !== 200 || errors.length || info.overflow > 0 || info.blocks !== info.rendered || !info.buy) problems.push({ slug, status: res.status(), ...info, errors: errors.slice(0, 2) });
    } catch (e) { problems.push({ slug, error: e.message.split('\n')[0] }); }
    await p.close();
    done++;
  }
  await ctx.close();
}
await Promise.all(Array.from({ length: 5 }, worker));
await b.close();
console.log('проверено', done, 'с проблемами', problems.length);
for (const x of problems.slice(0, 15)) console.log(JSON.stringify(x));
