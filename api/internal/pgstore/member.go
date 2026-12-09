package pgstore

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"levelvan/api/internal/account"
	"levelvan/api/internal/mailer"
	"levelvan/api/internal/member"
)

var (
	_ member.Repository = (*Store)(nil)
	_ mailer.Repository = (*Store)(nil)
)

func (s *Store) Favorites(ctx context.Context, userID string) ([]string, error) {
	return collect(ctx, s, pgx.RowTo[string], `SELECT course_slug FROM favorites WHERE user_id = $1 ORDER BY created_at DESC, course_slug`, userID)
}

func (s *Store) SetFavorite(ctx context.Context, userID, slug string, on bool, at time.Time) error {
	if !on {
		_, err := s.pool.Exec(ctx, `DELETE FROM favorites WHERE user_id = $1 AND course_slug = $2`, userID, slug)
		return err
	}
	_, err := s.pool.Exec(ctx, `INSERT INTO favorites VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, userID, slug, at)
	return err
}

func (s *Store) SaveReview(ctx context.Context, r member.Review) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO user_reviews (id, user_id, subject, lecture, rating, body, private, status, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		ON CONFLICT (user_id, subject, lecture) DO UPDATE SET rating = excluded.rating, body = excluded.body,
			private = excluded.private, status = excluded.status, created_at = excluded.created_at`,
		r.ID, r.UserID, r.Subject, r.Lecture, r.Rating, r.Text, r.Private, r.Status, r.CreatedAt)
	return err
}

const reviewQuery = `SELECT r.id, r.user_id, r.subject, r.lecture, r.rating, r.body, r.private, r.status, r.created_at, u.name, u.email
	FROM user_reviews r JOIN users u ON u.id = r.user_id`

func scanReview(row pgx.CollectableRow) (r member.Review, err error) {
	err = row.Scan(&r.ID, &r.UserID, &r.Subject, &r.Lecture, &r.Rating, &r.Text, &r.Private, &r.Status, &r.CreatedAt, &r.Author, &r.Email)
	return r, err
}

func (s *Store) UserReviews(ctx context.Context, userID, subject string) ([]member.Review, error) {
	return collect(ctx, s, scanReview, reviewQuery+` WHERE r.user_id = $1 AND r.subject = $2 ORDER BY r.lecture`, userID, subject)
}

func (s *Store) Reviews(ctx context.Context, subject, status string, limit int) ([]member.Review, error) {
	return collect(ctx, s, scanReview, reviewQuery+` WHERE ($1 = '' OR r.subject = $1) AND ($2 = '' OR r.status = $2)
		ORDER BY r.created_at DESC, r.id LIMIT $3`, subject, status, limit)
}

func (s *Store) Review(ctx context.Context, id string) (member.Review, error) {
	rows, err := s.pool.Query(ctx, reviewQuery+` WHERE r.id = $1`, id)
	if err != nil {
		return member.Review{}, err
	}
	r, err := pgx.CollectExactlyOneRow(rows, scanReview)
	return r, notFound(err, member.ErrNotFound)
}

func (s *Store) SetReviewStatus(ctx context.Context, id, status string) error {
	tag, err := s.pool.Exec(ctx, `UPDATE user_reviews SET status = $2 WHERE id = $1`, id, status)
	if err == nil && tag.RowsAffected() == 0 {
		return member.ErrNotFound
	}
	return err
}

func (s *Store) AddMail(ctx context.Context, m mailer.Mail) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO mails (recipient, subject, body, created_at) VALUES ($1, $2, $3, $4)`,
		m.To, m.Subject, m.Body, m.CreatedAt)
	return err
}

const mailQuery = `SELECT id, recipient, subject, body, created_at, sent_at, attempts, error FROM mails`

func scanMail(row pgx.CollectableRow) (m mailer.Mail, err error) {
	err = row.Scan(&m.ID, &m.To, &m.Subject, &m.Body, &m.CreatedAt, &m.SentAt, &m.Attempts, &m.Error)
	return m, err
}

func (s *Store) Mails(ctx context.Context, limit int) ([]mailer.Mail, error) {
	return collect(ctx, s, scanMail, mailQuery+` ORDER BY id DESC LIMIT $1`, limit)
}

func (s *Store) UnsentMails(ctx context.Context, maxAttempts, limit int) ([]mailer.Mail, error) {
	return collect(ctx, s, scanMail, mailQuery+` WHERE sent_at IS NULL AND attempts < $1 ORDER BY id LIMIT $2`, maxAttempts, limit)
}

func (s *Store) MarkMail(ctx context.Context, id int64, sentAt *time.Time, failure string) error {
	_, err := s.pool.Exec(ctx, `UPDATE mails SET sent_at = $2, error = $3, attempts = attempts + 1 WHERE id = $1`, id, sentAt, failure)
	return err
}

func (s *Store) SaveReset(ctx context.Context, tokenHash, userID string, expires time.Time) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM password_resets WHERE user_id = $1`, userID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO password_resets VALUES ($1, $2, $3)`, tokenHash, userID, expires)
		return err
	})
}

func (s *Store) ResetPassword(ctx context.Context, tokenHash string, now time.Time, hash, salt []byte) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		var userID string
		err := tx.QueryRow(ctx, `DELETE FROM password_resets WHERE token_hash = $1 AND expires_at > $2 RETURNING user_id`,
			tokenHash, now).Scan(&userID)
		if err != nil {
			return notFound(err, account.ErrNotFound)
		}
		if _, err := tx.Exec(ctx, `UPDATE users SET password_hash = $2, password_salt = $3 WHERE id = $1`, userID, hash, salt); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `DELETE FROM sessions WHERE user_id = $1`, userID)
		return err
	})
}
