// Скачивает набор шрифтов конструктора (список в web/src/lib/builder/fonts.ts), чтобы сайт
// раздавал их сам. Запуск из корня: node tools/fonts/fetch.mjs
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fonts } from "../../web/src/lib/builder/fonts.ts";

const root = path.resolve(import.meta.dirname, "../..");
const out = path.join(root, "web/public/fonts/lib");
const subsets = ["cyrillic-ext", "cyrillic", "latin-ext", "latin"];
// без браузерного User-Agent Google отдаёт ttf вместо woff2
const agent = { "User-Agent": "Mozilla/5.0 AppleWebKit/537.36 Chrome/130.0 Safari/537.36" };

async function get(url) {
  const response = await fetch(url, { headers: agent });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

let css = "/* Собрано tools/fonts/fetch.mjs, руками не править. */\n";
const licences = [];
for (const font of fonts.filter((item) => item.google)) {
  const family = font.name.replaceAll(" ", "+");
  const sheet = await (await get(`https://fonts.googleapis.com/css2?family=${family}:wght@${font.google}&display=swap`)).text();
  let faces = 0;
  for (const [, subset, body] of sheet.matchAll(/\/\* ([\w-]+) \*\/\s*@font-face \{([^}]+)\}/g)) {
    if (!subsets.includes(subset)) continue;
    const url = /url\((https:[^)]+)\)/.exec(body)[1];
    const weight = /font-weight: ([\d ]+);/.exec(body)[1];
    const unicode = /unicode-range: ([^;]+);/.exec(body)[1];
    const name = `${font.id}-${subset}-${weight.replace(" ", "_")}.woff2`;
    await writeFile(path.join(out, name), Buffer.from(await (await get(url)).arrayBuffer()));
    css += `@font-face{font-family:"lv-${font.id}";font-weight:${weight};font-display:swap;src:url("/fonts/lib/${name}") format("woff2");unicode-range:${unicode}}\n`;
    faces++;
  }
  if (!faces) throw new Error(`${font.name}: нет файлов`);

  // лицензия должна лежать рядом с файлами
  const folder = font.name.toLowerCase().replaceAll(" ", "");
  for (const [dir, file] of [["ofl", "OFL.txt"], ["apache", "LICENSE.txt"]]) {
    const response = await fetch(`https://raw.githubusercontent.com/google/fonts/main/${dir}/${folder}/${file}`);
    if (!response.ok) continue;
    await writeFile(path.join(out, `${font.id}.LICENSE.txt`), await response.text());
    licences.push(font.id);
    break;
  }
  console.log(font.name, faces);
}
await writeFile(path.join(root, "web/src/components/builder/fonts.css"), css);
console.log("лицензий", licences.length, "из", fonts.filter((item) => item.google).length);
