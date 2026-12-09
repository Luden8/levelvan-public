// Package pgstore реализует хранилища поверх PostgreSQL.
package pgstore

import (
	"context"
	"embed"
	"errors"
	"fmt"
	"io/fs"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"levelvan/api/internal/account"
	"levelvan/api/internal/catalog"
	"levelvan/api/internal/seed"
	"levelvan/api/internal/shop"
)

//go:embed migrations/*.sql
var migrations embed.FS

// migrationLock не даёт двум экземплярам накатывать схему одновременно.
const migrationLock = 7_201_226

type Store struct{ pool *pgxpool.Pool }

var (
	_ catalog.Repository = (*Store)(nil)
	_ account.Repository = (*Store)(nil)
	_ shop.Repository    = (*Store)(nil)
)

// Open подключается к базе и доводит схему до последней версии.
func Open(ctx context.Context, url string) (*Store, error) {
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, fmt.Errorf("database config: %w", err)
	}
	s := &Store{pool}
	if err := s.migrate(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return s, nil
}

func (s *Store) Close() { s.pool.Close() }

func (s *Store) inTx(ctx context.Context, fn func(pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, s.pool, fn)
}

// migrate применяет новые файлы из migrations по порядку имён, всё одной транзакцией.
func (s *Store) migrate(ctx context.Context) error {
	files, err := fs.Glob(migrations, "migrations/*.sql")
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, migrationLock); err != nil {
			return fmt.Errorf("lock migrations: %w", err)
		}
		if _, err := tx.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`); err != nil {
			return err
		}
		for _, name := range files {
			tag, err := tx.Exec(ctx, `INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING`, name)
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 0 {
				continue
			}
			sql, err := migrations.ReadFile(name)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, string(sql)); err != nil {
				return fmt.Errorf("migration %s: %w", name, err)
			}
		}
		return nil
	})
}

// SeedIfEmpty загружает каталог в базу, где курсов ещё нет.
func (s *Store) SeedIfEmpty(ctx context.Context, data seed.Data) (bool, error) {
	seeded := false
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, migrationLock); err != nil {
			return err
		}
		var exists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM courses)`).Scan(&exists); err != nil || exists {
			return err
		}
		seeded = true
		return insertCatalog(ctx, tx, data)
	})
	return seeded && err == nil, err
}

func insertCatalog(ctx context.Context, tx pgx.Tx, data seed.Data) error {
	b := &pgx.Batch{}
	b.Queue(`INSERT INTO promo (title, subtitle, discount_percent, tiers) VALUES ($1, $2, $3, coalesce($4, '{}'::integer[]))`,
		data.Promo.Title, data.Promo.Subtitle, data.Promo.DiscountPercent, data.Promo.Tiers)
	for i, c := range data.Categories {
		queueCategory(b, c, i)
	}
	for i, l := range data.Lecturers {
		queueLecturer(b, l, i)
	}
	for i, f := range data.FAQ {
		b.Queue(`INSERT INTO faq VALUES ($1, $2, $3)`, i, f.Question, f.Answer)
	}
	for i, c := range data.Courses {
		queueCourse(b, c, i)
	}
	for _, e := range data.Events {
		b.Queue(`INSERT INTO events VALUES ($1, $2, $3, $4, $5, $6, $7, $8, nullif($9, ''), $10, $11, $12)`,
			e.ID, e.StartsAt, e.Type, e.Title, e.Category, e.Group, e.Lecturer, e.Place, e.Course, e.InCourse, e.Filled, e.Rubles)
	}
	for i, belt := range data.Belts {
		queueBelt(b, belt, i)
	}
	return tx.SendBatch(ctx, b).Close()
}

func queueCategory(b *pgx.Batch, c catalog.Category, position int) {
	b.Queue(`INSERT INTO categories (slug, name, position, color, hidden) VALUES ($1, $2, $3, $4, $5)`,
		c.Slug, c.Name, position, c.Color, c.Hidden)
}

func queueLecturer(b *pgx.Batch, l catalog.LecturerProfile, position int) {
	reviews := l.Reviews
	if reviews == nil {
		reviews = []catalog.Review{}
	}
	b.Queue(`INSERT INTO lecturers (id, name, title, bio, rating, reviews_count, position, lectures_count, photo,
		color, likes, video, listed, headline, summary, quote, about, reviews)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
		l.ID, l.Name, l.Title, l.Bio, l.Rating, l.ReviewsCount, position, l.LecturesCount, l.Photo,
		l.Color, l.Likes, l.Video, l.Listed, l.Headline, l.Summary, l.Quote, l.About, reviews)
}

func queueCourse(b *pgx.Batch, c catalog.Course, position int) {
	blocks := c.Blocks
	if blocks == nil {
		blocks = []catalog.TextBlock{}
	}
	b.Queue(`INSERT INTO courses (slug, title, subtitle, category_slug, lecturer_id, description, cover_palette, cover_motif,
		starts_at, rating, ratings_count, blocks, position, kind, image, title_color, base_kopecks, duration_min, bundle)
		VALUES ($1, $2, $3, $4, nullif($5, ''), $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, coalesce($19, '{}'::text[]))`,
		c.Slug, c.Title, c.Subtitle, c.CategorySlug, c.LecturerID, c.Description,
		c.Cover.Palette, c.Cover.Motif, c.StartsAt, c.Rating, c.RatingsCount, blocks, position,
		c.Kind, c.Image, c.TitleColor, c.BaseKopecks, c.DurationMin, c.Bundle)
	for n, l := range c.Lessons {
		b.Queue(`INSERT INTO lessons VALUES ($1, $2, $3, $4, $5)`, c.Slug, n+1, l.Title, l.Summary, l.DurationMin)
	}
	for n, t := range c.Tariffs {
		b.Queue(`INSERT INTO tariffs (course_slug, code, name, features, base_kopecks, popular, position, period) VALUES ($1, $2, $3, coalesce($4, '{}'::text[]), $5, $6, $7, $8)`,
			c.Slug, t.Code, t.Name, t.Features, t.BaseKopecks, t.Popular, n, t.Period)
	}
	for _, r := range c.Reviews {
		b.Queue(`INSERT INTO reviews (course_slug, author, created_at, stars, body, lecture, featured) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
			c.Slug, r.Author, r.Date, r.Stars, r.Text, r.Lecture, r.Featured)
	}
}

func queueBelt(b *pgx.Batch, belt catalog.Belt, position int) {
	b.Queue(`INSERT INTO belts (position, page, title, category_slug, grp) VALUES ($1, $2, $3, nullif($4, ''), $5)`,
		position, belt.Page, belt.Title, belt.Category, belt.Group)
	for n, slug := range belt.Slugs {
		b.Queue(`INSERT INTO belt_items VALUES ($1, $2, $3)`, position, n, slug)
	}
}

// Added — что догружено в уже наполненный каталог.
type Added struct{ Categories, Lecturers, Courses, Belts int }

// AddMissing добавляет из data то, чего в базе нет: темы, лекторов, товары и подборки
// страниц, где подборок ещё нет. Имеющееся не трогает, правки из админки целы.
func (s *Store) AddMissing(ctx context.Context, data seed.Data) (Added, error) {
	var added Added
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, migrationLock); err != nil {
			return err
		}
		have := map[string]bool{}
		rows, err := tx.Query(ctx, `SELECT 'category:' || slug FROM categories UNION ALL SELECT 'lecturer:' || id FROM lecturers
			UNION ALL SELECT 'course:' || slug FROM courses UNION ALL SELECT DISTINCT 'page:' || page FROM belts`)
		if err != nil {
			return err
		}
		var key string
		if _, err := pgx.ForEachRow(rows, []any{&key}, func() error { have[key] = true; return nil }); err != nil {
			return err
		}
		var category, lecturer, course, belt int
		if err := tx.QueryRow(ctx, `SELECT
			(SELECT coalesce(max(position), -1) FROM categories), (SELECT coalesce(max(position), -1) FROM lecturers),
			(SELECT coalesce(max(position), -1) FROM courses), (SELECT coalesce(max(position), -1) FROM belts)`).
			Scan(&category, &lecturer, &course, &belt); err != nil {
			return err
		}
		b := &pgx.Batch{}
		for _, c := range data.Categories {
			if !have["category:"+c.Slug] {
				added.Categories++
				queueCategory(b, c, category+added.Categories)
			}
		}
		for _, l := range data.Lecturers {
			if !have["lecturer:"+l.ID] {
				added.Lecturers++
				queueLecturer(b, l, lecturer+added.Lecturers)
			}
		}
		for _, c := range data.Courses {
			if !have["course:"+c.Slug] {
				added.Courses++
				queueCourse(b, c, course+added.Courses)
			}
		}
		for _, x := range data.Belts {
			if !have["page:"+x.Page] {
				added.Belts++
				queueBelt(b, x, belt+added.Belts)
			}
		}
		return tx.SendBatch(ctx, b).Close()
	})
	return added, err
}

// notFound заменяет «нет строк» на ошибку предметной области.
func notFound(err, domain error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return domain
	}
	return err
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
