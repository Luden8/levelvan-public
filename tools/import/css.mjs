// Стили действующего сайта для перенесённых страниц: все правила привязаны к .lv-legacy,
// неиспользуемые выброшены. Наши стили они не задевают.
import postcss from 'postcss';
import prefixSelector from 'postcss-prefix-selector';
import { PurgeCSS } from 'purgecss';
import { createHash } from 'node:crypto';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, BASE } from './http.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'web/public/vendor/legacy');
const SCOPE = '.lv-legacy';

const scope = prefixSelector({
  prefix: SCOPE,
  transform(prefix, selector, prefixed) {
    if (selector.startsWith(prefix)) return selector;
    // html, body и :root становятся самим контейнером
    const root = /^(html|body|:root|:host)(?![\w-])/;
    if (root.test(selector)) return selector.replace(root, prefix).replace(new RegExp(`^(\\${prefix})\\s+(html|body)(?![\\w-])`), '$1');
    return prefixed;
  },
});

export async function scopeCss(css) {
  return (await postcss([scope]).process(css, { from: undefined })).css.replace(/<\/style/gi, '');
}

export async function buildCss(used) {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  const page = await get(BASE + '/books');
  const website = new URL(/href="([^"]*\/build\/assets\/website-[\w-]+\.css)"/.exec(page)[1], BASE).href;
  const bundles = { main: [`${BASE}/new/css/main4.css`, website], product: [`${BASE}/new/css/product.css`, website] };

  for (const [name, urls] of Object.entries(bundles)) {
    let css = '';
    for (const url of urls) {
      css += (await get(url))
        .replace(/@charset[^;]+;/g, '')
        .replace(/\/\*# sourceMappingURL=[^*]*\*\//g, '')
        .replace(/url\((['"]?)(?!data:|https?:|\/\/|#)([^'")]+)\1\)/g, (_, q, rel) => `url("${new URL(rel, url).href}")`);
    }
    const root = postcss.parse(css);
    // Graphik и IBM Plex уже объявлены в наших стилях
    root.walkAtRules('font-face', rule => { if (/Graphik|IBM Plex/i.test(rule.toString())) rule.remove(); });
    const [purged] = await new PurgeCSS().purge({
      css: [{ raw: root.toString() }],
      content: used[name].map(raw => ({ raw, extension: 'html' })),
      // классы Tailwind содержат двоеточия, скобки и точки
      defaultExtractor: content => content.match(/[^<>"'`\s=]+/g) ?? [],
      safelist: { standard: [/^(show|active|open|collapse|collapsing|fade|loaded)$/], greedy: [/swiper/, /^is-/] },
      keyframes: true,
      variables: false,
    });
    let out = await scopeCss(purged.css);
    // картинки и шрифты из стилей кладутся рядом
    const refs = new Set([...out.matchAll(/url\(["']?(https?:\/\/[^"')]+)["']?\)/g)].map(m => m[1]));
    for (const ref of refs) {
      const file = createHash('sha1').update(ref).digest('hex').slice(0, 16) + path.extname(new URL(ref).pathname);
      try {
        await writeFile(path.join(OUT, file), await get(ref, 'buffer'));
        out = out.split(ref).join(file);
      } catch (e) { console.log('  из стилей не скачано', ref.slice(-60)); }
    }
    await writeFile(path.join(OUT, `${name}.css`), out);
    console.log(`  стили ${name}: ${Math.round(css.length / 1024)} КБ → ${Math.round(out.length / 1024)} КБ, файлов ${refs.size}`);
  }
}
