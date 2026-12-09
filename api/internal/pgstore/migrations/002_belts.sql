-- Модель действующего сайта: два вида товаров, обложки и подборки на страницах.

ALTER TABLE categories ADD COLUMN color text NOT NULL DEFAULT '';

ALTER TABLE courses
    ADD COLUMN kind         text    NOT NULL DEFAULT 'course' CHECK (kind IN ('course', 'recording')),
    ADD COLUMN image        text    NOT NULL DEFAULT '',
    ADD COLUMN title_color  text    NOT NULL DEFAULT '',
    ADD COLUMN base_kopecks bigint  NOT NULL DEFAULT 0 CHECK (base_kopecks >= 0),
    ADD COLUMN duration_min integer NOT NULL DEFAULT 0,
    ALTER COLUMN lecturer_id DROP NOT NULL;

CREATE TABLE belts (
    position      integer PRIMARY KEY,
    page          text NOT NULL,
    title         text NOT NULL,
    category_slug text REFERENCES categories (slug),
    grp           text NOT NULL DEFAULT ''
);
CREATE INDEX belts_page ON belts (page, position);

CREATE TABLE belt_items (
    belt        integer NOT NULL REFERENCES belts (position) ON DELETE CASCADE,
    position    integer NOT NULL,
    course_slug text NOT NULL REFERENCES courses (slug) ON DELETE CASCADE,
    PRIMARY KEY (belt, position)
);

ALTER TABLE promo ADD COLUMN tiers integer[] NOT NULL DEFAULT '{}';
