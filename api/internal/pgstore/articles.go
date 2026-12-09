package pgstore

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"levelvan/api/internal/article"
)

var _ article.Repository = (*Store)(nil)

func category(a article.Article) string {
	if len(a.Crumbs) == 0 {
		return ""
	}
	return strings.Join(a.Crumbs, " · ")
}

func (s *Store) Article(ctx context.Context, path string) (article.Article, error) {
	var a article.Article
	err := s.pool.QueryRow(ctx, `SELECT doc FROM articles WHERE path = $1`, path).Scan(&a)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, article.ErrNotFound
	}
	return a, err
}

func (s *Store) Articles(ctx context.Context, query string, offset, limit int) ([]article.Summary, int, error) {
	// strpos, а не LIKE: знаки % и _ в запросе остаются обычными символами.
	const match = `($1 = '' OR strpos(lower(title), lower($1)) > 0 OR strpos(lower(path), lower($1)) > 0 OR strpos(lower(category), lower($1)) > 0)`
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM articles WHERE `+match, query).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.pool.Query(ctx, `SELECT path, title, category, published FROM articles WHERE `+match+`
		ORDER BY position, path OFFSET $2 LIMIT $3`, query, offset, limit)
	if err != nil {
		return nil, 0, err
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[article.Summary])
	return items, total, err
}

// Новый урок встаёт в начало списка: так его проще найти.
func (s *Store) CreateArticle(ctx context.Context, a article.Article) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO articles (path, title, category, published, edited, position, doc)
		VALUES ($1, $2, $3, $4, true, (SELECT coalesce(min(position), 0) - 1 FROM articles), $5)`,
		a.Path, a.Title, category(a), a.Published, a)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return article.ErrExists
	}
	return err
}

func (s *Store) SaveArticle(ctx context.Context, a article.Article) error {
	tag, err := s.pool.Exec(ctx, `UPDATE articles SET title = $2, category = $3, published = $4, edited = true, doc = $5 WHERE path = $1`,
		a.Path, a.Title, category(a), a.Published, a)
	if err == nil && tag.RowsAffected() == 0 {
		return article.ErrNotFound
	}
	return err
}

func (s *Store) ArticleAuthor(ctx context.Context, id string) (article.Author, error) {
	var a article.Author
	err := s.pool.QueryRow(ctx, `SELECT doc FROM article_authors WHERE id = $1`, id).Scan(&a)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, article.ErrNotFound
	}
	return a, err
}

func (s *Store) ArticleAuthors(ctx context.Context) ([]article.Author, error) {
	rows, err := s.pool.Query(ctx, `SELECT doc FROM article_authors ORDER BY name, id`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[article.Author])
}

func (s *Store) ImportArticles(ctx context.Context, authors []article.Author, articles []article.Article) (int, error) {
	written := 0
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, migrationLock); err != nil {
			return err
		}
		b := &pgx.Batch{}
		for _, a := range authors {
			b.Queue(`INSERT INTO article_authors (id, name, doc) VALUES ($1, $2, $3)
				ON CONFLICT (id) DO UPDATE SET name = excluded.name, doc = excluded.doc`, a.ID, a.Name, a)
		}
		for i, a := range articles {
			b.Queue(`INSERT INTO articles (path, title, category, published, position, doc) VALUES ($1, $2, $3, $4, $5, $6)
				ON CONFLICT (path) DO UPDATE SET title = excluded.title, category = excluded.category,
					published = excluded.published, position = excluded.position, doc = excluded.doc
				WHERE NOT articles.edited`, a.Path, a.Title, category(a), a.Published, i, a).
				Exec(func(tag pgconn.CommandTag) error {
					written += int(tag.RowsAffected())
					return nil
				})
		}
		return tx.SendBatch(ctx, b).Close()
	})
	return written, err
}
