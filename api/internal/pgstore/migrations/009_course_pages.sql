-- Страницы курсов из конструктора. Строки только добавляются, последняя — действующая.
CREATE TABLE course_pages (
    id          bigserial PRIMARY KEY,
    course_slug text NOT NULL,
    -- NULL: страницу сняли с сайта. Тип json, а не jsonb: порядок ключей сохраняется.
    doc         json,
    author_id   text NOT NULL,
    created_at  timestamptz NOT NULL
);
CREATE INDEX course_pages_last ON course_pages (course_slug, id DESC);
