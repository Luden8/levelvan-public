package catalog

import (
	"context"
	"slices"
	"strings"
	"time"

	"levelvan/api/internal/valid"
)

// Правки из админки. Цены здесь без скидки акции, в копейках.

type TariffEdit struct {
	Code        string   `json:"code"`
	Name        string   `json:"name"`
	Features    []string `json:"features"`
	BaseKopecks int64    `json:"baseKopecks"`
	Popular     bool     `json:"popular"`
	// Period — срок доступа в месяцах, -1 навсегда. Только для показа: одноимённые
	// тарифы различаются лишь им. При сохранении не меняется.
	Period int `json:"period"`
}

type CourseEdit struct {
	Title    string `json:"title"`
	Subtitle string `json:"subtitle"`
	// StartsAt равен nil у записей и курсов без потока.
	StartsAt *time.Time `json:"startsAt"`
	// Tariffs перечисляет все тарифы товара: добавлять и удалять их нельзя.
	Tariffs []TariffEdit `json:"tariffs"`
}

type CourseForm struct {
	Slug string `json:"slug"`
	Kind Kind   `json:"kind"`
	Path string `json:"path"`
	// CardTariff — тариф, цена которого стоит на карточке.
	CardTariff string `json:"cardTariff"`
	CourseEdit
}

type BeltForm struct {
	Title    string   `json:"title"`
	Category string   `json:"category"`
	Group    string   `json:"group"`
	Items    []string `json:"items"`
}

// Editor — то, что меняется из админки.
type Editor interface {
	// SaveCourse меняет название, дату, цену карточки и существующие тарифы.
	SaveCourse(ctx context.Context, c Course) error
	SavePromo(ctx context.Context, p Promo) error
	// SaveBelts заменяет все подборки одной страницы.
	SaveBelts(ctx context.Context, page string, belts []Belt) error
}

const (
	maxPriceKopecks = 1_000_000_00
	maxBelts        = 50
	maxBeltItems    = 500
)

func courseForm(c Course) CourseForm {
	tariffs := make([]TariffEdit, 0, len(c.Tariffs))
	for _, t := range c.Tariffs {
		tariffs = append(tariffs, TariffEdit{Code: t.Code, Name: t.Name, Features: valid.OrEmpty(t.Features), BaseKopecks: t.BaseKopecks, Popular: t.Popular, Period: t.Period})
	}
	_, card := cardPrice(c)
	return CourseForm{
		Slug: c.Slug, Kind: c.Kind, Path: path(c), CardTariff: card,
		CourseEdit: CourseEdit{Title: c.Title, Subtitle: c.Subtitle, StartsAt: c.StartsAt, Tariffs: tariffs},
	}
}

func (s *Service) CourseForm(ctx context.Context, slug string) (CourseForm, error) {
	c, err := s.repo.Course(ctx, slug)
	if err != nil {
		return CourseForm{}, err
	}
	return courseForm(c), nil
}

func (s *Service) SaveCourse(ctx context.Context, slug string, edit CourseEdit) (CourseForm, error) {
	c, err := s.repo.Course(ctx, slug)
	if err != nil {
		return CourseForm{}, err
	}
	title, ok := valid.Text(edit.Title, 1, 200)
	if !ok {
		return CourseForm{}, valid.FieldError{Field: "title"}
	}
	subtitle, ok := valid.Text(edit.Subtitle, 0, 500)
	if !ok {
		return CourseForm{}, valid.FieldError{Field: "subtitle"}
	}
	if c.Kind == KindRecording && edit.StartsAt != nil {
		return CourseForm{}, valid.FieldError{Field: "starts_at"}
	}
	if len(edit.Tariffs) != len(c.Tariffs) {
		return CourseForm{}, valid.FieldError{Field: "tariffs"}
	}

	// Явная цена карточки следует за тарифом, с которым совпадала.
	follow := ""
	for _, t := range c.Tariffs {
		if t.BaseKopecks == c.BaseKopecks {
			follow = t.Code
			break
		}
	}

	tariffs := slices.Clone(c.Tariffs)
	for i, old := range tariffs {
		j := slices.IndexFunc(edit.Tariffs, func(t TariffEdit) bool { return t.Code == old.Code })
		if j < 0 {
			return CourseForm{}, valid.FieldError{Field: "tariffs"}
		}
		t := edit.Tariffs[j]
		name, ok := valid.Text(t.Name, 1, 100)
		if !ok {
			return CourseForm{}, valid.FieldError{Field: "tariff_name"}
		}
		// Только целые рубли: витрина копейки не показывает.
		if t.BaseKopecks < 100 || t.BaseKopecks > maxPriceKopecks || t.BaseKopecks%100 != 0 {
			return CourseForm{}, valid.FieldError{Field: "price"}
		}
		features := []string{}
		for _, f := range t.Features {
			f, ok := valid.Text(f, 0, 300)
			if !ok || len(features) >= 30 {
				return CourseForm{}, valid.FieldError{Field: "features"}
			}
			if f != "" {
				features = append(features, f)
			}
		}
		tariffs[i].Name, tariffs[i].Features, tariffs[i].BaseKopecks, tariffs[i].Popular = name, features, t.BaseKopecks, t.Popular
		if old.Code == follow {
			c.BaseKopecks = t.BaseKopecks
		}
	}

	c.Title, c.Subtitle, c.StartsAt, c.Tariffs = title, subtitle, edit.StartsAt, tariffs
	if err := s.repo.SaveCourse(ctx, c); err != nil {
		return CourseForm{}, err
	}
	return courseForm(c), nil
}

// SavePromo: без ступеней и скидки акция выключена. Скидка на карточках всегда
// равна ступени за один курс, иначе витрина и корзина показали бы разные цены.
func (s *Service) SavePromo(ctx context.Context, p Promo) (Promo, error) {
	title, ok := valid.Text(p.Title, 0, 100)
	if !ok || (title == "" && len(p.Tiers) > 0) {
		return Promo{}, valid.FieldError{Field: "title"}
	}
	subtitle, ok := valid.Text(p.Subtitle, 0, 200)
	if !ok {
		return Promo{}, valid.FieldError{Field: "subtitle"}
	}
	if len(p.Tiers) != 0 && len(p.Tiers) != 3 {
		return Promo{}, valid.FieldError{Field: "tiers"}
	}
	first, previous := 0, 0
	for i, percent := range p.Tiers {
		if percent < previous || percent > 99 {
			return Promo{}, valid.FieldError{Field: "tiers"}
		}
		if i == 0 {
			first = percent
		}
		previous = percent
	}
	out := Promo{Title: title, Subtitle: subtitle, DiscountPercent: first, Tiers: valid.OrEmpty(p.Tiers)}
	return out, s.repo.SavePromo(ctx, out)
}

func (s *Service) checkPage(ctx context.Context, page string) error {
	switch page {
	case "home", "catalog", "recordings":
		return nil
	}
	cats, err := s.repo.Categories(ctx)
	if err != nil {
		return err
	}
	for _, c := range cats {
		if page == "category:"+c.Slug {
			return nil
		}
	}
	return ErrNotFound
}

// BeltForms — подборки страницы как есть, вместе с пустыми.
func (s *Service) BeltForms(ctx context.Context, page string) ([]BeltForm, error) {
	if err := s.checkPage(ctx, page); err != nil {
		return nil, err
	}
	belts, err := s.repo.Belts(ctx, page)
	if err != nil {
		return nil, err
	}
	out := []BeltForm{}
	for _, b := range belts {
		out = append(out, BeltForm{Title: b.Title, Category: b.Category, Group: b.Group, Items: valid.OrEmpty(b.Slugs)})
	}
	return out, nil
}

func (s *Service) SaveBelts(ctx context.Context, page string, forms []BeltForm) error {
	if err := s.checkPage(ctx, page); err != nil {
		return err
	}
	if len(forms) > maxBelts {
		return valid.FieldError{Field: "belts"}
	}
	cats, err := s.repo.Categories(ctx)
	if err != nil {
		return err
	}
	courses, err := s.repo.Courses(ctx)
	if err != nil {
		return err
	}
	known := make(map[string]bool, len(courses))
	for _, c := range courses {
		known[c.Slug] = true
	}

	// Витрина различает подборки по названию и теме, а страница темы
	// показывает только подборки с разделом.
	onCategoryPage := strings.HasPrefix(page, "category:")
	titles, topics := map[string]bool{}, map[string]bool{}

	belts := make([]Belt, 0, len(forms))
	for _, f := range forms {
		title, ok := valid.Text(f.Title, 1, 100)
		if !ok {
			return valid.FieldError{Field: "title"}
		}
		if f.Category != "" && !slices.ContainsFunc(cats, func(c Category) bool { return c.Slug == f.Category }) {
			return valid.FieldError{Field: "category"}
		}
		inGroup := f.Group == "courses" || f.Group == "recordings"
		if (onCategoryPage && !inGroup) || (!onCategoryPage && f.Group != "") {
			return valid.FieldError{Field: "group"}
		}
		if titles[f.Group+"/"+title] {
			return valid.FieldError{Field: "duplicate_title"}
		}
		titles[f.Group+"/"+title] = true
		if f.Category != "" && !onCategoryPage {
			if topics[f.Category] {
				return valid.FieldError{Field: "duplicate_category"}
			}
			topics[f.Category] = true
		}
		if len(f.Items) > maxBeltItems {
			return valid.FieldError{Field: "items"}
		}
		seen := make(map[string]bool, len(f.Items))
		for _, slug := range f.Items {
			if !known[slug] || seen[slug] {
				return valid.FieldError{Field: "items"}
			}
			seen[slug] = true
		}
		belts = append(belts, Belt{Page: page, Title: title, Category: f.Category, Group: f.Group, Slugs: f.Items})
	}
	return s.repo.SaveBelts(ctx, page, belts)
}
