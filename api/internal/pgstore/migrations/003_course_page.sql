-- Данные страницы курса.

ALTER TABLE lecturers
    ADD COLUMN lectures_count integer NOT NULL DEFAULT 0,
    ADD COLUMN photo          text    NOT NULL DEFAULT '';

ALTER TABLE courses ADD COLUMN bundle text[] NOT NULL DEFAULT '{}';

ALTER TABLE tariffs ADD COLUMN period integer NOT NULL DEFAULT 0;

ALTER TABLE reviews
    ALTER COLUMN created_at DROP NOT NULL,
    ADD COLUMN lecture  text    NOT NULL DEFAULT '',
    ADD COLUMN featured boolean NOT NULL DEFAULT false;
