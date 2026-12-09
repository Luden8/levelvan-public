-- Темы, у которых есть своя страница, но нет места в шапке.
ALTER TABLE categories ADD COLUMN hidden boolean NOT NULL DEFAULT false;
