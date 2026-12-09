// Площадки → web/src/content/places.json. Только то, что их страница показывает людям:
// в её коде лежат ещё почты площадок и заметки для координаторов, они не берутся.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, windowVar, BASE } from './http.mjs';
import { squash } from './order.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// у части их записей имя файла пустое: такой адрес не открывается и у них
const absolute = url => (url && !/\/\.\w+$/.test(url) ? new URL(url, BASE).href : '');
const paragraphs = html => String(html ?? '')
  .replace(/<br\s*\/?>|<\/(p|li|div)>/gi, '\n')
  .replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&laquo;/g, '«').replace(/&raquo;/g, '»')
  .split('\n').map(squash).filter(Boolean);

const source = await get(`${BASE}/places`);
const places = (windowVar(source, 'places') ?? [])
  .filter(p => !Number(p.archive) && !p.deleted_at)
  .map(p => ({
    name: squash(p.name),
    station: squash(p.nearest_station),
    address: squash(p.address),
    logo: absolute(p.logo?.[0]?.url),
    photos: (p.gallery ?? []).map(g => absolute(g.url)).filter(Boolean),
    routeMap: absolute(p.route_map),
    route: paragraphs(p.route_description),
  }));
if (!places.length) throw new Error('площадки не найдены: изменилась страница?');

// обложка у них — первая фотография первой площадки
await writeFile(path.join(ROOT, 'web/src/content/places.json'), JSON.stringify({ hero: places[0].photos[0], places }, null, 1) + '\n');
console.log(JSON.stringify({ places: places.length, photos: places.reduce((n, p) => n + p.photos.length, 0) }));
