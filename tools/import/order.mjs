// Порядок карточек берётся из отрисованной страницы: данные в разметке лежат в другом.
export const squash = s => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Заголовок подборки -> названия карточек в том порядке, в каком их видит посетитель. */
export async function domOrder(page) {
  const rows = await page.evaluate(() => [...document.querySelectorAll('main h1, main h2, main h3, main .product-card .image-overlay')]
    .map(el => [el.classList.contains('image-overlay'), el.textContent]));
  const order = new Map();
  let heading = '';
  for (const [isCard, text] of rows) {
    if (!isCard) heading = squash(text);
    else if (order.has(heading)) order.get(heading).push(squash(text));
    else order.set(heading, [squash(text)]);
  }
  return order;
}

export function sortLike(items, titles, titleOf) {
  if (!titles) return items;
  const at = item => { const i = titles.indexOf(squash(titleOf(item))); return i < 0 ? titles.length : i; };
  return [...items].sort((a, b) => at(a) - at(b));
}
