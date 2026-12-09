// Всё ли из карты действующего сайта открывается у нас. Читает карту с прода (только
// GET), поэтому не входит в обычные проверки: npm run coverage.
const prod = 'https://levelvan.ru', base = 'http://127.0.0.1:3100';
const locs = async url => [...(await (await fetch(url)).text()).matchAll(/<loc>\s*(.*?)\s*<\/loc>/g)].map(m => m[1]);

const paths = [];
for (const file of await locs(`${prod}/sitemap.xml`)) paths.push(...(await locs(file)).map(u => new URL(u).pathname));
// страницы, которых нет в карте, но которые на проде открываются
paths.push('/loyalty', '/referral', '/places', '/courses/travels', '/edu/picasso', '/edu/17', '/edu/5', '/courses/144', '/courses/logiccourse2', '/lecturer/100465');

const queue = [...new Set(paths)], total = queue.length, bad = [];
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let p; (p = queue.pop()) !== undefined; ) {
    const res = await fetch(base + p);
    await res.arrayBuffer();
    if (res.status !== 200) bad.push(`${res.status} ${p}`);
  }
}));
console.log(`адресов: ${total}, не открываются: ${bad.length}`);
bad.sort().slice(0, 40).forEach(b => console.log(' ', b));
process.exitCode = bad.length ? 1 : 0;
