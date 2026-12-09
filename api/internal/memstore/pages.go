package memstore

import (
	"context"

	"levelvan/api/internal/page"
)

func (s *Store) AddPublication(_ context.Context, p page.Publication) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.pages == nil {
		s.pages = map[string]page.Publication{}
	}
	s.pages[p.Slug] = p
	return nil
}

func (s *Store) LastPublication(_ context.Context, slug string) (page.Publication, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.pages[slug]
	if !ok {
		return page.Publication{}, page.ErrNotFound
	}
	return p, nil
}
