// Package article — уроки /pcontent: статьи с блоками, терминами и тестом.
// Не путать с лекциями купленного курса (catalog.Lesson).
//
// Поля повторяют web/src/lib/lesson/types.ts: из них фронт собирает разметку.
package article

import (
	"context"
	"errors"
)

var (
	ErrNotFound = errors.New("lesson not found")
	ErrExists   = errors.New("lesson with this address already exists")
)

type Picture struct {
	Src     string `json:"src"`
	Alt     string `json:"alt"`
	Caption string `json:"caption"`
	Badge   string `json:"badge"`
	Eager   bool   `json:"eager"`
}

// Block — один блок раздела; какие поля значимы, зависит от Type:
// text, heading, key, quote, gallery, offer.
type Block struct {
	Type        string    `json:"type"`
	HTML        string    `json:"html"`
	Cite        string    `json:"cite"`
	Long        bool      `json:"long"`
	Layout      string    `json:"layout"`
	Intro       string    `json:"intro"`
	Pictures    []Picture `json:"pictures"`
	CaptionHTML string    `json:"captionHtml"`
}

type Section struct {
	Title  string  `json:"title"`
	TOC    string  `json:"toc"`
	Blocks []Block `json:"blocks"`
}

type Term struct {
	ID         int    `json:"id"`
	Name       string `json:"name"`
	Definition string `json:"definition"`
}

type Option struct {
	HTML  string `json:"html"`
	Right bool   `json:"right"`
	Reply string `json:"reply"`
}

type Question struct {
	Section   int      `json:"section"`
	By        string   `json:"by"`
	MediaHTML string   `json:"mediaHtml"`
	Text      string   `json:"text"`
	Options   []Option `json:"options"`
}

type Course struct {
	Path  string `json:"path"`
	Title string `json:"title"`
	Text  string `json:"text"`
	Meta  string `json:"meta"`
	After int    `json:"after"`
}

type Person struct {
	Name  string `json:"name"`
	Photo string `json:"photo"`
	Role  string `json:"role"`
}

type CardCourse struct {
	Path  string `json:"path"`
	Title string `json:"title"`
	Meta  string `json:"meta"`
}

type Card struct {
	Label        string       `json:"label"`
	CoursesTitle string       `json:"coursesTitle"`
	Courses      []CardCourse `json:"courses"`
	Coauthors    []Person     `json:"coauthors"`
}

type Article struct {
	Path      string     `json:"path"`
	Title     string     `json:"title"`
	Crumbs    []string   `json:"crumbs"`
	LeadHTML  string     `json:"leadHtml"`
	AuthorID  string     `json:"authorId"`
	Byline    string     `json:"byline"`
	Card      Card       `json:"card"`
	Minutes   int        `json:"minutes"`
	Adult     bool       `json:"adult"`
	Summary   []string   `json:"summary"`
	Sections  []Section  `json:"sections"`
	Terms     []Term     `json:"terms"`
	Quiz      []Question `json:"quiz"`
	Course    *Course    `json:"course"`
	Published bool       `json:"published"`
}

type Quote struct {
	Text   string `json:"text"`
	Source string `json:"source"`
}

type Author struct {
	ID     string   `json:"id"`
	Linked bool     `json:"linked"`
	Name   string   `json:"name"`
	Photo  string   `json:"photo"`
	Role   string   `json:"role"`
	Stats  []string `json:"stats"`
	Quotes []Quote  `json:"quotes"`
}

// Page — то, что нужно для показа урока.
type Page struct {
	Lesson Article `json:"lesson"`
	Author *Author `json:"author"`
}

// Summary — строка списка в админке.
type Summary struct {
	Path      string `json:"path"`
	Title     string `json:"title"`
	Category  string `json:"category"`
	Published bool   `json:"published"`
}

type Repository interface {
	Article(ctx context.Context, path string) (Article, error)
	// Articles ищет по названию и адресу; total — сколько нашлось всего.
	Articles(ctx context.Context, query string, offset, limit int) (items []Summary, total int, err error)
	CreateArticle(ctx context.Context, a Article) error
	SaveArticle(ctx context.Context, a Article) error
	ArticleAuthor(ctx context.Context, id string) (Author, error)
	ArticleAuthors(ctx context.Context) ([]Author, error)
	// ImportArticles добавляет и обновляет перенесённое. Созданное и правленное
	// у нас не трогает.
	ImportArticles(ctx context.Context, authors []Author, articles []Article) (written int, err error)
}
