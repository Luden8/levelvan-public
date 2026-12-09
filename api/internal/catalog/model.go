// Package catalog содержит предметную модель витрины и правила над ней.
package catalog

import (
	"context"
	"errors"
	"time"
)

var (
	ErrNotFound     = errors.New("not found")
	ErrInvalidEmail = errors.New("invalid email")
)

// Деньги везде в копейках.

type Category struct {
	Slug  string `json:"slug"`
	Name  string `json:"name"`
	Color string `json:"color"`
	// Hidden: страница темы есть, но в шапке и фильтрах её нет.
	Hidden bool `json:"hidden"`
}

type Kind string

const (
	KindCourse    Kind = "course"
	KindRecording Kind = "recording"
)

// Belt — подборка товаров на странице, как её составляют в админке.
type Belt struct {
	Page  string // home, catalog или category:<slug>
	Title string
	// Category задана у подборок, посвящённых одной теме.
	Category string
	// Group отличает на странице темы курсы от видеозаписей.
	Group string
	Slugs []string
}

type Lecturer struct {
	ID            string  `json:"id"`
	Name          string  `json:"name"`
	Title         string  `json:"title"`
	Bio           string  `json:"bio"`
	Rating        float64 `json:"rating"`
	ReviewsCount  int     `json:"reviewsCount"`
	LecturesCount int     `json:"lecturesCount"`
	Photo         string  `json:"photo"`
	// Color — цвет темы лектора в списке.
	Color string `json:"color"`
	Likes int    `json:"likes"`
	Video string `json:"video"`
	// Listed — показывать в общем списке лекторов.
	Listed bool `json:"listed"`
}

type Cover struct {
	// Palette и Motif управляют сгенерированной обложкой на фронте.
	Palette string `json:"palette"`
	Motif   string `json:"motif"`
}

type Lesson struct {
	Title       string `json:"title"`
	Summary     string `json:"summary"`
	DurationMin int    `json:"durationMin"`
}

type TextBlock struct {
	Heading string `json:"heading"`
	Text    string `json:"text"`
}

type Review struct {
	Author string `json:"author"`
	// Date неизвестна у отзывов из слайдера.
	Date  *time.Time `json:"date"`
	Stars int        `json:"stars"`
	Text  string     `json:"text"`
	// Lecture — название лекции, о которой отзыв.
	Lecture string `json:"lecture"`
	// Featured — отзыв из слайдера «Что говорят о лекторе».
	Featured bool `json:"featured"`
}

type Tariff struct {
	Code        string
	Name        string
	Features    []string
	BaseKopecks int64
	Popular     bool
	// Period — срок доступа в месяцах; -1 навсегда, 0 не задан.
	Period int
}

type Course struct {
	Slug string
	Kind Kind
	// Image — обложка; пусто означает, что фронт нарисует Cover.
	Image      string
	TitleColor string
	// BaseKopecks — цена на карточке без скидки; 0 означает самый дешёвый тариф.
	BaseKopecks  int64
	DurationMin  int
	Title        string
	Subtitle     string
	CategorySlug string
	LecturerID   string
	Description  string
	Cover        Cover
	// StartsAt равен nil у курсов, которые существуют только в записи.
	StartsAt     *time.Time
	Rating       float64
	RatingsCount int
	Lessons      []Lesson
	Blocks       []TextBlock
	Tariffs      []Tariff
	Reviews      []Review
	// Bundle — курсы, предлагаемые набором из трёх.
	Bundle []string
}

type Promo struct {
	Title           string `json:"title"`
	Subtitle        string `json:"subtitle"`
	DiscountPercent int    `json:"discountPercent"`
	// Tiers — скидка на курсы в зависимости от их числа в заказе: за один, два, три и больше.
	Tiers []int `json:"tiers"`
}

type FAQ struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

// Repository отделяет правила от хранения: сейчас память, позже база.
type Repository interface {
	Editor
	Categories(ctx context.Context) ([]Category, error)
	Courses(ctx context.Context) ([]Course, error)
	Course(ctx context.Context, slug string) (Course, error)
	Belts(ctx context.Context, page string) ([]Belt, error)
	Lecturer(ctx context.Context, id string) (Lecturer, error)
	Lecturers(ctx context.Context) ([]Lecturer, error)
	LecturerProfile(ctx context.Context, id string) (LecturerProfile, error)
	Events(ctx context.Context) ([]Event, error)
	Promo(ctx context.Context) (Promo, error)
	FAQ(ctx context.Context) ([]FAQ, error)
	// AddSubscriber возвращает created=false, если адрес уже есть.
	AddSubscriber(ctx context.Context, email string) (created bool, err error)
}
