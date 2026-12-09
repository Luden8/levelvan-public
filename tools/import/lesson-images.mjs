// Локальная копия картинок и роликов уроков: web/public/upload (вне git).
// Папка только пополняется: после отключения старого сервера скачать будет неоткуда.
// Повторный запуск докачивает недостающее. После него веб нужно перезапустить.
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, sleep } from './http.mjs';
import { localPath } from '../../web/src/lib/lesson/media.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PUBLIC = path.join(ROOT, 'web/public');

// адрес источника без #t=0.1 → файл в public
export async function lessonMedia() {
  const rows = gunzipSync(await readFile(path.join(ROOT, 'api/internal/seed/lessons.jsonl.gz'))).toString().trim().split('\n');
  const files = new Map();
  const add = address => {
    const url = address.split('#')[0];
    const local = localPath(url);
    if (!local) return;
    const file = path.join(PUBLIC, decodeURIComponent(local));
    if (!file.startsWith(path.join(PUBLIC, 'upload') + path.sep)) throw new Error(`путь вне upload: ${url}`);
    files.set(url, file);
  };
  const walk = (value, key) => {
    if (Array.isArray(value)) value.forEach(v => walk(v, key));
    else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => walk(v, k));
    else if (typeof value === 'string') {
      if (key === 'src' || key === 'photo') add(value);
      for (const [, url] of value.matchAll(/(?:src|data-video-file)="([^"]+)"/g)) add(url.replace(/&amp;/g, '&'));
    }
  };
  rows.forEach(row => walk(JSON.parse(row)));
  // и фотографии площадок: лежат на том же сервере, копия нужна по той же причине
  const places = JSON.parse(await readFile(path.join(ROOT, 'web/src/content/places.json'), 'utf8'));
  [places.hero, ...places.places.flatMap(p => [p.logo, p.routeMap, ...p.photos])].filter(Boolean).forEach(add);
  return files;
}

// Страница ошибки с кодом 200 не должна лечь под именем картинки.
const looksRight = body => {
  const head = body.subarray(0, 300).toString('latin1');
  return body.length > 0 && !/^\s*<(!doctype html|html)/i.test(head);
};

async function main() {
  const files = await lessonMedia();
  const queue = [...files];
  const failed = [];
  let downloaded = 0, kept = 0, bytes = 0, done = 0;
  const worker = async () => {
    for (let next; (next = queue.pop()); ) {
      const [url, file] = next;
      const existing = await stat(file).catch(() => null);
      try {
        if (existing?.size) { kept++; bytes += existing.size; }
        else {
          const body = await get(url, 'buffer');
          if (!looksRight(body)) throw new Error('вместо файла пришла страница');
          await mkdir(path.dirname(file), { recursive: true });
          // сначала во временный файл: обрыв не оставит половину под настоящим именем
          await writeFile(file + '.part', body);
          await rename(file + '.part', file);
          downloaded++; bytes += body.length;
          await sleep(50);
        }
      } catch (e) {
        failed.push(`${url} ${e.message.split('\n')[0].slice(-60)}`);
      }
      if (++done % 1000 === 0) console.log(`  ${done}/${files.size}, ${Math.round(bytes / 1e6)} МБ`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(JSON.stringify({ files: files.size, downloaded, alreadyHad: kept, failed: failed.length, megabytes: Math.round(bytes / 1e6) }));
  failed.forEach(line => console.log('  не скачано:', line));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
