package pgstore

import (
	"context"

	"github.com/jackc/pgx/v5"

	"levelvan/api/internal/catalog"
)

func collect[T any](ctx context.Context, s *Store, scan func(pgx.CollectableRow) (T, error), sql string, args ...any) ([]T, error) {
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scan)
}

func (s *Store) Categories(ctx context.Context) ([]catalog.Category, error) {
	return collect(ctx, s, func(row pgx.CollectableRow) (c catalog.Category, err error) {
		err = row.Scan(&c.Slug, &c.Name, &c.Color, &c.Hidden)
		return c, err
	}, `SELECT slug, name, color, hidden FROM categories ORDER BY position`)
}

const lecturerFields = `id, name, title, bio, rating, reviews_count, lectures_count, photo, color, likes, video, listed`

const lecturerColumns = `SELECT ` + lecturerFields + ` FROM lecturers`

func lecturerTargets(l *catalog.Lecturer) []any {
	return []any{&l.ID, &l.Name, &l.Title, &l.Bio, &l.Rating, &l.ReviewsCount, &l.LecturesCount, &l.Photo, &l.Color, &l.Likes, &l.Video, &l.Listed}
}

func scanLecturer(row pgx.CollectableRow) (l catalog.Lecturer, err error) {
	err = row.Scan(lecturerTargets(&l)...)
	return l, err
}

func (s *Store) Lecturer(ctx context.Context, id string) (catalog.Lecturer, error) {
	rows, err := s.pool.Query(ctx, lecturerColumns+` WHERE id = $1`, id)
	if err != nil {
		return catalog.Lecturer{}, err
	}
	l, err := pgx.CollectExactlyOneRow(rows, scanLecturer)
	return l, notFound(err, catalog.ErrNotFound)
}

// Курс читается одним запросом вместе с лекциями и тарифами. Отзывы нужны только
// на его странице: в списках из сотен товаров их не тянут.
func courseQuery(reviews string) string {
	return `
SELECT c.slug, c.title, c.subtitle, c.category_slug, coalesce(c.lecturer_id, ''), c.description,
       c.kind, c.image, c.title_color, c.base_kopecks, c.duration_min, c.bundle,
       c.cover_palette, c.cover_motif, c.starts_at, c.rating, c.ratings_count, c.blocks,
       coalesce((SELECT jsonb_agg(jsonb_build_object('title', l.title, 'summary', l.summary, 'durationMin', l.duration_min) ORDER BY l.number)
                 FROM lessons l WHERE l.course_slug = c.slug), '[]'),
       coalesce((SELECT jsonb_agg(jsonb_build_object('Code', t.code, 'Name', t.name, 'Features', t.features, 'BaseKopecks', t.base_kopecks,
                                                     'Popular', t.popular, 'Period', t.period) ORDER BY t.position)
                 FROM tariffs t WHERE t.course_slug = c.slug), '[]'),
       ` + reviews + `
FROM courses c`
}

const (
	noReviews  = `'[]'::jsonb`
	allReviews = `coalesce((SELECT jsonb_agg(jsonb_build_object('author', r.author, 'date', r.created_at, 'stars', r.stars, 'text', r.body,
                                                             'lecture', r.lecture, 'featured', r.featured) ORDER BY r.id)
                 FROM reviews r WHERE r.course_slug = c.slug), '[]')`
)

func scanCourse(row pgx.CollectableRow) (c catalog.Course, err error) {
	err = row.Scan(&c.Slug, &c.Title, &c.Subtitle, &c.CategorySlug, &c.LecturerID, &c.Description,
		&c.Kind, &c.Image, &c.TitleColor, &c.BaseKopecks, &c.DurationMin, &c.Bundle,
		&c.Cover.Palette, &c.Cover.Motif, &c.StartsAt, &c.Rating, &c.RatingsCount, &c.Blocks,
		&c.Lessons, &c.Tariffs, &c.Reviews)
	return c, err
}

func (s *Store) Courses(ctx context.Context) ([]catalog.Course, error) {
	return collect(ctx, s, scanCourse, courseQuery(noReviews)+` ORDER BY c.position`)
}

func (s *Store) Course(ctx context.Context, slug string) (catalog.Course, error) {
	rows, err := s.pool.Query(ctx, courseQuery(allReviews)+` WHERE c.slug = $1`, slug)
	if err != nil {
		return catalog.Course{}, err
	}
	c, err := pgx.CollectExactlyOneRow(rows, scanCourse)
	return c, notFound(err, catalog.ErrNotFound)
}

func (s *Store) Lecturers(ctx context.Context) ([]catalog.Lecturer, error) {
	return collect(ctx, s, scanLecturer, lecturerColumns+` ORDER BY position`)
}

func (s *Store) LecturerProfile(ctx context.Context, id string) (p catalog.LecturerProfile, err error) {
	err = s.pool.QueryRow(ctx, `SELECT `+lecturerFields+`, headline, summary, quote, about, reviews FROM lecturers WHERE id = $1`, id).
		Scan(append(lecturerTargets(&p.Lecturer), &p.Headline, &p.Summary, &p.Quote, &p.About, &p.Reviews)...)
	return p, notFound(err, catalog.ErrNotFound)
}

func (s *Store) Events(ctx context.Context) ([]catalog.Event, error) {
	return collect(ctx, s, func(row pgx.CollectableRow) (e catalog.Event, err error) {
		err = row.Scan(&e.ID, &e.StartsAt, &e.Type, &e.Title, &e.Category, &e.Group, &e.Lecturer, &e.Place, &e.Course, &e.InCourse, &e.Filled, &e.Rubles)
		return e, err
	}, `SELECT id, starts_at, type, title, category_slug, grp, lecturer, place, coalesce(course_slug, ''), in_course, filled, rubles
	    FROM events ORDER BY starts_at, id`)
}

func (s *Store) Belts(ctx context.Context, page string) ([]catalog.Belt, error) {
	return collect(ctx, s, func(row pgx.CollectableRow) (b catalog.Belt, err error) {
		err = row.Scan(&b.Page, &b.Title, &b.Category, &b.Group, &b.Slugs)
		return b, err
	}, `SELECT b.page, b.title, coalesce(b.category_slug, ''), b.grp,
	           array(SELECT i.course_slug FROM belt_items i WHERE i.belt = b.position ORDER BY i.position)
	    FROM belts b WHERE b.page = $1 ORDER BY b.position`, page)
}

// Promo: пустая таблица означает, что акции нет.
func (s *Store) Promo(ctx context.Context) (p catalog.Promo, err error) {
	err = s.pool.QueryRow(ctx, `SELECT title, subtitle, discount_percent, tiers FROM promo`).Scan(&p.Title, &p.Subtitle, &p.DiscountPercent, &p.Tiers)
	return p, notFound(err, nil)
}

func (s *Store) FAQ(ctx context.Context) ([]catalog.FAQ, error) {
	return collect(ctx, s, func(row pgx.CollectableRow) (f catalog.FAQ, err error) {
		err = row.Scan(&f.Question, &f.Answer)
		return f, err
	}, `SELECT question, answer FROM faq ORDER BY position`)
}

func (s *Store) AddSubscriber(ctx context.Context, email string) (bool, error) {
	tag, err := s.pool.Exec(ctx, `INSERT INTO subscribers (email) VALUES ($1) ON CONFLICT DO NOTHING`, email)
	return tag.RowsAffected() == 1, err
}
