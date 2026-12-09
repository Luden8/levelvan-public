// Подстановки из данных курса человек видит словами: [название курса], а не {course.title}.
const names: Record<string, string> = {
  "course.title": "название курса",
  "lecturer.name": "имя лектора",
  "lecturer.rating": "оценка лектора",
  index: "номер",
  "item.title": "название",
  "item.summary": "описание",
  "item.name": "название тарифа",
  "item.price": "цена",
  "item.oldPrice": "цена без скидки",
  "item.features": "что входит",
  "item.access": "срок доступа",
  "item.question": "вопрос",
  "item.answer": "ответ",
  "item.author": "автор отзыва",
  "item.text": "текст отзыва",
};

export const readable = (text: string) => text.replace(/\{([a-z]+(?:\.[a-zA-Z]+)?)\}/g, (all, path) => (names[path] ? `[${names[path]}]` : all));

export const stored = (text: string) =>
  text.replace(/\[([^\][]+)\]/g, (all, name) => {
    const path = Object.keys(names).find((key) => names[key] === name);
    return path ? `{${path}}` : all;
  });

/** Своих слов нет, всё берётся из данных. */
export const onlyData = (text: string) => !text.replace(/\{[^}]*\}/g, "").replace(/[^\p{L}\p{N}]/gu, "");
