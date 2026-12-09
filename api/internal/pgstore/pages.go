package pgstore

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"levelvan/api/internal/page"
)

func (s *Store) AddPublication(ctx context.Context, p page.Publication) error {
	// пустой документ должен стать NULL, а не пустой строкой
	var doc any
	if p.Doc != nil {
		doc = p.Doc
	}
	_, err := s.pool.Exec(ctx, `INSERT INTO course_pages (course_slug, doc, author_id, created_at) VALUES ($1, $2, $3, $4)`,
		p.Slug, doc, p.Author, p.CreatedAt)
	return err
}

func (s *Store) LastPublication(ctx context.Context, slug string) (page.Publication, error) {
	p := page.Publication{Slug: slug}
	var doc []byte
	err := s.pool.QueryRow(ctx, `SELECT doc, author_id, created_at FROM course_pages WHERE course_slug = $1 ORDER BY id DESC LIMIT 1`, slug).
		Scan(&doc, &p.Author, &p.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return page.Publication{}, page.ErrNotFound
	}
	p.Doc, p.CreatedAt = doc, p.CreatedAt.UTC()
	return p, err
}
