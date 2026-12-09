package article

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"unicode/utf8"

	"levelvan/api/internal/valid"
)

const (
	pageSize = 50
	// Скорость чтения, при которой время совпадает с их оценкой в среднем.
	wordsPerMinute = 90
)

// Адрес нового урока. У перенесённых бывают заглавные и кириллица, их не меняем.
var newPath = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,80}/[a-z0-9][a-z0-9_-]{0,80}$`)

var tags = regexp.MustCompile(`<[^>]*>`)

type Service struct{ repo Repository }

func NewService(repo Repository) *Service { return &Service{repo} }

func (s *Service) page(ctx context.Context, path string) (Page, error) {
	a, err := s.repo.Article(ctx, path)
	if err != nil {
		return Page{}, err
	}
	out := Page{Lesson: normalize(a)}
	if a.AuthorID == "" {
		return out, nil
	}
	author, err := s.repo.ArticleAuthor(ctx, a.AuthorID)
	switch {
	case errors.Is(err, ErrNotFound):
		return out, nil
	case err != nil:
		return Page{}, err
	}
	author.Stats, author.Quotes = valid.OrEmpty(author.Stats), valid.OrEmpty(author.Quotes)
	out.Author = &author
	return out, nil
}

// Page — урок для читателя: снятые с публикации не видны.
func (s *Service) Page(ctx context.Context, path string) (Page, error) {
	out, err := s.page(ctx, path)
	if err == nil && !out.Lesson.Published {
		return Page{}, ErrNotFound
	}
	return out, err
}

func (s *Service) Edit(ctx context.Context, path string) (Page, error) { return s.page(ctx, path) }

type List struct {
	Items []Summary `json:"items"`
	Total int       `json:"total"`
	Pages int       `json:"pages"`
}

func (s *Service) List(ctx context.Context, query string, page int) (List, error) {
	page = max(page, 1)
	items, total, err := s.repo.Articles(ctx, strings.TrimSpace(query), (page-1)*pageSize, pageSize)
	return List{Items: valid.OrEmpty(items), Total: total, Pages: (total + pageSize - 1) / pageSize}, err
}

func (s *Service) Authors(ctx context.Context) ([]Author, error) {
	authors, err := s.repo.ArticleAuthors(ctx)
	return valid.OrEmpty(authors), err
}

// Create заводит пустой черновик по адресу и названию.
func (s *Service) Create(ctx context.Context, path, title string) (Article, error) {
	if !newPath.MatchString(path) {
		return Article{}, valid.FieldError{Field: "path"}
	}
	title, ok := valid.Text(title, 1, 200)
	if !ok {
		return Article{}, valid.FieldError{Field: "title"}
	}
	a := normalize(Article{Path: path, Title: title, Sections: []Section{{Blocks: []Block{{Type: "text"}}}}})
	return a, s.repo.CreateArticle(ctx, a)
}

// Save заменяет урок целиком. Адрес берётся из path и не меняется.
func (s *Service) Save(ctx context.Context, path string, a Article) (Article, error) {
	if _, err := s.repo.Article(ctx, path); err != nil {
		return Article{}, err
	}
	a.Path = path
	a, err := check(a)
	if err != nil {
		return Article{}, err
	}
	if a.AuthorID != "" {
		if _, err := s.repo.ArticleAuthor(ctx, a.AuthorID); errors.Is(err, ErrNotFound) {
			return Article{}, valid.FieldError{Field: "author"}
		} else if err != nil {
			return Article{}, err
		}
	}
	return a, s.repo.SaveArticle(ctx, a)
}

// Prepare чистит перенесённый урок тем же белым списком, что и правки из админки,
// но не отвергает его: источник бывает неаккуратным.
func Prepare(a Article) Article {
	a = normalize(a)
	a.LeadHTML = clean(a.LeadHTML)
	for i := range a.Summary {
		a.Summary[i] = clean(a.Summary[i])
	}
	for _, section := range a.Sections {
		for i := range section.Blocks {
			b := &section.Blocks[i]
			b.HTML, b.CaptionHTML = clean(b.HTML), clean(b.CaptionHTML)
		}
	}
	for _, q := range a.Quiz {
		q.MediaHTML = clean(q.MediaHTML)
		for i := range q.Options {
			q.Options[i].HTML = clean(q.Options[i].HTML)
		}
	}
	return a
}

// check проверяет правки из админки и возвращает урок в том виде, в каком он сохранится.
func check(a Article) (Article, error) {
	fail := func(field string) (Article, error) { return Article{}, valid.FieldError{Field: field} }
	a = Prepare(a)

	var ok bool
	if a.Title, ok = valid.Text(a.Title, 1, 200); !ok {
		return fail("title")
	}
	if len(a.Crumbs) > 4 || len(a.Summary) > 20 || len(a.Sections) > 40 || len(a.Terms) > 60 || len(a.Quiz) > 40 {
		return fail("size")
	}
	if a.Minutes < 0 || a.Minutes > 600 {
		return fail("minutes")
	}

	words := len(strings.Fields(a.Title + " " + tags.ReplaceAllString(a.LeadHTML, " ")))
	for _, section := range a.Sections {
		if utf8.RuneCountInString(section.Title) > 300 {
			return fail("section_title")
		}
		if len(section.Blocks) > 60 {
			return fail("size")
		}
		for _, b := range section.Blocks {
			words += len(strings.Fields(tags.ReplaceAllString(b.HTML, " ")))
			switch b.Type {
			case "text", "heading", "key", "quote":
			case "offer":
				if a.Course == nil {
					return fail("course")
				}
			case "gallery":
				if b.Layout != "single" && b.Layout != "rows" && b.Layout != "strip" {
					return fail("gallery")
				}
				if len(b.Pictures) == 0 || len(b.Pictures) > 40 {
					return fail("gallery")
				}
				for _, p := range b.Pictures {
					if !safeURL(p.Src) {
						return fail("picture")
					}
				}
			default:
				return fail("block")
			}
		}
	}
	if a.Minutes == 0 {
		a.Minutes = max(1, (words+wordsPerMinute/2)/wordsPerMinute)
	}

	seen := map[int]bool{}
	for _, t := range a.Terms {
		if t.ID <= 0 || seen[t.ID] || strings.TrimSpace(t.Name) == "" || strings.TrimSpace(t.Definition) == "" {
			return fail("term")
		}
		seen[t.ID] = true
	}
	for _, q := range a.Quiz {
		if strings.TrimSpace(q.Text) == "" || len(q.Options) < 2 || len(q.Options) > 8 {
			return fail("question")
		}
		if q.Section < 0 || q.Section > len(a.Sections) || (q.Section > 0 && a.Sections[q.Section-1].Title == "") {
			return fail("question_section")
		}
		right := false
		for _, o := range q.Options {
			if strings.TrimSpace(tags.ReplaceAllString(o.HTML, "")) == "" && !strings.Contains(o.HTML, "<img") {
				return fail("question")
			}
			right = right || o.Right
		}
		if !right {
			return fail("question_answer")
		}
	}

	if c := a.Course; c != nil {
		if !safeURL(c.Path) || strings.TrimSpace(c.Title) == "" || c.After < 0 || c.After > len(a.Sections) {
			return fail("course")
		}
	}
	for _, c := range a.Card.Courses {
		if !safeURL(c.Path) || strings.TrimSpace(c.Title) == "" {
			return fail("author_course")
		}
	}
	for _, p := range a.Card.Coauthors {
		if strings.TrimSpace(p.Name) == "" || (p.Photo != "" && !safeURL(p.Photo)) {
			return fail("coauthor")
		}
	}
	return a, nil
}

// normalize заменяет nil на пустые списки: фронт их перебирает без проверок.
func normalize(a Article) Article {
	a.Crumbs, a.Summary = valid.OrEmpty(a.Crumbs), valid.OrEmpty(a.Summary)
	a.Terms, a.Quiz, a.Sections = valid.OrEmpty(a.Terms), valid.OrEmpty(a.Quiz), valid.OrEmpty(a.Sections)
	a.Card.Courses, a.Card.Coauthors = valid.OrEmpty(a.Card.Courses), valid.OrEmpty(a.Card.Coauthors)
	for i := range a.Sections {
		a.Sections[i].Blocks = valid.OrEmpty(a.Sections[i].Blocks)
		for j := range a.Sections[i].Blocks {
			a.Sections[i].Blocks[j].Pictures = valid.OrEmpty(a.Sections[i].Blocks[j].Pictures)
		}
	}
	for i := range a.Quiz {
		a.Quiz[i].Options = valid.OrEmpty(a.Quiz[i].Options)
	}
	return a
}
