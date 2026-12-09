package memstore

import (
	"cmp"
	"context"
	"slices"
	"strings"

	"levelvan/api/internal/article"
)

var _ article.Repository = (*Store)(nil)

type storedArticle struct {
	article  article.Article
	position int
	edited   bool
}

func (s *Store) Article(_ context.Context, path string) (article.Article, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	a, ok := s.articles[path]
	if !ok {
		return article.Article{}, article.ErrNotFound
	}
	return a.article, nil
}

func (s *Store) Articles(_ context.Context, query string, offset, limit int) ([]article.Summary, int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	query = strings.ToLower(query)
	var found []storedArticle
	for _, a := range s.articles {
		haystack := strings.ToLower(a.article.Title + "\n" + a.article.Path + "\n" + strings.Join(a.article.Crumbs, " · "))
		if strings.Contains(haystack, query) {
			found = append(found, a)
		}
	}
	slices.SortFunc(found, func(a, b storedArticle) int {
		return cmp.Or(cmp.Compare(a.position, b.position), cmp.Compare(a.article.Path, b.article.Path))
	})
	var out []article.Summary
	for _, a := range found[min(offset, len(found)):min(offset+limit, len(found))] {
		out = append(out, article.Summary{Path: a.article.Path, Title: a.article.Title, Category: strings.Join(a.article.Crumbs, " · "), Published: a.article.Published})
	}
	return out, len(found), nil
}

func (s *Store) CreateArticle(_ context.Context, a article.Article) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.articles[a.Path]; ok {
		return article.ErrExists
	}
	first := 0
	for _, other := range s.articles {
		first = min(first, other.position)
	}
	s.articles[a.Path] = storedArticle{article: a, position: first - 1, edited: true}
	return nil
}

func (s *Store) SaveArticle(_ context.Context, a article.Article) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	old, ok := s.articles[a.Path]
	if !ok {
		return article.ErrNotFound
	}
	s.articles[a.Path] = storedArticle{article: a, position: old.position, edited: true}
	return nil
}

func (s *Store) ArticleAuthor(_ context.Context, id string) (article.Author, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	a, ok := s.authors[id]
	if !ok {
		return article.Author{}, article.ErrNotFound
	}
	return a, nil
}

func (s *Store) ArticleAuthors(context.Context) ([]article.Author, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []article.Author
	for _, a := range s.authors {
		out = append(out, a)
	}
	slices.SortFunc(out, func(a, b article.Author) int { return cmp.Or(cmp.Compare(a.Name, b.Name), cmp.Compare(a.ID, b.ID)) })
	return out, nil
}

func (s *Store) ImportArticles(_ context.Context, authors []article.Author, articles []article.Article) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, a := range authors {
		s.authors[a.ID] = a
	}
	written := 0
	for i, a := range articles {
		if s.articles[a.Path].edited {
			continue
		}
		s.articles[a.Path] = storedArticle{article: a, position: i}
		written++
	}
	return written, nil
}
