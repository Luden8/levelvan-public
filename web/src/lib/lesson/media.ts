// Картинки и ролики уроков лежат локально в public/upload по тем же путям, что на
// действующем сайте: после переезда на его домен старые адреса продолжат работать, и
// переписывать базу не придётся. Копию делает tools/import/lesson-images.mjs, он
// запускает этот файл прямо в Node.

const SOURCES: [RegExp, string][] = [
  [/^https:\/\/levelvan\.ru\/upload\//, "/upload/"],
  [/^https:\/\/admin\.levelvan\.ru\/upload\//, "/upload/admin/"],
  [/^https:\/\/kinescope\.io\/([\w-]+)\/poster\/md\.jpg$/, "/upload/kinescope/$1.jpg"],
];

/** Наш путь для внешнего файла; null — копию не держим. */
export function localPath(url: string) {
  const source = SOURCES.find(([from]) => from.test(url));
  return source ? url.replace(...source) : null;
}

/** Откуда файл взят: туда отправляется браузер, пока копии нет. */
export function originalUrl(path: string) {
  const poster = /^\/upload\/kinescope\/([\w-]+)\.jpg$/.exec(path);
  if (poster) return `https://kinescope.io/${poster[1]}/poster/md.jpg`;
  return path.startsWith("/upload/admin/")
    ? `https://admin.levelvan.ru/upload/${path.slice("/upload/admin/".length)}`
    : `https://levelvan.ru${path}`;
}

/** Подставляет наши пути в готовую разметку урока. */
export const localMedia = (html: string) =>
  html.replace(/ (src|data-video-file)="([^"]+)"/g, (found, name: string, url: string) => {
    const path = localPath(url);
    return path ? ` ${name}="${path}"` : found;
  });
