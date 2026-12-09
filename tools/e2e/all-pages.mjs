// все перенесённые страницы: открываются, без ошибок, без прокрутки вбок, без обращений к чужим серверам
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
const base = 'http://127.0.0.1:3100';
const urls = readdirSync(new URL('../../web/src/content/pages/', import.meta.url)).map(f => '/' + f.replace('.json.gz', '').replace(/__/g, '/'));
const api = async p => (await (await fetch('http://127.0.0.1:8090/api/v1' + p)).json());
const lecturers = (await api('/lecturers')).items.map(l => '/lecturer/' + l.id);
urls.push(...lecturers, '/lecturers', '/timetable', '/recordings', '/recordings?topic=history');
const total = urls.length;
const b = await chromium.launch({ channel: 'chrome' });
const problems = [], external = new Map();
let done = 0;
async function worker() {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  await ctx.route(u => !/^127\.0\.0\.1/.test(u.host), r => { const u = new URL(r.request().url()); external.set(u.host, (external.get(u.host) ?? new Set()).add(u.pathname.slice(0, 60))); return r.abort(); });
  for (let url; (url = urls.pop()); ) {
    const p = await ctx.newPage();
    const errors = [], bad = [];
    p.on('pageerror', e => errors.push(e.message.slice(0, 80)));
    p.on('response', r => r.status() >= 400 && r.url().startsWith(base) && bad.push(`${r.status()} ${r.url().slice(-60)}`));
    try {
      const res = await p.goto(base + url, { waitUntil: 'load', timeout: 45000 });
      await p.waitForTimeout(500);
      const o = await p.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, h: document.querySelector('main').scrollHeight }));
      if (res.status() !== 200 || errors.length || bad.length || o.overflow > 0 || o.h < 200) problems.push({ url, status: res.status(), ...o, errors: errors.slice(0, 1), bad: bad.slice(0, 2) });
    } catch (e) { problems.push({ url, error: e.message.split('\n')[0] }); }
    await p.close();
    done++;
  }
  await ctx.close();
}
await Promise.all(Array.from({ length: 5 }, worker));
await b.close();
console.log('проверено', done, 'из', total, '| с проблемами', problems.length);
for (const x of problems.slice(0, 15)) console.log(JSON.stringify(x));
console.log('внешние:'); for (const [h, s] of external) console.log(' ', h, [...s].join('  '));
