package pgstore

import (
	"context"

	"github.com/jackc/pgx/v5"

	"levelvan/api/internal/catalog"
)

func (s *Store) SaveCourse(ctx context.Context, c catalog.Course) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE courses SET title = $2, subtitle = $3, starts_at = $4, base_kopecks = $5 WHERE slug = $1`,
			c.Slug, c.Title, c.Subtitle, c.StartsAt, c.BaseKopecks)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return catalog.ErrNotFound
		}
		for _, t := range c.Tariffs {
			if _, err := tx.Exec(ctx, `UPDATE tariffs SET name = $3, features = coalesce($4, '{}'::text[]), base_kopecks = $5, popular = $6
				WHERE course_slug = $1 AND code = $2`, c.Slug, t.Code, t.Name, t.Features, t.BaseKopecks, t.Popular); err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *Store) SavePromo(ctx context.Context, p catalog.Promo) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO promo (title, subtitle, discount_percent, tiers) VALUES ($1, $2, $3, coalesce($4, '{}'::integer[]))
		ON CONFLICT (singleton) DO UPDATE SET title = excluded.title, subtitle = excluded.subtitle,
			discount_percent = excluded.discount_percent, tiers = excluded.tiers`,
		p.Title, p.Subtitle, p.DiscountPercent, p.Tiers)
	return err
}

// SaveBelts ставит новые подборки в конец общей нумерации: порядок важен только внутри страницы.
func (s *Store) SaveBelts(ctx context.Context, page string, belts []catalog.Belt) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		// Два сохранения сразу не должны получить одни и те же номера.
		if _, err := tx.Exec(ctx, `LOCK TABLE belts IN SHARE ROW EXCLUSIVE MODE`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM belts WHERE page = $1`, page); err != nil {
			return err
		}
		var next int
		if err := tx.QueryRow(ctx, `SELECT coalesce(max(position), -1) + 1 FROM belts`).Scan(&next); err != nil {
			return err
		}
		b := &pgx.Batch{}
		for i, belt := range belts {
			b.Queue(`INSERT INTO belts (position, page, title, category_slug, grp) VALUES ($1, $2, $3, nullif($4, ''), $5)`,
				next+i, page, belt.Title, belt.Category, belt.Group)
			for n, slug := range belt.Slugs {
				b.Queue(`INSERT INTO belt_items VALUES ($1, $2, $3)`, next+i, n, slug)
			}
		}
		return tx.SendBatch(ctx, b).Close()
	})
}
