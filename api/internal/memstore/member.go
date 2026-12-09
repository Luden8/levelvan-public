package memstore

import (
	"cmp"
	"context"
	"maps"
	"slices"
	"time"

	"levelvan/api/internal/account"
	"levelvan/api/internal/mailer"
	"levelvan/api/internal/member"
)

var (
	_ member.Repository = (*Store)(nil)
	_ mailer.Repository = (*Store)(nil)
)

type passwordReset struct {
	userID  string
	expires time.Time
}

func (s *Store) Favorites(_ context.Context, userID string) ([]string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.favorites[userID]), nil
}

func (s *Store) SetFavorite(_ context.Context, userID, slug string, on bool, _ time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	list := slices.Clone(s.favorites[userID])
	has := slices.Contains(list, slug)
	switch {
	case on && !has:
		list = append([]string{slug}, list...)
	case !on && has:
		list = slices.DeleteFunc(list, func(x string) bool { return x == slug })
	}
	s.favorites[userID] = list
	return nil
}

func (s *Store) SaveReview(_ context.Context, r member.Review) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, old := range s.reviews {
		if old.UserID == r.UserID && old.Subject == r.Subject && old.Lecture == r.Lecture {
			r.ID = id
		}
	}
	s.reviews[r.ID] = r
	return nil
}

// named подставляет автора; вызывать под мьютексом.
func (s *Store) named(r member.Review) member.Review {
	u := s.users[r.UserID]
	r.Author, r.Email = u.Name, u.Email
	return r
}

func (s *Store) filtered(keep func(member.Review) bool) []member.Review {
	var out []member.Review
	for r := range maps.Values(s.reviews) {
		if keep(r) {
			out = append(out, s.named(r))
		}
	}
	slices.SortFunc(out, func(a, b member.Review) int {
		return cmp.Or(b.CreatedAt.Compare(a.CreatedAt), cmp.Compare(a.Lecture, b.Lecture), cmp.Compare(a.ID, b.ID))
	})
	return out
}

func (s *Store) UserReviews(_ context.Context, userID, subject string) ([]member.Review, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.filtered(func(r member.Review) bool { return r.UserID == userID && r.Subject == subject })
	slices.SortFunc(out, func(a, b member.Review) int { return a.Lecture - b.Lecture })
	return out, nil
}

func (s *Store) Reviews(_ context.Context, subject, status string, limit int) ([]member.Review, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.filtered(func(r member.Review) bool {
		return (subject == "" || r.Subject == subject) && (status == "" || r.Status == status)
	})
	return out[:min(len(out), limit)], nil
}

func (s *Store) Review(_ context.Context, id string) (member.Review, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.reviews[id]
	if !ok {
		return member.Review{}, member.ErrNotFound
	}
	return s.named(r), nil
}

func (s *Store) SetReviewStatus(_ context.Context, id, status string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.reviews[id]
	if !ok {
		return member.ErrNotFound
	}
	r.Status = status
	s.reviews[id] = r
	return nil
}

func (s *Store) AddMail(_ context.Context, m mailer.Mail) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	m.ID = int64(len(s.mails) + 1)
	s.mails = append(s.mails, m)
	return nil
}

func (s *Store) Mails(_ context.Context, limit int) ([]mailer.Mail, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []mailer.Mail
	for _, m := range slices.Backward(s.mails) {
		if len(out) < limit {
			out = append(out, m)
		}
	}
	return out, nil
}

func (s *Store) UnsentMails(_ context.Context, maxAttempts, limit int) ([]mailer.Mail, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []mailer.Mail
	for _, m := range s.mails {
		if m.SentAt == nil && m.Attempts < maxAttempts && len(out) < limit {
			out = append(out, m)
		}
	}
	return out, nil
}

func (s *Store) MarkMail(_ context.Context, id int64, sentAt *time.Time, failure string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id > 0 && int(id) <= len(s.mails) {
		m := &s.mails[id-1]
		m.SentAt, m.Error, m.Attempts = sentAt, failure, m.Attempts+1
	}
	return nil
}

func (s *Store) SaveReset(_ context.Context, tokenHash, userID string, expires time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	maps.DeleteFunc(s.resets, func(_ string, r passwordReset) bool { return r.userID == userID })
	s.resets[tokenHash] = passwordReset{userID, expires}
	return nil
}

func (s *Store) ResetPassword(_ context.Context, tokenHash string, now time.Time, hash, salt []byte) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.resets[tokenHash]
	if !ok || !now.Before(r.expires) {
		return account.ErrNotFound
	}
	delete(s.resets, tokenHash)
	u := s.users[r.userID]
	u.PasswordHash, u.PasswordSalt = hash, salt
	s.users[r.userID] = u
	maps.DeleteFunc(s.sessions, func(_ string, session account.Session) bool { return session.UserID == r.userID })
	return nil
}
