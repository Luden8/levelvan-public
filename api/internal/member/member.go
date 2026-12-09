// Package member — то, что есть у вошедшего: избранное, отзывы и рекомендации.
// Правила и что в них придумано — docs/server-logic.md.
package member

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"levelvan/api/internal/account"
	"levelvan/api/internal/catalog"
	"levelvan/api/internal/shop"
	"levelvan/api/internal/valid"
)

var (
	ErrNotFound  = errors.New("not found")
	ErrNotBought = errors.New("only buyers can review this course")
)

// Практикумы, о которых можно оставить отзыв: их страницы лежат на фронте.
var practicums = []string{"archmoscow", "byzantinum", "european-art", "holland", "howtoread", "icons", "impressionism",
	"interiorstyles", "istorijakino", "lubov", "modern", "perovserov", "photohistory", "picasso"}

const (
	StatusNew       = "new"
	StatusPublished = "published"
	StatusRejected  = "rejected"

	recommendations = 8
)

type Review struct {
	ID     string `json:"id"`
	UserID string `json:"-"`
	// Subject: course:<slug> или edu:<slug>.
	Subject string `json:"subject"`
	// Lecture — номер лекции; 0 — о курсе целиком.
	Lecture int    `json:"lecture"`
	Rating  int    `json:"rating"`
	Text    string `json:"text"`
	// Private: только для сотрудников, не публикуется.
	Private   bool      `json:"private"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"createdAt"`
	// Author и Email заполняются при чтении.
	Author string `json:"author"`
	Email  string `json:"email,omitempty"`
}

type Repository interface {
	// Favorites — адреса товаров, последние добавленные сначала.
	Favorites(ctx context.Context, userID string) ([]string, error)
	SetFavorite(ctx context.Context, userID, slug string, on bool, at time.Time) error

	// SaveReview заменяет отзыв того же человека о том же.
	SaveReview(ctx context.Context, r Review) error
	UserReviews(ctx context.Context, userID, subject string) ([]Review, error)
	// Reviews с пустым subject или status не фильтрует по ним; новые сначала.
	Reviews(ctx context.Context, subject, status string, limit int) ([]Review, error)
	Review(ctx context.Context, id string) (Review, error)
	SetReviewStatus(ctx context.Context, id, status string) error
}

type Courses interface {
	Product(ctx context.Context, slug string) (catalog.CourseDetail, error)
	List(ctx context.Context, f catalog.Filter) (catalog.Page, error)
}

type Shop interface {
	MyCourses(ctx context.Context, userID string) ([]shop.MyCourse, error)
}

type Service struct {
	repo    Repository
	courses Courses
	shop    Shop
	now     func() time.Time
}

func NewService(repo Repository, courses Courses, shop Shop, now func() time.Time) *Service {
	return &Service{repo, courses, shop, now}
}

type Favorites struct {
	Slugs []string             `json:"slugs"`
	Items []catalog.CourseCard `json:"items"`
}

func (s *Service) Favorites(ctx context.Context, userID string) (Favorites, error) {
	slugs, err := s.repo.Favorites(ctx, userID)
	if err != nil {
		return Favorites{}, err
	}
	out := Favorites{Slugs: []string{}, Items: []catalog.CourseCard{}}
	for _, slug := range slugs {
		course, err := s.courses.Product(ctx, slug)
		if errors.Is(err, catalog.ErrNotFound) {
			continue // сняли с сайта
		}
		if err != nil {
			return Favorites{}, err
		}
		out.Slugs, out.Items = append(out.Slugs, slug), append(out.Items, course.CourseCard)
	}
	return out, nil
}

func (s *Service) SetFavorite(ctx context.Context, userID, slug string, on bool) error {
	if on {
		if _, err := s.courses.Product(ctx, slug); err != nil {
			return err
		}
	}
	return s.repo.SetFavorite(ctx, userID, slug, on, s.now())
}

// Recommendations — курсы тем, которыми человек уже интересовался (куплено и в
// избранном), сначала с ближайшим стартом. Купленное не предлагается.
func (s *Service) Recommendations(ctx context.Context, userID string) ([]catalog.CourseCard, error) {
	mine, err := s.shop.MyCourses(ctx, userID)
	if err != nil {
		return nil, err
	}
	favorites, err := s.Favorites(ctx, userID)
	if err != nil {
		return nil, err
	}
	interest := map[string]int{}
	owned := map[string]bool{}
	for _, c := range mine {
		interest[c.Course.Category.Slug] += 2
		owned[c.Course.Slug] = true
	}
	for _, c := range favorites.Items {
		interest[c.Category.Slug]++
	}
	page, err := s.courses.List(ctx, catalog.Filter{})
	if err != nil {
		return nil, err
	}
	var out []catalog.CourseCard
	for _, c := range page.Items {
		if c.Kind == catalog.KindCourse && !owned[c.Slug] {
			out = append(out, c)
		}
	}
	rank := func(c catalog.CourseCard) int {
		switch c.Status {
		case catalog.StatusUpcoming:
			return 0
		case catalog.StatusRunning:
			return 1
		}
		return 2
	}
	slices.SortStableFunc(out, func(a, b catalog.CourseCard) int {
		if d := min(interest[b.Category.Slug], 1) - min(interest[a.Category.Slug], 1); d != 0 {
			return d
		}
		if d := rank(a) - rank(b); d != 0 {
			return d
		}
		if a.StartsAt != nil && b.StartsAt != nil {
			if d := a.StartsAt.Compare(*b.StartsAt); d != 0 {
				return d
			}
		}
		return interest[b.Category.Slug] - interest[a.Category.Slug]
	})
	return valid.OrEmpty(out[:min(len(out), recommendations)]), nil
}

type NewReview struct {
	Subject string `json:"subject"`
	Lecture int    `json:"lecture"`
	Rating  int    `json:"rating"`
	Text    string `json:"text"`
	Private bool   `json:"private"`
}

func (s *Service) allowed(ctx context.Context, userID, subject string, lecture int) error {
	kind, slug, _ := strings.Cut(subject, ":")
	switch kind {
	case "edu":
		if !slices.Contains(practicums, slug) || lecture != 0 {
			return ErrNotFound
		}
		return nil
	case "course":
		mine, err := s.shop.MyCourses(ctx, userID)
		if err != nil {
			return err
		}
		for _, c := range mine {
			if c.Course.Slug == slug {
				if lecture < 0 || lecture > c.Course.LessonsCount {
					return ErrNotFound
				}
				return nil
			}
		}
		return ErrNotBought
	}
	return ErrNotFound
}

// AddReview: повторный отзыв заменяет прежний и снова идёт на проверку.
func (s *Service) AddReview(ctx context.Context, userID string, in NewReview) error {
	if err := s.allowed(ctx, userID, in.Subject, in.Lecture); err != nil {
		return err
	}
	if in.Rating < 1 || in.Rating > 5 {
		return valid.FieldError{Field: "rating"}
	}
	text, ok := valid.Text(in.Text, 0, 3000)
	if !ok {
		return valid.FieldError{Field: "text"}
	}
	return s.repo.SaveReview(ctx, Review{
		ID: account.NewID(), UserID: userID, Subject: in.Subject, Lecture: in.Lecture,
		Rating: in.Rating, Text: text, Private: in.Private, Status: StatusNew, CreatedAt: s.now(),
	})
}

func (s *Service) Mine(ctx context.Context, userID, subject string) ([]Review, error) {
	reviews, err := s.repo.UserReviews(ctx, userID, subject)
	return valid.OrEmpty(reviews), err
}

// Published — отзывы для всех: без почты и с одним именем.
func (s *Service) Published(ctx context.Context, subject string) ([]Review, error) {
	reviews, err := s.repo.Reviews(ctx, subject, StatusPublished, 50)
	if err != nil {
		return nil, err
	}
	for i := range reviews {
		first, _, _ := strings.Cut(reviews[i].Author, " ")
		reviews[i].Author, reviews[i].Email = first, ""
	}
	return valid.OrEmpty(reviews), nil
}

func (s *Service) ForModeration(ctx context.Context, status string) ([]Review, error) {
	reviews, err := s.repo.Reviews(ctx, "", status, 200)
	return valid.OrEmpty(reviews), err
}

func (s *Service) Moderate(ctx context.Context, id, status string) error {
	if status != StatusPublished && status != StatusRejected {
		return valid.FieldError{Field: "status"}
	}
	r, err := s.repo.Review(ctx, id)
	if err != nil {
		return err
	}
	// Автор просил не публиковать.
	if status == StatusPublished && (r.Private || r.Text == "") {
		return valid.FieldError{Field: "private"}
	}
	return s.repo.SetReviewStatus(ctx, id, status)
}
