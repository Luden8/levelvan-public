package catalog

import (
	"context"
	"strings"
	"time"

	"levelvan/api/internal/account"
	"levelvan/api/internal/valid"
)

type Status string

const (
	StatusUpcoming Status = "upcoming"
	StatusRunning  Status = "running"
	StatusRecorded Status = "recorded"
)

type Price struct {
	Amount          int64 `json:"amount"`
	BaseAmount      int64 `json:"baseAmount"`
	DiscountPercent int   `json:"discountPercent"`
}

type CourseCard struct {
	Slug string `json:"slug"`
	// TariffCode — тариф, который кладёт в корзину кнопка на карточке.
	TariffCode   string     `json:"tariffCode"`
	Kind         Kind       `json:"kind"`
	Path         string     `json:"path"`
	Image        string     `json:"image"`
	TitleColor   string     `json:"titleColor"`
	DurationMin  int        `json:"durationMin"`
	Title        string     `json:"title"`
	Category     Category   `json:"category"`
	Status       Status     `json:"status"`
	StartsAt     *time.Time `json:"startsAt"`
	LessonsCount int        `json:"lessonsCount"`
	Price        Price      `json:"price"`
	Cover        Cover      `json:"cover"`
}

type TariffView struct {
	Code     string   `json:"code"`
	Name     string   `json:"name"`
	Features []string `json:"features"`
	Popular  bool     `json:"popular"`
	Period   int      `json:"period"`
	Price    Price    `json:"price"`
}

type CourseDetail struct {
	CourseCard
	Subtitle     string  `json:"subtitle"`
	Description  string  `json:"description"`
	Rating       float64 `json:"rating"`
	RatingsCount int     `json:"ratingsCount"`
	// Lecturer равен nil, если лектор неизвестен.
	Lecturer *Lecturer    `json:"lecturer"`
	Lessons  []Lesson     `json:"lessons"`
	Blocks   []TextBlock  `json:"blocks"`
	Tariffs  []TariffView `json:"tariffs"`
	Reviews  []Review     `json:"reviews"`
	FAQ      []FAQ        `json:"faq"`
	Related  []CourseCard `json:"related"`
	Bundle   []CourseCard `json:"bundle"`
}

type BeltView struct {
	Title    string       `json:"title"`
	Category *Category    `json:"category"`
	Group    string       `json:"group"`
	Courses  []CourseCard `json:"courses"`
}

type Home struct {
	Promo Promo      `json:"promo"`
	Belts []BeltView `json:"belts"`
}

type CategoryPage struct {
	Category Category   `json:"category"`
	Belts    []BeltView `json:"belts"`
}

type Filter struct {
	Category string
	Status   Status
	Query    string
	Limit    int
	Offset   int
}

type Page struct {
	Items []CourseCard `json:"items"`
	Total int          `json:"total"`
}

type Service struct {
	repo Repository
	now  func() time.Time
}

func NewService(repo Repository, now func() time.Time) *Service {
	return &Service{repo: repo, now: now}
}

func (s *Service) Promo(ctx context.Context) (Promo, error) {
	p, err := s.repo.Promo(ctx)
	p.Tiers = valid.OrEmpty(p.Tiers)
	return p, err
}

func (s *Service) Categories(ctx context.Context) ([]Category, error) {
	return s.repo.Categories(ctx)
}

// status повторяет правило действующего сайта: поток идёт по лекции в неделю,
// а когда прошло 60% лекций, курс продаётся уже как запись.
func status(c Course, now time.Time) Status {
	if c.StartsAt == nil {
		return StatusRecorded
	}
	passed := 0
	for i := range c.Lessons {
		if c.StartsAt.AddDate(0, 0, 7*i).Before(now) {
			passed++
		}
	}
	switch {
	case passed == 0:
		return StatusUpcoming
	case passed*10 >= len(c.Lessons)*6:
		return StatusRecorded
	default:
		return StatusRunning
	}
}

// ForCourses возвращает скидку для заказа с n курсами.
func (p Promo) ForCourses(n int) int {
	if n < 1 || len(p.Tiers) == 0 {
		return p.DiscountPercent
	}
	return p.Tiers[min(n, len(p.Tiers))-1]
}

// Discounted пересчитывает цену с другой скидкой от той же базы.
func (p Price) Discounted(percent int) Price { return price(p.BaseAmount, percent) }

// price округляет итог вниз до целого рубля.
func price(base int64, percent int) Price {
	amount := base * int64(100-percent) / 100
	amount -= amount % 100
	return Price{Amount: amount, BaseAmount: base, DiscountPercent: percent}
}

type snapshot struct {
	categories map[string]Category
	promo      Promo
	now        time.Time
}

func (s *Service) snapshot(ctx context.Context) (snapshot, error) {
	cats, err := s.repo.Categories(ctx)
	if err != nil {
		return snapshot{}, err
	}
	promo, err := s.repo.Promo(ctx)
	if err != nil {
		return snapshot{}, err
	}
	byslug := make(map[string]Category, len(cats))
	for _, c := range cats {
		byslug[c.Slug] = c
	}
	return snapshot{categories: byslug, promo: promo, now: s.now()}, nil
}

// path повторяет адреса действующего сайта.
func path(c Course) string {
	if c.Kind == KindRecording {
		return "/lectures/show/" + strings.TrimPrefix(c.Slug, "lecture-")
	}
	return "/courses/" + c.Slug
}

// cardPrice — цена на карточке без скидки и тариф, который ей соответствует.
func cardPrice(c Course) (base int64, tariff string) {
	base = c.BaseKopecks
	for i, t := range c.Tariffs {
		if c.BaseKopecks == 0 && (i == 0 || t.BaseKopecks < base) {
			base = t.BaseKopecks
		}
	}
	for i, t := range c.Tariffs {
		if i == 0 || t.BaseKopecks == base {
			tariff = t.Code
		}
		if t.BaseKopecks == base {
			break
		}
	}
	return base, tariff
}

func (sn snapshot) card(c Course) CourseCard {
	base, tariff := cardPrice(c)
	return CourseCard{
		Slug:         c.Slug,
		TariffCode:   tariff,
		Kind:         c.Kind,
		Path:         path(c),
		Image:        c.Image,
		TitleColor:   c.TitleColor,
		DurationMin:  c.DurationMin,
		Title:        c.Title,
		Category:     sn.categories[c.CategorySlug],
		Status:       status(c, sn.now),
		StartsAt:     c.StartsAt,
		LessonsCount: len(c.Lessons),
		Price:        price(base, sn.promo.DiscountPercent),
		Cover:        c.Cover,
	}
}

func (s *Service) List(ctx context.Context, f Filter) (Page, error) {
	sn, err := s.snapshot(ctx)
	if err != nil {
		return Page{}, err
	}
	courses, err := s.repo.Courses(ctx)
	if err != nil {
		return Page{}, err
	}
	query := strings.ToLower(strings.TrimSpace(f.Query))
	matched := []CourseCard{}
	for _, c := range courses {
		card := sn.card(c)
		if f.Category != "" && c.CategorySlug != f.Category {
			continue
		}
		if f.Status != "" && card.Status != f.Status {
			continue
		}
		if query != "" && !strings.Contains(strings.ToLower(c.Title+" "+c.Subtitle+" "+card.Category.Name), query) {
			continue
		}
		matched = append(matched, card)
	}
	total := len(matched)
	from := min(max(f.Offset, 0), total)
	to := total
	if f.Limit > 0 {
		to = min(from+f.Limit, total)
	}
	return Page{Items: matched[from:to], Total: total}, nil
}

// Product — всё о товаре без отзывов и соседей: этого хватает корзине и кабинету.
func (s *Service) Product(ctx context.Context, slug string) (CourseDetail, error) {
	sn, err := s.snapshot(ctx)
	if err != nil {
		return CourseDetail{}, err
	}
	c, err := s.repo.Course(ctx, slug)
	if err != nil {
		return CourseDetail{}, err
	}
	var lecturer *Lecturer
	if c.LecturerID != "" {
		l, err := s.repo.Lecturer(ctx, c.LecturerID)
		if err != nil {
			return CourseDetail{}, err
		}
		lecturer = &l
	}

	tariffs := make([]TariffView, 0, len(c.Tariffs))
	for _, t := range c.Tariffs {
		tariffs = append(tariffs, TariffView{
			Code: t.Code, Name: t.Name, Features: valid.OrEmpty(t.Features), Popular: t.Popular, Period: t.Period,
			Price: price(t.BaseKopecks, sn.promo.DiscountPercent),
		})
	}

	return CourseDetail{
		CourseCard:   sn.card(c),
		Subtitle:     c.Subtitle,
		Description:  c.Description,
		Rating:       c.Rating,
		RatingsCount: c.RatingsCount,
		Lecturer:     lecturer,
		Lessons:      valid.OrEmpty(c.Lessons),
		Blocks:       valid.OrEmpty(c.Blocks),
		Tariffs:      tariffs,
		Reviews:      valid.OrEmpty(c.Reviews),
		FAQ:          []FAQ{},
		Related:      []CourseCard{},
		Bundle:       []CourseCard{},
	}, nil
}

func (s *Service) Detail(ctx context.Context, slug string) (CourseDetail, error) {
	out, err := s.Product(ctx, slug)
	if err != nil {
		return CourseDetail{}, err
	}
	sn, err := s.snapshot(ctx)
	if err != nil {
		return CourseDetail{}, err
	}
	faq, err := s.repo.FAQ(ctx)
	if err != nil {
		return CourseDetail{}, err
	}
	all, err := s.repo.Courses(ctx)
	if err != nil {
		return CourseDetail{}, err
	}
	out.FAQ = valid.OrEmpty(faq)
	course, err := s.repo.Course(ctx, slug)
	if err != nil {
		return CourseDetail{}, err
	}
	for _, wanted := range course.Bundle {
		for _, other := range all {
			if other.Slug == wanted {
				out.Bundle = append(out.Bundle, sn.card(other))
			}
		}
	}
	// Сначала товары той же темы и того же вида, затем остальные.
	for _, sameCategory := range []bool{true, false} {
		for _, other := range all {
			if len(out.Related) < 3 && other.Slug != slug && other.Kind == out.Kind && (other.CategorySlug == out.Category.Slug) == sameCategory {
				out.Related = append(out.Related, sn.card(other))
			}
		}
	}
	return out, nil
}

func (s *Service) belts(ctx context.Context, page string) ([]BeltView, error) {
	sn, err := s.snapshot(ctx)
	if err != nil {
		return nil, err
	}
	belts, err := s.repo.Belts(ctx, page)
	if err != nil {
		return nil, err
	}
	courses, err := s.repo.Courses(ctx)
	if err != nil {
		return nil, err
	}
	bySlug := make(map[string]Course, len(courses))
	for _, c := range courses {
		bySlug[c.Slug] = c
	}
	out := []BeltView{}
	for _, belt := range belts {
		view := BeltView{Title: belt.Title, Group: belt.Group, Courses: []CourseCard{}}
		if cat, ok := sn.categories[belt.Category]; ok {
			view.Category = &cat
		}
		for _, slug := range belt.Slugs {
			if c, ok := bySlug[slug]; ok {
				view.Courses = append(view.Courses, sn.card(c))
			}
		}
		if len(view.Courses) > 0 {
			out = append(out, view)
		}
	}
	return out, nil
}

func (s *Service) Home(ctx context.Context) (Home, error) {
	promo, err := s.repo.Promo(ctx)
	if err != nil {
		return Home{}, err
	}
	belts, err := s.belts(ctx, "home")
	return Home{Promo: promo, Belts: belts}, err
}

// CatalogPage — подборки страницы всех курсов.
func (s *Service) CatalogPage(ctx context.Context) ([]BeltView, error) {
	return s.belts(ctx, "catalog")
}

func (s *Service) CategoryPage(ctx context.Context, slug string) (CategoryPage, error) {
	sn, err := s.snapshot(ctx)
	if err != nil {
		return CategoryPage{}, err
	}
	cat, ok := sn.categories[slug]
	if !ok {
		return CategoryPage{}, ErrNotFound
	}
	belts, err := s.belts(ctx, "category:"+slug)
	return CategoryPage{Category: cat, Belts: belts}, err
}

func (s *Service) Subscribe(ctx context.Context, email string) (created bool, err error) {
	email, ok := account.NormalizeEmail(email)
	if !ok {
		return false, ErrInvalidEmail
	}
	return s.repo.AddSubscriber(ctx, email)
}
