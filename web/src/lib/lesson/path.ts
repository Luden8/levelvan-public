// В адресах уроков бывают скобки и кириллица. Параметры маршрута приходят то
// закодированными, то нет, поэтому приводим к одному виду.
const segment = (value: string) => encodeURIComponent(decodeURIComponent(value));

export const lessonPath = (series: string, part: string) => `${segment(series)}/${segment(part)}`;

/** То же для адреса вида «серия/часть», как он хранится. */
export const lessonHref = (path: string) => path.split("/").map(encodeURIComponent).join("/");
