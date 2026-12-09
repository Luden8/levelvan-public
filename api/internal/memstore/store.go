// Package memstore хранит всё в памяти: для тестов и запуска без базы.
package memstore

import (
	"context"
	"sync"

	"levelvan/api/internal/account"
	"levelvan/api/internal/article"
	"levelvan/api/internal/catalog"
	"levelvan/api/internal/mailer"
	"levelvan/api/internal/member"
	"levelvan/api/internal/page"
	"levelvan/api/internal/seed"
	"levelvan/api/internal/shop"
)

type Store struct {
	promo      catalog.Promo
	categories []catalog.Category
	lecturers  []catalog.LecturerProfile
	events     []catalog.Event
	belts      []catalog.Belt
	faq        []catalog.FAQ
	courses    []catalog.Course

	// mu защищает всё, что меняется во время работы.
	mu          sync.Mutex
	subscribers map[string]struct{}
	users       map[string]account.User
	userByEmail map[string]string
	sessions    map[string]account.Session
	carts       map[string]shop.Cart
	pages       map[string]page.Publication
	orders      map[string]shop.Order
	orderIDs    []string
	enrollments map[string][]shop.Enrollment
	progress    map[string]map[int]shop.LessonProgress
	articles    map[string]storedArticle
	bonus       []shop.BonusEntry
	referrals   map[string]string
	promocodes  map[string]shop.Promocode
	favorites   map[string][]string
	reviews     map[string]member.Review
	mails       []mailer.Mail
	resets      map[string]passwordReset
	authors     map[string]article.Author
}

var _ catalog.Repository = (*Store)(nil)

// New создаёт хранилище с переданным каталогом.
func New(data seed.Data) *Store {
	return &Store{
		promo:       data.Promo,
		categories:  data.Categories,
		lecturers:   data.Lecturers,
		faq:         data.FAQ,
		courses:     data.Courses,
		belts:       data.Belts,
		events:      data.Events,
		subscribers: map[string]struct{}{},
		users:       map[string]account.User{},
		userByEmail: map[string]string{},
		sessions:    map[string]account.Session{},
		carts:       map[string]shop.Cart{},
		orders:      map[string]shop.Order{},
		enrollments: map[string][]shop.Enrollment{},
		progress:    map[string]map[int]shop.LessonProgress{},
		articles:    map[string]storedArticle{},
		referrals:   map[string]string{},
		favorites:   map[string][]string{},
		reviews:     map[string]member.Review{},
		resets:      map[string]passwordReset{},
		// те же коды, что заводит миграция в Postgres
		promocodes: map[string]shop.Promocode{
			"WELCOME": {Code: "WELCOME", Kind: "amount", Value: 500_00, FirstOrderOnly: true, Active: true},
			"MINUS10": {Code: "MINUS10", Kind: "percent", Value: 10, Active: true},
		},
		authors: map[string]article.Author{},
	}
}

func (s *Store) Categories(context.Context) ([]catalog.Category, error) { return s.categories, nil }

func (s *Store) Courses(context.Context) ([]catalog.Course, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.courses, nil
}

func (s *Store) Promo(context.Context) (catalog.Promo, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.promo, nil
}

func (s *Store) FAQ(context.Context) ([]catalog.FAQ, error) { return s.faq, nil }

func (s *Store) Belts(_ context.Context, page string) ([]catalog.Belt, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []catalog.Belt
	for _, b := range s.belts {
		if b.Page == page {
			out = append(out, b)
		}
	}
	return out, nil
}

func (s *Store) Course(ctx context.Context, slug string) (catalog.Course, error) {
	courses, err := s.Courses(ctx)
	if err != nil {
		return catalog.Course{}, err
	}
	for _, c := range courses {
		if c.Slug == slug {
			return c, nil
		}
	}
	return catalog.Course{}, catalog.ErrNotFound
}

func (s *Store) Lecturer(ctx context.Context, id string) (catalog.Lecturer, error) {
	p, err := s.LecturerProfile(ctx, id)
	return p.Lecturer, err
}

func (s *Store) LecturerProfile(_ context.Context, id string) (catalog.LecturerProfile, error) {
	for _, l := range s.lecturers {
		if l.ID == id {
			return l, nil
		}
	}
	return catalog.LecturerProfile{}, catalog.ErrNotFound
}

func (s *Store) Lecturers(context.Context) ([]catalog.Lecturer, error) {
	out := make([]catalog.Lecturer, 0, len(s.lecturers))
	for _, l := range s.lecturers {
		out = append(out, l.Lecturer)
	}
	return out, nil
}

func (s *Store) Events(context.Context) ([]catalog.Event, error) { return s.events, nil }

func (s *Store) AddSubscriber(_ context.Context, email string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.subscribers[email]; ok {
		return false, nil
	}
	s.subscribers[email] = struct{}{}
	return true, nil
}
