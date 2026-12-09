// Копия картинок лендингов с CDN Tilda: web/public/landing-media.
//
// Папка только пополняется: ни этот скрипт, ни импорт каталога из неё ничего не удаляют,
// потому что после потери проекта в Tilda скачать эти файлы будет неоткуда.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { get } from './http.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CONTENT = ['web/src/content/landings', 'web/src/content/pages'].map(d => path.join(ROOT, d));
const OUT = path.join(ROOT, 'web/public/landing-media');
// Тот же шаблон использует web/src/lib/landing.ts, когда подставляет локальные адреса.
const TILDA = /(?:https?:)?(?:\\?\/){2}(?:[\w-]+\.tildacdn\.com|(?:admin\.)?levelvan\.ru)(?:\\?\/)(?:\\\/|[^"'<>\s\\&()]|&(?!quot;))*?\.(?:png|jpe?g|jfif|webp|svg|gif|woff2?)(?![\w.])/gi;

const urls = new Set();
for (const dir of CONTENT) {
  for (const name of await readdir(dir)) {
    const content = JSON.parse(gunzipSync(await readFile(path.join(dir, name))).toString('utf8'));
    for (const text of content.segments ? [content.css, ...content.segments.map(s => s.html ?? '')] : [content.html])
      for (const [url] of text.matchAll(TILDA)) urls.add(url);
  }
}

await mkdir(OUT, { recursive: true });
const manifestFile = path.join(OUT, 'manifest.json');
const manifest = await readFile(manifestFile, 'utf8').then(JSON.parse, () => ({}));

// Расширение берётся по содержимому: SVG, названный .png, браузер не покажет.
function extension(body, fallback) {
  const head = body.subarray(0, 300).toString('latin1');
  if (head.startsWith('\x89PNG')) return '.png';
  if (head.startsWith('\xff\xd8')) return '.jpg';
  if (head.startsWith('GIF8')) return '.gif';
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return '.webp';
  if (/^(\xef\xbb\xbf)?\s*(<\?xml|<svg|<!--|<!DOCTYPE svg)/i.test(head)) return '.svg';
  return fallback;
}

// уже скачанным файлам с неверным расширением даётся верное
const have = new Map();
for (const name of await readdir(OUT)) {
  if (name === 'manifest.json' || name.endsWith('.part')) continue;
  const [hash, ext] = [name.slice(0, 20), path.extname(name)];
  const body = await readFile(path.join(OUT, name));
  const real = extension(body, ext);
  const right = real === '.jpg' && ext === '.jpeg' ? ext : real;
  if (right !== ext) await rename(path.join(OUT, name), path.join(OUT, hash + right));
  have.set(hash, hash + right);
}

const queue = [...urls];
const failed = [];
let downloaded = 0, kept = 0, bytes = 0, done = 0;
async function worker() {
  for (let url; (url = queue.pop()); ) {
    const source = url.replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/^\/\//, 'https://');
    const hash = createHash('sha1').update(source).digest('hex').slice(0, 20);
    let file = have.get(hash);
    const existing = file ? await stat(path.join(OUT, file)).catch(() => null) : null;
    try {
      if (existing?.size) { kept++; bytes += existing.size; }
      else {
        const body = await get(source, 'buffer');
        if (!body.length) throw new Error('пустой ответ');
        file = hash + extension(body, path.extname(new URL(source).pathname).toLowerCase());
        const target = path.join(OUT, file);
        // сначала во временный файл: обрыв не оставит половину картинки под настоящим именем
        await writeFile(target + '.part', body);
        await rename(target + '.part', target);
        have.set(hash, file);
        downloaded++; bytes += body.length;
      }
      manifest[url] = `/landing-media/${file}`;
    } catch (e) {
      failed.push(`${source} ${e.message.split('\n')[0].slice(-60)}`);
    }
    if (++done % 500 === 0) console.log(`  ${done}/${urls.size}`);
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
await writeFile(manifestFile, JSON.stringify(manifest, null, 1) + '\n');

console.log(JSON.stringify({ addresses: urls.size, downloaded, alreadyHad: kept, failed: failed.length, megabytes: Math.round(bytes / 1e6) }));
for (const line of failed.slice(0, 20)) console.log('  не скачано:', line);
