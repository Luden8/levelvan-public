package pgstore

import (
	"context"

	"levelvan/api/internal/account"
)

func (s *Store) CreateUser(ctx context.Context, u account.User) error {
	_, err := s.pool.Exec(ctx,
		`INSERT INTO users (id, name, email, phone, password_hash, password_salt, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		u.ID, u.Name, u.Email, u.Phone, u.PasswordHash, u.PasswordSalt, u.CreatedAt)
	if isUniqueViolation(err) {
		return account.ErrEmailTaken
	}
	return err
}

const userColumns = `SELECT id, name, email, phone, password_hash, password_salt, created_at, is_admin FROM users`

func (s *Store) user(ctx context.Context, where string, arg string) (u account.User, err error) {
	err = s.pool.QueryRow(ctx, userColumns+where, arg).
		Scan(&u.ID, &u.Name, &u.Email, &u.Phone, &u.PasswordHash, &u.PasswordSalt, &u.CreatedAt, &u.Admin)
	return u, notFound(err, account.ErrNotFound)
}

func (s *Store) UserByEmail(ctx context.Context, email string) (account.User, error) {
	return s.user(ctx, ` WHERE email = $1`, email)
}

func (s *Store) UserByID(ctx context.Context, id string) (account.User, error) {
	return s.user(ctx, ` WHERE id = $1`, id)
}

// SaveSession заодно убирает протухшие сессии этого пользователя.
func (s *Store) SaveSession(ctx context.Context, session account.Session) error {
	_, err := s.pool.Exec(ctx, `
		WITH expired AS (DELETE FROM sessions WHERE user_id = $2 AND expires_at < now())
		INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
		session.TokenHash, session.UserID, session.ExpiresAt)
	return err
}

func (s *Store) SessionByHash(ctx context.Context, hash string) (session account.Session, err error) {
	err = s.pool.QueryRow(ctx, `SELECT token_hash, user_id, expires_at FROM sessions WHERE token_hash = $1`, hash).
		Scan(&session.TokenHash, &session.UserID, &session.ExpiresAt)
	return session, notFound(err, account.ErrNotFound)
}

func (s *Store) DeleteSession(ctx context.Context, hash string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE token_hash = $1`, hash)
	return err
}

func (s *Store) SetAdmin(ctx context.Context, email string, admin bool) error {
	tag, err := s.pool.Exec(ctx, `UPDATE users SET is_admin = $2 WHERE email = $1`, email, admin)
	if err == nil && tag.RowsAffected() == 0 {
		return account.ErrNotFound
	}
	return err
}
