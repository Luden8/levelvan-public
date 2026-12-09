-- Каталог. Деньги в копейках.

CREATE TABLE categories (
    slug     text PRIMARY KEY,
    name     text NOT NULL,
    position integer NOT NULL
);

CREATE TABLE lecturers (
    id            text PRIMARY KEY,
    name          text NOT NULL,
    title         text NOT NULL,
    bio           text NOT NULL,
    rating        double precision NOT NULL,
    reviews_count integer NOT NULL,
    position      integer NOT NULL
);

CREATE TABLE courses (
    slug          text PRIMARY KEY,
    title         text NOT NULL,
    subtitle      text NOT NULL,
    category_slug text NOT NULL REFERENCES categories (slug),
    lecturer_id   text NOT NULL REFERENCES lecturers (id),
    description   text NOT NULL,
    cover_palette text NOT NULL,
    cover_motif   text NOT NULL,
    starts_at     timestamptz,
    rating        double precision NOT NULL,
    ratings_count integer NOT NULL,
    blocks        jsonb NOT NULL DEFAULT '[]',
    position      integer NOT NULL
);

CREATE TABLE lessons (
    course_slug  text NOT NULL REFERENCES courses (slug) ON DELETE CASCADE,
    number       integer NOT NULL,
    title        text NOT NULL,
    summary      text NOT NULL,
    duration_min integer NOT NULL CHECK (duration_min > 0),
    PRIMARY KEY (course_slug, number)
);

CREATE TABLE tariffs (
    course_slug  text NOT NULL REFERENCES courses (slug) ON DELETE CASCADE,
    code         text NOT NULL,
    name         text NOT NULL,
    features     text[] NOT NULL,
    base_kopecks bigint NOT NULL CHECK (base_kopecks >= 0),
    popular      boolean NOT NULL,
    position     integer NOT NULL,
    PRIMARY KEY (course_slug, code)
);

CREATE TABLE reviews (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_slug text NOT NULL REFERENCES courses (slug) ON DELETE CASCADE,
    author      text NOT NULL,
    created_at  timestamptz NOT NULL,
    stars       integer NOT NULL CHECK (stars BETWEEN 1 AND 5),
    body        text NOT NULL
);
CREATE INDEX reviews_course ON reviews (course_slug);

CREATE TABLE faq (
    position integer PRIMARY KEY,
    question text NOT NULL,
    answer   text NOT NULL
);

-- Действующая акция одна.
CREATE TABLE promo (
    singleton        boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    title            text NOT NULL,
    subtitle         text NOT NULL,
    discount_percent integer NOT NULL CHECK (discount_percent BETWEEN 0 AND 99)
);

CREATE TABLE subscribers (
    email      text PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Аккаунты.

CREATE TABLE users (
    id            text PRIMARY KEY,
    name          text NOT NULL,
    email         text NOT NULL UNIQUE,
    phone         text NOT NULL,
    password_hash bytea NOT NULL,
    password_salt bytea NOT NULL,
    created_at    timestamptz NOT NULL
);

CREATE TABLE sessions (
    token_hash text PRIMARY KEY,
    user_id    text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);

-- Магазин.

CREATE TABLE carts (
    id         text PRIMARY KEY,
    promocode  text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE cart_items (
    cart_id     text NOT NULL REFERENCES carts (id) ON DELETE CASCADE,
    course_slug text NOT NULL,
    tariff_code text NOT NULL,
    position    integer NOT NULL,
    PRIMARY KEY (cart_id, course_slug),
    FOREIGN KEY (course_slug, tariff_code) REFERENCES tariffs (course_slug, code) ON DELETE CASCADE
);

CREATE TABLE orders (
    id             text PRIMARY KEY,
    number         bigint GENERATED ALWAYS AS IDENTITY,
    user_id        text NOT NULL REFERENCES users (id),
    cart_id        text NOT NULL,
    promocode      text NOT NULL,
    promo_discount bigint NOT NULL,
    total          bigint NOT NULL CHECK (total >= 0),
    status         text NOT NULL CHECK (status IN ('pending', 'paid')),
    method         text NOT NULL,
    created_at     timestamptz NOT NULL,
    paid_at        timestamptz
);
CREATE INDEX orders_user ON orders (user_id, number DESC);

-- Строки заказа хранят название и цену на момент покупки, поэтому без ссылки на курс.
CREATE TABLE order_lines (
    order_id    text NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    position    integer NOT NULL,
    course_slug text NOT NULL,
    title       text NOT NULL,
    tariff_code text NOT NULL,
    tariff_name text NOT NULL,
    amount      bigint NOT NULL,
    PRIMARY KEY (order_id, position)
);

-- Первичный ключ не даёт купить один курс дважды даже при параллельных оплатах.
CREATE TABLE enrollments (
    user_id     text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    course_slug text NOT NULL REFERENCES courses (slug),
    tariff_code text NOT NULL,
    created_at  timestamptz NOT NULL,
    PRIMARY KEY (user_id, course_slug)
);

CREATE TABLE lesson_progress (
    user_id      text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    course_slug  text NOT NULL REFERENCES courses (slug) ON DELETE CASCADE,
    lesson       integer NOT NULL,
    position_sec integer NOT NULL,
    completed    boolean NOT NULL,
    PRIMARY KEY (user_id, course_slug, lesson)
);
