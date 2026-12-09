package account

import (
	"context"
	"crypto/rand"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"levelvan/api/internal/valid"
)

const resetTTL = time.Hour

var ErrBadToken = errors.New("link is invalid or expired")

// Notifier получает события, о которых пишут письма.
type Notifier interface {
	Welcome(ctx context.Context, u User)
	PasswordReset(ctx context.Context, u User, token string)
}

func validPassword(password string) bool {
	return utf8.RuneCountInString(password) >= 8 && len(password) <= 128
}

// ForgotPassword отвечает одинаково для знакомого и незнакомого адреса, чтобы по
// нему нельзя было узнать, кто зарегистрирован.
func (s *Service) ForgotPassword(ctx context.Context, email string) error {
	email = strings.ToLower(strings.TrimSpace(email))
	if len(email) > 254 || !s.allowAttempt("reset:"+email) {
		return nil
	}
	user, err := s.repo.UserByEmail(ctx, email)
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	token := NewID() + NewID()
	if err := s.repo.SaveReset(ctx, tokenHash(token), user.ID, s.now().Add(resetTTL)); err != nil {
		return err
	}
	if s.Notify != nil {
		s.Notify.PasswordReset(ctx, user, token)
	}
	return nil
}

// ResetPassword меняет пароль по ссылке из письма и выходит со всех устройств.
func (s *Service) ResetPassword(ctx context.Context, token, password string) error {
	if !validPassword(password) {
		return valid.FieldError{Field: "password"}
	}
	salt := make([]byte, 16)
	rand.Read(salt)
	hash, err := s.hash(password, salt)
	if err != nil {
		return err
	}
	err = s.repo.ResetPassword(ctx, tokenHash(token), s.now(), hash, salt)
	if errors.Is(err, ErrNotFound) {
		return ErrBadToken
	}
	return err
}
