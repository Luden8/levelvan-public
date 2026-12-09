-- Уроки /pcontent. Таблица lessons занята лекциями курсов.
CREATE TABLE articles (
    path      text PRIMARY KEY,
    title     text NOT NULL,
    category  text NOT NULL DEFAULT '',
    published boolean NOT NULL,
    -- edited: создан или правлен у нас, повторный перенос его не трогает.
    edited    boolean NOT NULL DEFAULT false,
    position  integer NOT NULL,
    doc       jsonb NOT NULL
);
CREATE INDEX articles_position ON articles (position, path);

CREATE TABLE article_authors (
    id   text PRIMARY KEY,
    name text NOT NULL,
    doc  jsonb NOT NULL
);
