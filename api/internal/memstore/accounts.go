package memstore

import (
	"context"

	"levelvan/api/internal/account"
)

var _ account.Repository = (*Store)(nil)

func (s *Store) CreateUser(_ context.Context, u account.User) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.userByEmail[u.Email]; ok {
		return account.ErrEmailTaken
	}
	s.users[u.ID] = u
	s.userByEmail[u.Email] = u.ID
	return nil
}

func (s *Store) UserByEmail(_ context.Context, email string) (account.User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id, ok := s.userByEmail[email]; ok {
		return s.users[id], nil
	}
	return account.User{}, account.ErrNotFound
}

func (s *Store) UserByID(_ context.Context, id string) (account.User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if u, ok := s.users[id]; ok {
		return u, nil
	}
	return account.User{}, account.ErrNotFound
}

func (s *Store) SaveSession(_ context.Context, session account.Session) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sessions[session.TokenHash] = session
	return nil
}

func (s *Store) SessionByHash(_ context.Context, hash string) (account.Session, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if session, ok := s.sessions[hash]; ok {
		return session, nil
	}
	return account.Session{}, account.ErrNotFound
}

func (s *Store) DeleteSession(_ context.Context, hash string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.sessions, hash)
	return nil
}
