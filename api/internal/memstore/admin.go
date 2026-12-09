package memstore

import (
	"context"
	"slices"

	"levelvan/api/internal/account"
	"levelvan/api/internal/catalog"
)

// Правки каталога заменяют срезы целиком: уже отданные читателям не меняются.

func (s *Store) SaveCourse(_ context.Context, c catalog.Course) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	i := slices.IndexFunc(s.courses, func(x catalog.Course) bool { return x.Slug == c.Slug })
	if i < 0 {
		return catalog.ErrNotFound
	}
	courses := slices.Clone(s.courses)
	courses[i] = c
	s.courses = courses
	return nil
}

func (s *Store) SavePromo(_ context.Context, p catalog.Promo) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.promo = p
	return nil
}

func (s *Store) SaveBelts(_ context.Context, page string, belts []catalog.Belt) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	rest := slices.DeleteFunc(slices.Clone(s.belts), func(b catalog.Belt) bool { return b.Page == page })
	s.belts = append(rest, belts...)
	return nil
}

func (s *Store) SetAdmin(_ context.Context, email string, admin bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	id, ok := s.userByEmail[email]
	if !ok {
		return account.ErrNotFound
	}
	u := s.users[id]
	u.Admin = admin
	s.users[id] = u
	return nil
}
