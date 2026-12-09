// Package page хранит страницы курсов из конструктора, опубликованные на сайте.
package page

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"levelvan/api/internal/catalog"
	"levelvan/api/internal/valid"
)

var ErrNotFound = errors.New("page is not published")

// MaxDoc — предел документа страницы: в нём бывают рисунки и живые вставки.
const MaxDoc = 900 << 10

type Publication struct {
	Slug string `json:"slug"`
	// Doc — документ конструктора как есть; пустой означает «снято с сайта».
	// Разбирает и проверяет его фронт: только он знает формат.
	Doc       json.RawMessage `json:"doc"`
	Author    string          `json:"-"`
	CreatedAt time.Time       `json:"publishedAt"`
}

// Repository только добавляет записи: прошлые публикации остаются историей.
type Repository interface {
	AddPublication(ctx context.Context, p Publication) error
	// LastPublication возвращает ErrNotFound, если страницу не публиковали.
	LastPublication(ctx context.Context, slug string) (Publication, error)
}

type Courses interface {
	Course(ctx context.Context, slug string) (catalog.Course, error)
}

type Service struct {
	repo    Repository
	courses Courses
	now     func() time.Time
}

func NewService(repo Repository, courses Courses, now func() time.Time) *Service {
	return &Service{repo, courses, now}
}

// Published — то, что сейчас видно на сайте.
func (s *Service) Published(ctx context.Context, slug string) (Publication, error) {
	p, err := s.repo.LastPublication(ctx, slug)
	if err == nil && p.Doc == nil {
		err = ErrNotFound
	}
	return p, err
}

func (s *Service) Publish(ctx context.Context, slug string, doc json.RawMessage, author string) (Publication, error) {
	var shape struct {
		Sections []json.RawMessage `json:"sections"`
	}
	if len(doc) > MaxDoc || json.Unmarshal(doc, &shape) != nil || len(shape.Sections) == 0 {
		return Publication{}, valid.FieldError{Field: "doc"}
	}
	return s.add(ctx, slug, doc, author)
}

// Unpublish возвращает курсу прежнюю страницу.
func (s *Service) Unpublish(ctx context.Context, slug, author string) error {
	_, err := s.add(ctx, slug, nil, author)
	return err
}

func (s *Service) add(ctx context.Context, slug string, doc json.RawMessage, author string) (Publication, error) {
	if _, err := s.courses.Course(ctx, slug); err != nil {
		return Publication{}, err
	}
	p := Publication{Slug: slug, Doc: doc, Author: author, CreatedAt: s.now().UTC().Truncate(time.Second)}
	return p, s.repo.AddPublication(ctx, p)
}
