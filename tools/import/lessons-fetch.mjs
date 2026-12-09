// Скачивает страницы уроков /pcontent в reference/lessons (вне git), только GET.
// Повторный запуск докачивает недостающее: node tools/import/lessons-fetch.mjs
import { mkdir, writeFile, access } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, sleep, BASE } from './http.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const OUT = path.join(ROOT, 'reference/lessons');

// Имя файла из хеша адреса: в адресах есть заглавные буквы и %28, файловая система
// macOS регистр не различает.
export const fileFor = url => createHash('sha1').update(url).digest('hex').slice(0, 16) + '.html.gz';

export async function lessonUrls() {
  const xml = await get(`${BASE}/sitemap-pages.xml`);
  return [...xml.matchAll(/<loc>\s*(.*?)\s*<\/loc>/g)].map(m => m[1]).filter(u => u.includes('/pcontent/'));
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const urls = await lessonUrls();
  await writeFile(path.join(OUT, 'urls.json'), JSON.stringify(urls, null, 1));
  const queue = [...urls], failed = [];
  let done = 0;
  const worker = async () => {
    for (let url; (url = queue.shift()); ) {
      const file = path.join(OUT, fileFor(url));
      try {
        await access(file);
      } catch {
        try {
          await writeFile(file, gzipSync(await get(url)));
          await sleep(150);
        } catch (e) {
          failed.push(`${url} ${e.message}`);
        }
      }
      if (++done % 250 === 0) console.log(`${done}/${urls.length}`);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  console.log(JSON.stringify({ total: urls.length, failed: failed.length }));
  failed.slice(0, 20).forEach(f => console.log(' ', f));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
