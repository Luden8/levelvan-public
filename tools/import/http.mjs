export const BASE = 'https://levelvan.ru';
export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** GET с повторами: тело читается внутри попытки, чтобы таймаут на нём тоже повторялся. */
export async function get(url, as = 'text') {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60000) });
      if (res.status === 404) throw Object.assign(new Error(`GET ${url}: 404`), { final: true });
      if (!res.ok) throw new Error(`GET ${url}: ${res.status}`);
      return as === 'buffer' ? Buffer.from(await res.arrayBuffer()) : await res.text();
    } catch (e) {
      if (e.final || attempt === 3) throw e;
      await sleep(1500 * attempt);
    }
  }
}

/** window.name = {…}; значение вырезается по скобкам с учётом строк. */
export function windowVar(html, name) {
  const m = new RegExp(`window\\.${name}\\s*=\\s*`).exec(html);
  if (!m) return undefined;
  const start = m.index + m[0].length;
  if (html[start] !== '[' && html[start] !== '{') return undefined;
  let depth = 0, inString = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inString) { if (c === '\\') i++; else if (c === '"') inString = false; continue; }
    if (c === '"') inString = true;
    else if (c === '[' || c === '{') depth++;
    else if ((c === ']' || c === '}') && --depth === 0) return JSON.parse(html.slice(start, i + 1));
  }
  return undefined;
}
