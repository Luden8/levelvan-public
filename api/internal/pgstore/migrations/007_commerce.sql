-- Скидки, возвраты, бонусы, избранное, отзывы, письма, восстановление пароля.
-- Правила и что в них придумано: docs/server-logic.md.

CREATE TABLE promocodes (
    code             text PRIMARY KEY,
    kind             text    NOT NULL CHECK (kind IN ('percent', 'amount')),
    -- процент или копейки
    value            bigint  NOT NULL CHECK (value > 0),
    expires_at       timestamptz,
    max_uses         integer NOT NULL DEFAULT 0,
    first_order_only boolean NOT NULL DEFAULT false,
    active           boolean NOT NULL DEFAULT true
);
INSERT INTO promocodes (code, kind, value, first_order_only) VALUES
    ('WELCOME', 'amount', 50000, true),
    ('MINUS10', 'percent', 10, false);

ALTER TABLE users ADD COLUMN referral_code text UNIQUE;
ALTER TABLE carts ADD COLUMN friend_code text NOT NULL DEFAULT '';

ALTER TABLE orders
    ADD COLUMN sale_discount    bigint  NOT NULL DEFAULT 0,
    ADD COLUMN loyalty_percent  integer NOT NULL DEFAULT 0,
    ADD COLUMN loyalty_discount bigint  NOT NULL DEFAULT 0,
    ADD COLUMN friend_discount  bigint  NOT NULL DEFAULT 0,
    ADD COLUMN bonus_spent      bigint  NOT NULL DEFAULT 0,
    ADD COLUMN inviter_id       text    NOT NULL DEFAULT '',
    ADD COLUMN refunded_at      timestamptz;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN ('pending', 'paid', 'refunded'));

-- непустое previous_tariff значит, что строка повышает тариф уже купленного курса
ALTER TABLE order_lines ADD COLUMN previous_tariff text NOT NULL DEFAULT '';

CREATE TABLE bonus_entries (
    id         bigserial PRIMARY KEY,
    user_id    text        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    amount     bigint      NOT NULL,
    reason     text        NOT NULL,
    order_id   text        NOT NULL,
    created_at timestamptz NOT NULL
);
CREATE INDEX bonus_user ON bonus_entries (user_id);

CREATE TABLE favorites (
    user_id     text        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    course_slug text        NOT NULL,
    created_at  timestamptz NOT NULL,
    PRIMARY KEY (user_id, course_slug)
);

CREATE TABLE user_reviews (
    id         text PRIMARY KEY,
    user_id    text        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- course:<slug> или edu:<slug>
    subject    text        NOT NULL,
    lecture    integer     NOT NULL DEFAULT 0,
    rating     integer     NOT NULL CHECK (rating BETWEEN 1 AND 5),
    body       text        NOT NULL,
    private    boolean     NOT NULL,
    status     text        NOT NULL CHECK (status IN ('new', 'published', 'rejected')),
    created_at timestamptz NOT NULL,
    UNIQUE (user_id, subject, lecture)
);
CREATE INDEX user_reviews_subject ON user_reviews (subject, status);

CREATE TABLE mails (
    id         bigserial PRIMARY KEY,
    recipient  text        NOT NULL,
    subject    text        NOT NULL,
    body       text        NOT NULL,
    created_at timestamptz NOT NULL,
    sent_at    timestamptz,
    attempts   integer     NOT NULL DEFAULT 0,
    error      text        NOT NULL DEFAULT ''
);

CREATE TABLE password_resets (
    token_hash text PRIMARY KEY,
    user_id    text        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
