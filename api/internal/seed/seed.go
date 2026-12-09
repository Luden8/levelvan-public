// Package seed разбирает начальное наполнение витрины, общее для всех хранилищ.
//
// catalog.json перенесён с действующего сайта инструментом tools/import.
// demo.json — маленький выдуманный набор, на котором стоят тесты.
package seed

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"time"

	"levelvan/api/internal/catalog"
)

var (
	//go:embed catalog.json
	catalogJSON []byte
	//go:embed demo.json
	demoJSON []byte
)

type Data struct {
	Promo      catalog.Promo
	Categories []catalog.Category
	Lecturers  []catalog.LecturerProfile
	Events     []catalog.Event
	FAQ        []catalog.FAQ
	Courses    []catalog.Course
	Belts      []catalog.Belt
}

type tariff struct {
	Code     string   `json:"code"`
	Name     string   `json:"name"`
	Features []string `json:"features"`
	Rubles   int64    `json:"rubles"`
	Popular  bool     `json:"popular"`
	Period   int      `json:"period"`
}

type course struct {
	Slug       string        `json:"slug"`
	Kind       catalog.Kind  `json:"kind"`
	Title      string        `json:"title"`
	Subtitle   string        `json:"subtitle"`
	Category   string        `json:"category"`
	Lecturer   string        `json:"lecturer"`
	About      string        `json:"about"`
	Cover      catalog.Cover `json:"cover"`
	Image      string        `json:"image"`
	TitleColor string        `json:"titleColor"`
	// Дата старта задаётся либо точно (StartsAt), либо относительно загрузки (StartInDays).
	StartsAt     *time.Time          `json:"startsAt"`
	StartInDays  *int                `json:"startInDays"`
	BaseRubles   int64               `json:"baseRubles"`
	DurationMin  int                 `json:"durationMin"`
	Rating       float64             `json:"rating"`
	RatingsCount int                 `json:"ratingsCount"`
	Lessons      [][2]string         `json:"lessons"`
	Tariffs      []tariff            `json:"tariffs"`
	Blocks       []catalog.TextBlock `json:"blocks"`
	Bundle       []string            `json:"bundle"`
	Reviews      []catalog.Review    `json:"reviews"`
}

type event struct {
	catalog.Event
	// у catalog.Event тема не выводится в JSON, поэтому читается отдельно
	Category string `json:"category"`
}

type belt struct {
	Page     string   `json:"page"`
	Title    string   `json:"title"`
	Category string   `json:"category"`
	Group    string   `json:"group"`
	Items    []string `json:"items"`
}

type file struct {
	Promo      catalog.Promo             `json:"promo"`
	Categories []catalog.Category        `json:"categories"`
	Lecturers  []catalog.LecturerProfile `json:"lecturers"`
	Events     []event                   `json:"events"`
	FAQ        []catalog.FAQ             `json:"faq"`
	Reviews    []struct {
		Author  string `json:"author"`
		DaysAgo int    `json:"daysAgo"`
		Stars   int    `json:"stars"`
		Text    string `json:"text"`
	} `json:"reviews"`
	Courses []course `json:"courses"`
	Belts   []belt   `json:"belts"`
}

// Catalog — перенесённый каталог действующего сайта.
func Catalog(now time.Time) (Data, error) { return load(catalogJSON, now) }

// Demo — набор для тестов.
func Demo(now time.Time) (Data, error) { return load(demoJSON, now) }

// load разворачивает файл относительно now и проверяет ссылки между данными.
func load(raw []byte, now time.Time) (Data, error) {
	var in file
	if err := json.Unmarshal(raw, &in); err != nil {
		return Data{}, fmt.Errorf("parse seed: %w", err)
	}
	out := Data{Promo: in.Promo, Categories: in.Categories, Lecturers: in.Lecturers, FAQ: in.FAQ}

	today := time.Date(now.Year(), now.Month(), now.Day(), 19, 0, 0, 0, now.Location())
	reviews := make([]catalog.Review, 0, len(in.Reviews))
	for _, r := range in.Reviews {
		date := today.AddDate(0, 0, -r.DaysAgo)
		reviews = append(reviews, catalog.Review{Author: r.Author, Date: &date, Stars: r.Stars, Text: r.Text})
	}

	known := map[string]bool{}
	for _, c := range in.Categories {
		known["category:"+c.Slug] = true
	}
	for _, l := range in.Lecturers {
		known["lecturer:"+l.ID] = true
	}

	for i, c := range in.Courses {
		if !known["category:"+c.Category] || (c.Lecturer != "" && !known["lecturer:"+c.Lecturer]) {
			return Data{}, fmt.Errorf("course %q: unknown category or lecturer", c.Slug)
		}
		if known["course:"+c.Slug] {
			return Data{}, fmt.Errorf("course %q: duplicate slug", c.Slug)
		}
		known["course:"+c.Slug] = true
		out.Courses = append(out.Courses, c.build(i, today, reviews))
	}

	for _, c := range out.Courses {
		for _, slug := range c.Bundle {
			if !known["course:"+slug] {
				return Data{}, fmt.Errorf("course %q: unknown course %q in bundle", c.Slug, slug)
			}
		}
	}

	for _, e := range in.Events {
		if !known["category:"+e.Category] || (e.Course != "" && !known["course:"+e.Course]) {
			return Data{}, fmt.Errorf("event %d: unknown category or course", e.ID)
		}
		e.Event.Category = e.Category
		out.Events = append(out.Events, e.Event)
	}

	for _, b := range in.Belts {
		for _, slug := range b.Items {
			if !known["course:"+slug] {
				return Data{}, fmt.Errorf("belt %q: unknown course %q", b.Title, slug)
			}
		}
		if b.Category != "" && !known["category:"+b.Category] {
			return Data{}, fmt.Errorf("belt %q: unknown category %q", b.Title, b.Category)
		}
		out.Belts = append(out.Belts, catalog.Belt{Page: b.Page, Title: b.Title, Category: b.Category, Group: b.Group, Slugs: b.Items})
	}
	return out, nil
}

func (c course) build(i int, today time.Time, reviews []catalog.Review) catalog.Course {
	duration := c.DurationMin
	if duration == 0 {
		duration = 120
	}
	lessons := make([]catalog.Lesson, 0, len(c.Lessons))
	for _, l := range c.Lessons {
		lessons = append(lessons, catalog.Lesson{Title: l[0], Summary: l[1], DurationMin: duration})
	}

	startsAt := c.StartsAt
	if c.StartInDays != nil {
		t := today.AddDate(0, 0, *c.StartInDays)
		startsAt = &t
	}
	kind := c.Kind
	if kind == "" {
		kind = catalog.KindCourse
	}
	rating, ratings := c.Rating, c.RatingsCount
	if len(c.Tariffs) == 0 { // демо-набор не задаёт рейтинг и тарифы
		rating, ratings = float64(50-i%3)/10, 90+i*37%280
	}

	out := catalog.Course{
		Slug: c.Slug, Kind: kind, Title: c.Title, Subtitle: c.Subtitle,
		CategorySlug: c.Category, LecturerID: c.Lecturer,
		Description: c.About, Cover: c.Cover, Image: c.Image, TitleColor: c.TitleColor,
		StartsAt: startsAt, Rating: rating, RatingsCount: ratings,
		BaseKopecks: c.BaseRubles * 100, DurationMin: c.DurationMin,
		Lessons: lessons, Blocks: c.Blocks, Reviews: reviews, Bundle: c.Bundle,
	}
	if c.Reviews != nil {
		out.Reviews = c.Reviews
	}
	for _, t := range c.Tariffs {
		out.Tariffs = append(out.Tariffs, catalog.Tariff{Code: t.Code, Name: t.Name, Features: t.Features, BaseKopecks: t.Rubles * 100, Popular: t.Popular, Period: t.Period})
	}
	if len(out.Tariffs) == 0 {
		base := c.BaseRubles * 100
		out.BaseKopecks = 0
		out.Tariffs = []catalog.Tariff{
			{Code: "base", Name: "Лекции и чат", BaseKopecks: base, Popular: true, Features: []string{
				fmt.Sprintf("Лекций по 2 часа: %d", len(lessons)), "Конспекты и список литературы", "Чат участников",
			}},
			{Code: "plus", Name: "С практикой", BaseKopecks: base + base/5, Features: []string{
				fmt.Sprintf("Лекций по 2 часа: %d", len(lessons)), "Конспекты и список литературы", "Чат с куратором", "Задания и разбор после каждой лекции",
			}},
		}
	}
	return out
}
