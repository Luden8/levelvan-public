// Шрифты конструктора: набор с кириллицей и свои загруженные. Файлы набора скачивает
// tools/fonts/fetch.mjs (в web/public/fonts/lib) и пишет им @font-face в components/builder/fonts.css.

export type Font = {
  id: string;
  name: string;
  group: "Фирменные" | "Без засечек" | "С засечками" | "Акцентные";
  weights: number[];
  /** Что просить у Google Fonts: «100..900» — переменный шрифт. Нет — файл уже лежит у нас. */
  google?: string;
};

const range = (from: number, to: number) => Array.from({ length: (to - from) / 100 + 1 }, (_, i) => from + i * 100);

export const fonts: Font[] = [
  { id: "graphik", name: "Graphik", group: "Фирменные", weights: [300, 400, 500, 700] },
  { id: "plex", name: "IBM Plex Sans", group: "Фирменные", weights: [400, 500, 600, 700] },

  { id: "montserrat", name: "Montserrat", group: "Без засечек", weights: range(100, 900), google: "100..900" },
  { id: "roboto-condensed", name: "Roboto Condensed", group: "Без засечек", weights: range(100, 900), google: "100..900" },
  { id: "fira-condensed", name: "Fira Sans Extra Condensed", group: "Без засечек", weights: [300, 400, 500, 700, 900], google: "300;400;500;700;900" },
  { id: "oswald", name: "Oswald", group: "Без засечек", weights: range(200, 700), google: "200..700" },

  { id: "playfair", name: "Playfair Display", group: "С засечками", weights: range(400, 900), google: "400..900" },
  { id: "cormorant", name: "Cormorant Garamond", group: "С засечками", weights: range(300, 700), google: "300..700" },
  { id: "pt-serif", name: "PT Serif", group: "С засечками", weights: [400, 700], google: "400;700" },
  { id: "roboto-slab", name: "Roboto Slab", group: "С засечками", weights: range(100, 900), google: "100..900" },
  { id: "alegreya", name: "Alegreya", group: "С засечками", weights: range(400, 900), google: "400..900" },
  { id: "alegreya-sc", name: "Alegreya SC", group: "С засечками", weights: [400, 500, 700, 900], google: "400;500;700;900" },

  { id: "unbounded", name: "Unbounded", group: "Акцентные", weights: range(200, 900), google: "200..900" },
  { id: "russo", name: "Russo One", group: "Акцентные", weights: [400], google: "400" },
  { id: "rubik-mono", name: "Rubik Mono One", group: "Акцентные", weights: [400], google: "400" },
  { id: "lobster", name: "Lobster", group: "Акцентные", weights: [400], google: "400" },
  { id: "el-messiri", name: "El Messiri", group: "Акцентные", weights: range(400, 700), google: "400..700" },
  { id: "caveat", name: "Caveat", group: "Акцентные", weights: range(400, 700), google: "400..700" },
  { id: "press-start", name: "Press Start 2P", group: "Акцентные", weights: [400], google: "400" },
];

/** Свой шрифт задаётся адресом загруженного файла. */
export const uploadedFont = /^\/builder-media\/([a-f0-9]{32})\.(woff2|woff|ttf|otf)$/;

export const isFont = (value: unknown): value is string => typeof value === "string" && (uploadedFont.test(value) || fonts.some((font) => font.id === value));

/** Имя семейства в CSS для значения style.font. */
export function fontFamily(value: string): string {
  const own = uploadedFont.exec(value);
  if (own) return `"lv-u-${own[1]}",system-ui,sans-serif`;
  const font = fonts.find((item) => item.id === value);
  if (!font) return "";
  if (!font.google) return `"${font.name}",system-ui,sans-serif`;
  return `"lv-${font.id}",system-ui,sans-serif`;
}

/** Объявление загруженного шрифта. Файл один, поэтому служит для любой жирности. */
export const fontFace = (value: string) => {
  const own = uploadedFont.exec(value);
  return own ? `@font-face{font-family:"lv-u-${own[1]}";src:url("${value}");font-weight:100 900;font-display:swap}` : "";
};

/** Начертания, из которых есть смысл выбирать. */
export const weightsOf = (value: string | undefined) => (value && uploadedFont.test(value) ? [] : (fonts.find((font) => font.id === (value ?? "graphik"))?.weights ?? []));
