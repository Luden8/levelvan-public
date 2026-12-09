// Цветные слова внутри текста. Хранятся прямо в строке: *слова* — второй цвет блока,
// ⟦#2a6f4b|слова⟧ — свой цвет. Человек этих значков не видит: в поле правки сразу цветные слова.

/** Кусок текста одного цвета: без цвета, "accent" или #hex. */
export type Run = { text: string; color?: string };

const mark = /\*([^*]+)\*|⟦(#[0-9a-f]{3,8})\|([^⟦⟧]*)⟧/gi;

export function parse(source: string): Run[] {
  const runs: Run[] = [];
  let end = 0;
  for (const match of source.matchAll(mark)) {
    if (match.index > end) runs.push({ text: source.slice(end, match.index) });
    runs.push(match[1] !== undefined ? { text: match[1], color: "accent" } : { text: match[3], color: match[2].toLowerCase() });
    end = match.index + match[0].length;
  }
  if (end < source.length) runs.push({ text: source.slice(end) });
  return runs;
}

export function serialize(runs: Run[]) {
  const joined: Run[] = [];
  for (const run of runs) {
    const last = joined.at(-1);
    if (last && last.color === run.color) last.text += run.text;
    else if (run.text) joined.push({ ...run });
  }
  return joined
    .map(({ text, color }) => {
      if (!color) return text;
      return color === "accent" ? `*${text.replaceAll("*", "")}*` : `⟦${color}|${text.replace(/[⟦⟧]/g, "")}⟧`;
    })
    .join("");
}

/** Текст без значков цвета. */
export const plain = (source: string) =>
  parse(source)
    .map((run) => run.text)
    .join("");
