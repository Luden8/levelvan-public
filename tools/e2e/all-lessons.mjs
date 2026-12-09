// Каждый перенесённый урок открывается, ссылки из уроков живые, а картинки отдаём мы сами.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { existsSync } from 'node:fs';
import { lessonMedia } from '../import/lesson-images.mjs';
import { localPath } from '../../web/src/lib/lesson/media.ts';

const base = 'http://127.0.0.1:3100';
const rows = gunzipSync(readFileSync(new URL('../../api/internal/seed/lessons.jsonl.gz', import.meta.url))).toString().trim().split('\n').map(JSON.parse);
const lessons = rows.filter(r => r.lesson).map(r => r.lesson);
const links = new Map();
for (const row of rows) {
  for (const [, href] of JSON.stringify(row).matchAll(/(?:"path":|href=\\)"(\/[a-z][^"\\#?]*)/g)) links.set(href, (links.get(href) ?? 0) + 1);
  if (row.author?.linked) links.set(`/lecturer/${row.author.id}`, (links.get(`/lecturer/${row.author.id}`) ?? 0) + 1);
}
const run = async (list, each) => {
  const queue = [...list];
  await Promise.all(Array.from({ length: 8 }, async () => { for (let x; (x = queue.pop()) !== undefined; ) await each(x); }));
};
const bad = [];
await run(lessons, async l => {
  const res = await fetch(`${base}/pcontent/${l.path.split('/').map(encodeURIComponent).join('/')}`);
  const html = await res.text();
  if (res.status !== 200 || !html.includes('data-mx-article') || !html.includes('mx-about')) bad.push(`${res.status} ${l.path}`);
});
console.log(`уроков: ${lessons.length}, не открылись: ${bad.length}`);
bad.slice(0, 10).forEach(b => console.log(' ', b));
const dead = [];
await run(links.keys(), async href => {
  const res = await fetch(base + href);
  await res.arrayBuffer();
  if (res.status !== 200) dead.push([href, res.status, links.get(href)]);
});
console.log(`ссылок из уроков на сайт: ${links.size}, не открываются: ${dead.length}`);
dead.sort((a, b) => b[2] - a[2]).slice(0, 25).forEach(d => console.log(' ', d.join(' ')));
let remote = [];
if (existsSync(new URL('../../web/public/upload', import.meta.url))) {
  const media = [...(await lessonMedia()).keys()];
  await run(media, async url => {
    // переадресация означает, что копии нет и файл пришлось бы брать со старого сервера
    const res = await fetch(base + localPath(url), { method: 'HEAD', redirect: 'manual' });
    if (res.status !== 200) remote.push(`${res.status} ${url}`);
  });
  console.log(`файлов уроков: ${media.length}, не отдаём сами: ${remote.length}`);
  remote.slice(0, 10).forEach(r => console.log(' ', r));
} else {
  console.log('копии картинок нет (node tools/import/lesson-images.mjs), проверка пропущена');
}
process.exitCode = bad.length || remote.length ? 1 : 0;
