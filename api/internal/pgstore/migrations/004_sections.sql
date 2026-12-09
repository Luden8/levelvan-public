-- Лекторы с профилями и расписание.

ALTER TABLE lecturers
    ADD COLUMN color    text    NOT NULL DEFAULT '',
    ADD COLUMN likes    integer NOT NULL DEFAULT 0,
    ADD COLUMN video    text    NOT NULL DEFAULT '',
    ADD COLUMN listed   boolean NOT NULL DEFAULT false,
    ADD COLUMN headline text    NOT NULL DEFAULT '',
    ADD COLUMN summary  text    NOT NULL DEFAULT '',
    ADD COLUMN quote    text    NOT NULL DEFAULT '',
    ADD COLUMN about    text    NOT NULL DEFAULT '',
    ADD COLUMN reviews  jsonb   NOT NULL DEFAULT '[]';

CREATE TABLE events (
    id            integer PRIMARY KEY,
    starts_at     timestamptz NOT NULL,
    type          text NOT NULL CHECK (type IN ('webinar', 'live', 'tour')),
    title         text NOT NULL,
    category_slug text NOT NULL REFERENCES categories (slug),
    grp           text NOT NULL,
    lecturer      text NOT NULL,
    place         text NOT NULL,
    course_slug   text REFERENCES courses (slug) ON DELETE SET NULL,
    in_course     boolean NOT NULL,
    filled        boolean NOT NULL,
    rubles        bigint NOT NULL
);
CREATE INDEX events_start ON events (starts_at);
