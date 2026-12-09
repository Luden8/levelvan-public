"use client";

import { useState } from "react";
import { saveLesson } from "@/app/admin-actions";
import { Article } from "@/lib/lesson/Article";
import { localMedia } from "@/lib/lesson/media";
import { lessonHref } from "@/lib/lesson/path";
import { plural, renderLesson } from "@/lib/lesson/render";
import type { Author, Block, Lesson, Picture, Question, Section } from "@/lib/lesson/types";
import admin from "../../../admin.module.css";
import { SaveBar } from "../../../SaveBar";
import { useSave } from "../../../useSave";
import styles from "./editor.module.css";
import { RichText } from "./RichText";

type CourseChoice = { path: string; title: string; lessons: number };

// У блоков и вопросов нет своих номеров, а React при перестановке нужен постоянный ключ.
let counter = 0;
function stamp<T>(value: T): T {
  if (Array.isArray(value)) value.forEach(stamp);
  else if (value && typeof value === "object") {
    Object.values(value).forEach(stamp);
    (value as { _key?: number })._key ??= ++counter;
  }
  return value;
}
const keyOf = (value: unknown) => (value as { _key: number })._key;
const lectures = (n: number) => plural(n, "лекция", "лекции", "лекций");

const move = <T,>(list: T[], from: number, to: number) => list.splice(to, 0, ...list.splice(from, 1));

const BLOCKS: Record<Block["type"], string> = {
  text: "Текст",
  heading: "Подзаголовок",
  key: "Коротко",
  quote: "Цитата",
  gallery: "Картинки",
  offer: "Вставка курса",
};

const emptyBlock = (type: Block["type"]): Block => {
  switch (type) {
    case "quote":
      return { type, html: "<p></p>", cite: "", long: false };
    case "gallery":
      return { type, layout: "single", intro: "", pictures: [emptyPicture()], captionHtml: "" };
    case "offer":
      return { type };
    default:
      return { type, html: type === "heading" ? "" : "<p><br></p>" };
  }
};
const emptyPicture = (): Picture => ({ src: "", alt: "", caption: "", badge: "", eager: false });

function Moves({ index, count, what, onMove, onRemove }: { index: number; count: number; what: string; onMove: (to: number) => void; onRemove: () => void }) {
  return (
    <span className={styles.moves}>
      <button type="button" disabled={index === 0} aria-label={`${what} выше`} onClick={() => onMove(index - 1)}>
        ↑
      </button>
      <button type="button" disabled={index === count - 1} aria-label={`${what} ниже`} onClick={() => onMove(index + 1)}>
        ↓
      </button>
      <button type="button" aria-label={`Удалить: ${what.toLowerCase()}`} onClick={onRemove}>
        ✕
      </button>
    </span>
  );
}

export function Editor({
  series,
  part,
  initial,
  authors,
  courses,
}: {
  series: string;
  part: string;
  initial: Lesson;
  authors: Author[];
  courses: CourseChoice[];
}) {
  const [lesson, setLesson] = useState(() => stamp(structuredClone(initial)));
  const [preview, setPreview] = useState(false);
  const { state, pending, dirty, touch, onSubmit } = useSave(saveLesson.bind(null, series, part));

  const update = (change: (draft: Lesson) => void) => {
    setLesson((previous) => {
      const draft = structuredClone(previous);
      change(draft);
      return stamp(draft);
    });
    touch();
  };

  /** Перестановка и удаление разделов: вопросы и вставка курса ссылаются на номера. */
  const reorder = (change: (sections: Section[]) => void) =>
    update((d) => {
      const before = d.sections.map(keyOf);
      change(d.sections);
      const after = d.sections.map(keyOf);
      const renumber = (n: number) => (n ? after.indexOf(before[n - 1]) + 1 : 0);
      d.quiz.forEach((q) => (q.section = renumber(q.section)));
      if (d.course) d.course.after = renumber(d.course.after);
    });

  const published = lesson.published;
  const course = lesson.course;

  return (
    <>
      <form
        onSubmit={onSubmit}
        // Enter в однострочном поле не должен сохранять недописанный урок.
        onKeyDown={(e) => e.key === "Enter" && e.target instanceof HTMLInputElement && e.preventDefault()}
      >
        <input type="hidden" name="lesson" value={JSON.stringify(lesson)} />
        <div className={styles.bar}>
          <div className={styles.tabs}>
            <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>
              Редактор
            </button>
            <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>
              Предпросмотр
            </button>
            {published && (
              <a href={`/pcontent/${lessonHref(lesson.path)}`} target="_blank">
                Открыть на сайте
              </a>
            )}
          </div>
          <SaveBar state={state} pending={pending} dirty={dirty} />
        </div>

        <div className={`${admin.form} ${styles.form}`} hidden={preview}>
          <fieldset>
            <legend>Урок</legend>
            <label className={admin.check}>
              <input type="checkbox" checked={published} onChange={(e) => update((d) => void (d.published = e.target.checked))} />
              Опубликован
            </label>
            <label>
              Название
              <input value={lesson.title} onChange={(e) => update((d) => void (d.title = e.target.value))} />
            </label>
            <label>
              Рубрика над названием (через « · »)
              <input
                defaultValue={lesson.crumbs.join(" · ")}
                onChange={(e) => update((d) => void (d.crumbs = e.target.value.split("·").map((c) => c.trim()).filter(Boolean)))}
              />
            </label>
            <div>
              <p className={styles.label}>Вступление под названием</p>
              <RichText label="Вступление" look="mx-lead" value={lesson.leadHtml} onChange={(html) => update((d) => void (d.leadHtml = html))} />
            </div>
            <div className={styles.row}>
              <label>
                Автор
                <select value={lesson.authorId} onChange={(e) => update((d) => void (d.authorId = e.target.value))}>
                  <option value="">без автора</option>
                  {authors.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                После имени в подписи
                <input value={lesson.byline} placeholder=", историк" onChange={(e) => update((d) => void (d.byline = e.target.value))} />
              </label>
              <label>
                Минут чтения (0 — посчитать)
                <input type="number" min={0} max={600} value={lesson.minutes} onChange={(e) => update((d) => void (d.minutes = Number(e.target.value)))} />
              </label>
            </div>
            <label className={admin.check}>
              <input type="checkbox" checked={lesson.adult} onChange={(e) => update((d) => void (d.adult = e.target.checked))} />
              Пометка 18+
            </label>
          </fieldset>

          <fieldset>
            <legend>Главное за минуту</legend>
            {lesson.summary.map((item, i) => (
              // пункты — обычные строки, ключом служит место
              <div key={`${i}/${lesson.summary.length}`} className={styles.line}>
                <textarea aria-label={`Пункт ${i + 1}`} rows={2} value={item} onChange={(e) => update((d) => void (d.summary[i] = e.target.value))} />
                <Moves
                  index={i}
                  count={lesson.summary.length}
                  what="Пункт"
                  onMove={(to) => update((d) => void move(d.summary, i, to))}
                  onRemove={() => update((d) => void d.summary.splice(i, 1))}
                />
              </div>
            ))}
            <div className={admin.actions}>
              <button type="button" onClick={() => update((d) => void d.summary.push(""))}>
                Добавить пункт
              </button>
            </div>
          </fieldset>

          {lesson.sections.map((section, si) => (
            <fieldset key={keyOf(section)}>
              <legend>Раздел {si + 1}</legend>
              <Moves
                index={si}
                count={lesson.sections.length}
                what="Раздел"
                onMove={(to) => reorder((s) => void move(s, si, to))}
                onRemove={() => reorder((s) => void s.splice(si, 1))}
              />
              <div className={styles.row}>
                <label>
                  Заголовок (с ним раздел попадает в оглавление)
                  <input value={section.title} onChange={(e) => update((d) => void (d.sections[si].title = e.target.value))} />
                </label>
                <label>
                  Коротко для оглавления
                  <input value={section.toc} onChange={(e) => update((d) => void (d.sections[si].toc = e.target.value))} />
                </label>
              </div>
              {section.blocks.map((block, bi) => {
                const set = (change: (b: Block) => void) => update((d) => change(d.sections[si].blocks[bi]));
                const html = (value: string) => set((b) => void ("html" in b && (b.html = value)));
                return (
                  <div key={keyOf(block)} className={styles.block}>
                    <div className={styles.head}>
                      <b>{BLOCKS[block.type]}</b>
                      <Moves
                        index={bi}
                        count={section.blocks.length}
                        what="Блок"
                        onMove={(to) => update((d) => void move(d.sections[si].blocks, bi, to))}
                        onRemove={() => update((d) => void d.sections[si].blocks.splice(bi, 1))}
                      />
                    </div>
                    {block.type === "text" && <RichText label="Текст" look="mx-text" value={block.html} onChange={html} terms={lesson.terms} video />}
                    {block.type === "heading" && <RichText label="Подзаголовок" look="mx-h3" value={block.html} onChange={html} />}
                    {block.type === "key" && <RichText label="Коротко" look="mx-key" value={block.html} onChange={html} terms={lesson.terms} />}
                    {block.type === "quote" && (
                      <>
                        <RichText label="Цитата" look="mx-quote" value={block.html} onChange={html} />
                        <label>
                          Подпись под цитатой
                          <input value={block.cite} onChange={(e) => set((b) => void (b.type === "quote" && (b.cite = e.target.value)))} />
                        </label>
                        <label className={admin.check}>
                          <input type="checkbox" checked={block.long} onChange={(e) => set((b) => void (b.type === "quote" && (b.long = e.target.checked)))} />
                          Длинная цитата
                        </label>
                      </>
                    )}
                    {block.type === "gallery" && <Gallery block={block} set={set} />}
                    {block.type === "offer" && <p className={admin.hint}>Здесь встанет вставка «Курс по теме».</p>}
                  </div>
                );
              })}
              <div className={admin.actions}>
                {(["text", "heading", "key", "quote", "gallery"] as const).map((type) => (
                  <button key={type} type="button" onClick={() => update((d) => void d.sections[si].blocks.push(emptyBlock(type)))}>
                    + {BLOCKS[type]}
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
          <div className={admin.actions}>
            <button type="button" onClick={() => update((d) => void d.sections.push({ title: "", toc: "", blocks: [emptyBlock("text")] }))}>
              Добавить раздел
            </button>
          </div>

          <fieldset>
            <legend>Термины</legend>
            <p className={admin.hint}>Чтобы слово в тексте открывало карточку, выделите его и выберите термин в «Термин…».</p>
            {lesson.terms.map((term, i) => (
              <div key={term.id} className={styles.line}>
                <input aria-label="Термин" value={term.name} placeholder="Термин" onChange={(e) => update((d) => void (d.terms[i].name = e.target.value))} />
                <textarea aria-label="Объяснение" rows={2} value={term.definition} placeholder="Объяснение" onChange={(e) => update((d) => void (d.terms[i].definition = e.target.value))} />
                <Moves
                  index={i}
                  count={lesson.terms.length}
                  what="Термин"
                  onMove={(to) => update((d) => void move(d.terms, i, to))}
                  onRemove={() => update((d) => void d.terms.splice(i, 1))}
                />
              </div>
            ))}
            <div className={admin.actions}>
              <button type="button" onClick={() => update((d) => void d.terms.push({ id: Math.max(0, ...d.terms.map((t) => t.id)) + 1, name: "", definition: "" }))}>
                Добавить термин
              </button>
            </div>
          </fieldset>

          <fieldset>
            <legend>Проверьте себя</legend>
            {lesson.quiz.map((q, qi) => (
              <Quiz
                key={keyOf(q)}
                question={q}
                number={qi + 1}
                sections={lesson.sections}
                set={(change) => update((d) => change(d.quiz[qi]))}
                moves={
                  <Moves
                    index={qi}
                    count={lesson.quiz.length}
                    what="Вопрос"
                    onMove={(to) => update((d) => void move(d.quiz, qi, to))}
                    onRemove={() => update((d) => void d.quiz.splice(qi, 1))}
                  />
                }
              />
            ))}
            <div className={admin.actions}>
              <button
                type="button"
                onClick={() =>
                  update(
                    (d) =>
                      void d.quiz.push({
                        section: 0,
                        by: "Вопрос лектора",
                        mediaHtml: "",
                        text: "",
                        options: [0, 1, 2].map((i) => ({ html: "", right: i === 0, reply: "" })),
                      }),
                  )
                }
              >
                Добавить вопрос
              </button>
            </div>
          </fieldset>

          <fieldset>
            <legend>Курс по теме</legend>
            <label>
              Курс из каталога
              <select
                value={course?.path ?? ""}
                onChange={(e) => {
                  const chosen = courses.find((c) => c.path === e.target.value);
                  update((d) => {
                    if (!e.target.value) {
                      d.course = null;
                      d.sections.forEach((s) => (s.blocks = s.blocks.filter((b) => b.type !== "offer")));
                    } else if (chosen) {
                      d.course = { path: chosen.path, title: chosen.title, text: "", meta: lectures(chosen.lessons), after: d.course?.after ?? Math.min(1, d.sections.length) };
                    }
                  });
                }}
              >
                <option value="">не показывать</option>
                {course && !courses.some((c) => c.path === course.path) && <option value={course.path}>{course.title}</option>}
                {courses.map((c) => (
                  <option key={c.path} value={c.path}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            {course && (
              <>
                <label>
                  Название в плашках
                  <input value={course.title} onChange={(e) => update((d) => void (d.course!.title = e.target.value))} />
                </label>
                <label>
                  Описание
                  <textarea rows={3} value={course.text} onChange={(e) => update((d) => void (d.course!.text = e.target.value))} />
                </label>
                <div className={styles.row}>
                  <label>
                    Подпись («7 лекций»)
                    <input value={course.meta} onChange={(e) => update((d) => void (d.course!.meta = e.target.value))} />
                  </label>
                  <label>
                    Вставка в тексте
                    <select value={course.after} onChange={(e) => update((d) => void (d.course!.after = Number(e.target.value)))}>
                      <option value={0}>без вставки</option>
                      {lesson.sections.map((s, i) => (
                        <option key={keyOf(s)} value={i + 1}>
                          после раздела {i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            )}
          </fieldset>

          <fieldset>
            <legend>Курсы под автором</legend>
            <label>
              Заголовок списка
              <input value={lesson.card.coursesTitle} placeholder="Курсы автора" onChange={(e) => update((d) => void (d.card.coursesTitle = e.target.value))} />
            </label>
            {lesson.card.courses.map((c, i) => (
              <div key={keyOf(c)} className={styles.line}>
                <input aria-label="Название курса" value={c.title} onChange={(e) => update((d) => void (d.card.courses[i].title = e.target.value))} />
                <input aria-label="Адрес курса" value={c.path} onChange={(e) => update((d) => void (d.card.courses[i].path = e.target.value))} />
                <input aria-label="Подпись курса" value={c.meta} onChange={(e) => update((d) => void (d.card.courses[i].meta = e.target.value))} />
                <Moves
                  index={i}
                  count={lesson.card.courses.length}
                  what="Курс"
                  onMove={(to) => update((d) => void move(d.card.courses, i, to))}
                  onRemove={() => update((d) => void d.card.courses.splice(i, 1))}
                />
              </div>
            ))}
            <select
              aria-label="Добавить курс под автором"
              value=""
              onChange={(e) => {
                const c = courses.find((x) => x.path === e.target.value);
                if (c) update((d) => void d.card.courses.push({ path: c.path, title: c.title, meta: lectures(c.lessons) }));
              }}
            >
              <option value="">Добавить курс…</option>
              {courses.map((c) => (
                <option key={c.path} value={c.path}>
                  {c.title}
                </option>
              ))}
            </select>
          </fieldset>
        </div>
      </form>

      {preview && <Article html={localMedia(renderLesson(lesson, authors.find((a) => a.id === lesson.authorId) ?? null))} />}
    </>
  );
}

function Gallery({ block, set }: { block: Extract<Block, { type: "gallery" }>; set: (change: (b: Block) => void) => void }) {
  const edit = (change: (g: Extract<Block, { type: "gallery" }>) => void) => set((b) => void (b.type === "gallery" && change(b)));
  return (
    <>
      <div className={styles.row}>
        <label>
          Вид
          <select value={block.layout} onChange={(e) => edit((g) => void (g.layout = e.target.value as typeof g.layout))}>
            <option value="single">одна картинка</option>
            <option value="rows">рядами</option>
            <option value="strip">лента с листанием</option>
          </select>
        </label>
        <label>
          Текст перед картинками
          <input value={block.intro} onChange={(e) => edit((g) => void (g.intro = e.target.value))} />
        </label>
      </div>
      {block.pictures.map((p, i) => (
        <div key={keyOf(p)} className={styles.line}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.src && <img src={p.src} alt="" className={styles.thumb} />}
          <input aria-label="Адрес картинки" placeholder="https://…" value={p.src} onChange={(e) => edit((g) => void (g.pictures[i].src = e.target.value))} />
          <input
            aria-label="Подпись картинки"
            placeholder="Подпись"
            value={p.caption}
            onChange={(e) => edit((g) => void Object.assign(g.pictures[i], { caption: e.target.value, alt: e.target.value }))}
          />
          <Moves
            index={i}
            count={block.pictures.length}
            what="Картинку"
            onMove={(to) => edit((g) => void move(g.pictures, i, to))}
            onRemove={() => edit((g) => void g.pictures.splice(i, 1))}
          />
        </div>
      ))}
      <div className={admin.actions}>
        <button type="button" onClick={() => edit((g) => void g.pictures.push(emptyPicture()))}>
          Добавить картинку
        </button>
      </div>
    </>
  );
}

function Quiz({
  question,
  number,
  sections,
  set,
  moves,
}: {
  question: Question;
  number: number;
  sections: Section[];
  set: (change: (q: Question) => void) => void;
  moves: React.ReactNode;
}) {
  return (
    <div className={styles.block}>
      <div className={styles.head}>
        <b>Вопрос {number}</b>
        {moves}
      </div>
      <label>
        Вопрос
        <textarea rows={2} value={question.text} onChange={(e) => set((q) => void (q.text = e.target.value))} />
      </label>
      <label>
        Где перечитать при ошибке
        <select value={question.section} onChange={(e) => set((q) => void (q.section = Number(e.target.value)))}>
          <option value={0}>не указано</option>
          {sections.map((s, i) =>
            s.title ? (
              <option key={keyOf(s)} value={i + 1}>
                {s.title}
              </option>
            ) : null,
          )}
        </select>
      </label>
      {question.mediaHtml && <p className={admin.hint}>К вопросу приложены картинки или видео, они сохраняются как есть.</p>}
      {question.options.map((o, i) => (
        <div key={keyOf(o)} className={styles.option}>
          <label className={admin.check}>
            <input
              type="radio"
              name={`right-${keyOf(question)}`}
              checked={o.right}
              onChange={() => set((q) => q.options.forEach((x, j) => (x.right = j === i)))}
            />
            верный
          </label>
          <input aria-label={`Вариант ${i + 1}`} placeholder={`Вариант ${i + 1}`} value={o.html} onChange={(e) => set((q) => void (q.options[i].html = e.target.value))} />
          <textarea
            aria-label={`Объяснение к варианту ${i + 1}`}
            placeholder="Что ответить выбравшему"
            rows={2}
            value={o.reply}
            onChange={(e) => set((q) => void (q.options[i].reply = e.target.value))}
          />
          <button type="button" aria-label={`Удалить вариант ${i + 1}`} disabled={question.options.length <= 2} onClick={() => set((q) => void q.options.splice(i, 1))}>
            ✕
          </button>
        </div>
      ))}
      <div className={admin.actions}>
        <button type="button" onClick={() => set((q) => void q.options.push({ html: "", right: false, reply: "" }))}>
          Добавить вариант
        </button>
      </div>
    </div>
  );
}
