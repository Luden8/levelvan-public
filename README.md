# levelvan

Level One website: storefront, sign-up, cart, a payment stub and a personal account.
Next.js front end, Go back end, Postgres.

> **Public copy.** Content carried over from the live site is not included: lecture texts
> (`api/internal/seed/lessons.jsonl.gz` is empty), course landing pages
> (`web/src/content/landings`), content pages (`web/src/content/pages`) and lecturer
> portraits. Review authors' names have been replaced with a generic label. Without them the
> site builds and runs, but courses have no landing pages and there are no content pages or
> lessons. The scripts in `tools/import` carry them over from the live site if you have
> access to it. Where this README mentions that content, it describes the full project.

## Running

Requires Go 1.27, Node 24 and Docker.

```bash
make api   # starts Postgres and the API on http://127.0.0.1:8090
make web   # in another terminal: http://localhost:3100
```

The front end reads the API address from `API_URL`; the API itself listens on `API_ADDR`.

Trial promo codes: `WELCOME` (500 ₽ off the first order) and `MINUS10` (10%). They do not
stack with a sale: whichever is better applies.

## Behind the login and on the server

Discounts and loyalty, invite a friend, favorites, recommendations, reviews, plan upgrades,
emails, password reset, refunds. What was taken from the live site and what was invented is
in [docs/server-logic.md](docs/server-logic.md) (in Russian).

API environment variables:

| Variable | Purpose |
|---|---|
| `SITE_URL` | site address for links in emails (default `http://localhost:3100`) |
| `SMTP_ADDR`, `SMTP_FROM`, `SMTP_USER`, `SMTP_PASSWORD` | mail server; without `SMTP_ADDR` emails only pile up and are visible in the admin |
| `PAYMENT_WEBHOOK_SECRET` | signing secret for payment notifications |
| `PAYMENT_STUB` | payment simulation: `on` or `off` |

## Admin

http://localhost:3100/admin: titles, start dates, plans and prices, the sale, and the
collections on pages. A user who has already registered on the site is given the rights:

```bash
make admin EMAIL=you@example.com          # grant
make admin-revoke EMAIL=you@example.com   # revoke
```

Email is not confirmed at sign-up, so rights are granted only by a command that has
database access. A "Site management" link appears in the personal account.

Not editable from the admin: sessions in the schedule, lecturers, course programs, the set
of plans, landing page texts (in 17 of them the start date is written into the markup) and
the banner on the home page. Edits live in the database: `make db-reset` restores the
catalog from `catalog.json`.

## Lessons

2490 `/pcontent` lessons are stored in the database as blocks (sections, terms, a quiz,
images, a course on the topic). `web/src/lib/lesson/render.ts` builds the markup from them:
one piece of code for the page, the admin preview and the comparison with the original.
`article.css` comes from the live site, `runtime.js` is their `article.js` almost
unchanged, and `base.css` holds the basic rules of their site that the article styles
silently rely on.

Editor: http://localhost:3100/admin/lessons. The API cleans HTML inside blocks against an
allow-list (`api/internal/article/sanitize.go`).

Update from the live site:

```bash
node tools/import/lessons-fetch.mjs   # download pages into reference/lessons (GET only)
node tools/import/lessons.mjs         # parse, compare with the original, write the file
make lessons                          # update the database; our edits are left alone
```

**Lesson images and videos** live in `web/public/upload` under the same paths as on the
live site. To download or top up (then rebuild and restart the web server):

```bash
node tools/import/lesson-images.mjs
```

The folder is not in git, and the script deletes nothing from it; keep a copy elsewhere.
Anything missing there is fetched from `levelvan.ru` through a redirect. The videos
themselves stay in Kinescope.

Not done: image upload from the admin (links only), editing author cards, and the
subscription-only interactive versions of lessons (`/edu/<series>/…`, which lead to
`/plus`).

## Database

Postgres from `compose.yaml` listens on `127.0.0.1:5440`. The API takes its address from
`DATABASE_URL`; without it everything is kept in memory and lost on restart.

- The schema is applied at startup from `api/internal/pgstore/migrations`, in file-name
  order. Do not edit an applied file: changes go in a new file.
- An empty database is loaded with the demo catalog (`SEED_DEMO=off` disables it). Course
  dates are fixed at load time and drift into the past.
- `make db-reset` wipes the local database with all its data.

## Catalog

`api/internal/seed/catalog.json` and the covers in `web/public/media` were carried over
from the live site. To refresh (requires Chrome):

```bash
cd tools/import && npm install && npm run import
make db-reset && make api   # the database is only filled when empty
```

The import only reads: any submissions to the site and analytics counters are blocked. To
add new things without clearing the database (users and purchases stay):

```bash
node tools/import/missing.mjs [record numbers…]   # topics outside the header and records outside collections
make catalog                                      # add to the database what is missing
node tools/import/places.mjs                      # venues
```

`demo.json` is an invented set for tests. Only course pages (without collections):
`node tools/import/courses.mjs`.

**Reviews in `catalog.json` are anonymized**: every author is the generic label
"Слушатель" ("Listener"). Re-importing from the live site brings the real names back,
which are personal data. Anonymize them again before sharing the repository.

## Other sections

Lists backed by API data: lecturers and their profiles, the schedule, the catalog of
recordings.

Content pages (gifts, for companies, workshops, letters, documents, Plus, lecture
recording pages) are ready-made markup from the admin in `web/src/content/pages`. Regular
ones use the site styles from `web/public/vendor/legacy` (every rule is scoped to
`.lv-legacy`, unused ones are dropped); those built in Tilda are handled like course
landing pages. Their forms and buttons, for which we have no back end, answer "not
transferred yet".

Update in parts: `node tools/import/sections.mjs`, `node tools/import/pages.mjs`. Not
transferred: the interactive parts of the workshops and the screens behind the original's
login; the trainers on the live site are closed.

## Course pages

Each course landing page is laid out in Tilda. It is stored as content in
`web/src/content/landings/<course>.json.gz`, and Tilda's libraries from
`web/public/vendor/tilda` calculate the block layout (analytics and forms are not taken).
The shared parts (statistics, program, plans, the three-course bundle, questions, reviews)
are our components on API data.

**Landing images** come from the local copy `web/public/landing-media` (about 540 MB), and
until it exists, from the Tilda CDN. To download or top up:

```bash
cd tools/import && npm run images
```

The folder is not in git. The script and the catalog import delete nothing from it. If the
Tilda project disappears, this is the only copy, so keep it elsewhere.

Rules carried over from the site: collections on the home page, in the catalog and on topic
pages; a course counts as recorded once 60% of its lectures have passed; a 35/40/50%
discount on courses for one, two, and three or more.

## Landing page builder

`/admin/builder/<course>`: at the top the width (desktop, tablet, phone), undo, "▶ Check"
and "Publish"; on the left the page layers (`Layers.tsx`) and the AI chat; in the middle
the page itself without the site menu, with the add panel under it (`Dock.tsx`); on the
right the settings of the selected element (`Inspector.tsx`) in two tabs: "Design"
(letters, colors, background, picture, corners, and below that order or layer, columns and
their proportions, alignment, padding, width, visibility) and "Effects". On tablet and
phone, changes apply only there; their own values are highlighted and reset with "as on
desktop". The element itself has a short action menu (`Toolbar.tsx`): edit text or
picture, "+", copy, delete, ask the AI. A new section is added with the "+ Add section"
button on the border between sections. Dragging reorders sections and elements (free ones
are moved), a double click edits text in place; substitutions from course data show as
words in [brackets]. Part of a text is colored by selecting it with the mouse while
editing and choosing a color above the field (stored in the string itself,
`lib/builder/rich.ts`). Elements are also deleted with the Delete key; your own pictures
are JPG, PNG, WebP or GIF up to 8 MB, large ones are shrunk in the browser. Files live in
`web/.uploads` (not in git) and are served from `/builder-media/`.

The font is chosen under "Letters": a set with Cyrillic (`lib/builder/fonts.ts`, the files
are downloaded by `node tools/fonts/fetch.mjs` into `web/public/fonts/lib`, licenses lie
next to them) or your own WOFF2, TTF or OTF file up to 2 MB; a font set on a block is
inherited by what is inside. Shadow: ready-made variants and sliders; for text it falls
under the letters, for a picture along its outline, for a block around it. "Frosted glass"
blurs what is under the block and makes the background translucent. Your own fonts live in
`web/.uploads`, like pictures. A background picture can be repeated as tiles (an ornamental
strip, a texture), and corners can be cut diagonally instead of rounded: a solid border and
the shadow follow the cut.

A draft is visible only to the administrator (`/draft/<course>`) and stays off the site
until you press "Publish".

The free grid (called "canvas" in the code; "Free section" in the add menu, or "Design" →
"Free grid" on a block) is a block with its own grid: elements are dragged across cells,
stretched by handles and laid over one another (stacking order is "Lower"/"Higher"); the
marks at the top and left move the lines. Phone and tablet get their own arrangement.
Everything inside scales with the screen (layouts of 1280, 820 and 390 px, no more than
1.5×). Implementation: `lib/builder/board.ts`, `components/builder/overlay.ts`.

Animation (the "Effects" tab and the track under the page). For an element that is still,
you first answer "when": appearance, scroll, click or hover (or take a ready-made effect).
Then one whole action in the panel: "What changes" (size, sideways, down, rotation,
visibility, blur, curtain, colors), the "Start" and "End" values side by side, what to
click or hover, character and speed. Press "Start" or "End" and the element is moved,
pulled by its corner and rotated right on the page. On the track the actions are labeled
bars: drag them (when to start) and stretch them (how long they last); overlapping ones go
in rows; the player plays from the start, in a loop and at half speed. "Repeat" runs the
action endlessly (back and forth, or from the start): on appearance, after a click and
while the mouse is on the element, but not on scroll. "☆ To my effects" puts all of an
element's motion with this trigger on a shelf shared by all courses
(`web/.drafts/library/effects.json`), from where it is given to others. Scroll with the
"screen freezes" checkbox is an Apple-style scene. Shift+click selects several elements:
one effect for all, optionally one after another. Text moves whole, by words or by
letters. There is a "whole section at once" option: "Heading by words", "Wave", "Curtain".
On narrow widths the actions can be set separately.

This is played by [GSAP](https://gsap.com) (`components/builder/timelines.ts`), loaded
only on pages with actions; the calculations are in `lib/builder/timeline.ts`. **The GSAP
license** forbids using it, without Webflow's written consent, in no-code animation tools
that compete with Webflow: get that consent before putting the builder on a site.

Below the actions is "Pin on scroll": do not pin, pin only this element (when there is
something to scroll beside it) or the whole screen of the section (the canvas turns on by
itself). The simple effects are under it, in "Constant motion and sticking": endless
swaying and pulsing, and a stack of cards (`lib/builder/motion.ts`,
`components/builder/Motion.tsx`). With "reduce motion" set in the system, animations are
off, except freezing scenes: without them not everything there can be read. The old
"series", "scene frames" and points are converted into actions when read
(`lib/builder/legacy.ts`).

Publishing: the page is saved to Postgres (`course_pages`, rows are only appended) and
shown at the course or recording address in place of the previous one; "Take off the site"
brings the previous one back. Prices, program and reviews in the ready-made blocks come
from course data on the fly, while what was typed as text does not update by itself.

The draft history is kept in `web/.drafts` (not in git).

The AI is configured in `web/.env.local`:

```bash
ANTHROPIC_API_KEY=…      # key from console.anthropic.com; the production path
AI_PROVIDER=cli          # instead of a key, for development only: via an installed Claude Code
AI_MODEL=claude-opus-5-5 # default
AI_EFFORT=medium         # low is faster and cheaper, high is more thorough
```

The model is sent the course data, the page document and the conversation; review texts
and author names are not sent; names of uploaded files are. Implementation:
`web/src/lib/builder` (format, validation, edits, `ai/`).

## Checks

```bash
make test      # API on in-memory storage, types and front-end build
make test-db   # the same API tests on a real Postgres
cd tools/e2e && npm run coverage   # does everything on the production site map open here
```

## API

| Method and path | Returns |
|---|---|
| `GET /healthz` | liveness check |
| `GET /api/v1/home`, `/catalog`, `/categories/{slug}` | page collections |
| `GET /api/v1/promo` | the sale and discount tiers |
| `GET /api/v1/categories` | topics |
| `GET /api/v1/courses?category=&status=&q=&limit=&offset=` | catalog, `status`: `upcoming`, `running`, `recorded` |
| `GET /api/v1/courses/{slug}` | course page |
| `POST /api/v1/subscriptions` `{"email": "..."}` | 201 new, 200 already exists, 422 bad address |
| `POST /api/v1/auth/register`, `/login`, `/logout` | sign-in; the response contains `token` |
| `GET /api/v1/me`, `/me/orders`, `/me/courses`, `/me/courses/{slug}` | personal account |
| `PUT /api/v1/me/courses/{slug}/lessons/{n}` | position and watched mark |
| `POST /api/v1/carts`, `GET /carts/{id}` | cart (available to a guest) |
| `POST /carts/{id}/items`, `DELETE /carts/{id}/items/{slug}` | cart contents |
| `PUT`, `DELETE /carts/{id}/promocode` | promo code |
| `POST /api/v1/orders`, `GET /orders/{id}` | order |
| `POST /api/v1/orders/{id}/stub-payment` | payment stub |
| `GET`, `PUT /api/v1/admin/courses/{slug}` | product for editing: prices without discount, in kopecks |
| `PUT /api/v1/admin/promo` | the sale; empty `tiers` turn it off |
| `POST /api/v1/auth/password/forgot`, `/reset` | password reset |
| `PUT /api/v1/carts/{id}/friend` | code from a friend's personal link |
| `GET /api/v1/me/rewards`, `/recommendations`, `/favorites`, `/reviews` | personal account |
| `PUT`, `DELETE /api/v1/me/favorites/{slug}`; `PUT /api/v1/me/reviews` | favorites and reviews |
| `GET`, `POST /api/v1/me/courses/{slug}/upgrades` | plan upgrade |
| `GET /api/v1/reviews?subject=` | verified reviews |
| `POST /api/v1/payments/webhook` | payment or refund notification, signed with `X-Signature` |
| `GET /api/v1/admin/orders`, `/promocodes`, `/reviews`, `/mails` | admin: orders, codes, review moderation, emails |
| `GET /api/v1/articles/{series}/{part}` | a lesson and the author card |
| `GET`, `POST /api/v1/admin/articles` | list (`?q=&page=`) and a new draft |
| `GET`, `PUT /api/v1/admin/articles/{series}/{part}` | the whole lesson |
| `GET /api/v1/admin/article-authors` | lesson authors |
| `GET`, `PUT /api/v1/admin/belts/{page}` | page collections: `home`, `catalog`, `recordings`, `category:<topic>`; saved whole |

Cart and order paths also start with `/api/v1`. Where sign-in is needed, send
`Authorization: Bearer <token>`. The browser does not talk to the API directly: the token
lives in an httpOnly cookie and the Next server makes the requests.

## Payment stub

`stub-payment` plays the part of a payment service: the caller picks the outcome, and on
success the API receives the same signed notification a real one would send. It is on only
when the API listens on a local address. To force it: `PAYMENT_STUB=on` or `off`. A real
service needs `POST /api/v1/payments/webhook`; turn the simulation off then.

Errors: `{"error": {"code": "...", "message": "..."}}`. Money is in kopecks.

## Turning the mock into a real back end

- `api/internal/catalog`, `account`, `shop`, `article`: rules, and a `Repository` interface
  in each.
- `api/internal/pgstore`: those interfaces on top of Postgres.
- `api/internal/memstore`: the same in memory, for tests and running without a database.
- `api/internal/seed`: the demo catalog and the carried-over lessons.
- `api/internal/valid`: shared input checks.
- `api/internal/httpapi`: HTTP.

Before real load you need to:

- move catalog filters and pagination into SQL: it is now read whole, and the cart and
  account read it once per course;
- connect real payment and mail services, and fiscal receipts (Russian 54-FZ);
- in the admin: a change log and protection against simultaneous edits (the last save wins
  now);
- add email and subscription confirmation;
- rate-limit requests by IP and move the password-guess counter out of process memory;
- clean up abandoned carts and expired sessions;
- set the database password and TLS through the environment (the repository has only the
  local one).

## Folders

- `web/`, `api/`: the project
- `compose.yaml`, `Makefile`: the local database and commands
- `docs/use-cases.md`: the original's scenarios and stages (in Russian)
- `tools/import/`: carrying the catalog over from the live site
- `reference/`: a snapshot of the live site for comparison; not in git because of its size
