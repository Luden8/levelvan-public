package httpapi_test

import (
	"context"
	"strings"
	"testing"

	"levelvan/api/internal/article"
)

const lessonURL = "/api/v1/admin/articles/socrates/intro"

func TestLessonsAreEditedOnlyByAdmins(t *testing.T) {
	h, _, admin := newAdmin(t)
	user := register(t, h, "user@example.com")
	for _, route := range [][2]string{
		{"GET", "/api/v1/admin/articles"},
		{"POST", "/api/v1/admin/articles"},
		{"GET", lessonURL},
		{"PUT", lessonURL},
		{"GET", "/api/v1/admin/article-authors"},
	} {
		call(t, h, route[0], route[1], "", `{}`, 401, nil)
		call(t, h, route[0], route[1], user, `{}`, 403, nil)
	}
	call(t, h, "GET", "/api/v1/admin/articles", admin, "", 200, nil)
}

func TestAdminWritesLesson(t *testing.T) {
	h, _, admin := newAdmin(t)
	const create = `{"path":"socrates/intro","title":"Сократ"}`
	call(t, h, "POST", "/api/v1/admin/articles", admin, create, 201, nil)
	call(t, h, "POST", "/api/v1/admin/articles", admin, create, 409, nil)
	call(t, h, "POST", "/api/v1/admin/articles", admin, `{"path":"../etc","title":"x"}`, 422, nil)

	// Черновик читателю не виден.
	call(t, h, "GET", "/api/v1/articles/socrates/intro", "", "", 404, nil)

	body := `{"title":" Сократ ","published":true,"sections":[{"title":"Кто это","blocks":[
		{"type":"text","html":"<p onclick=\"steal()\">Жил <b>давно</b><script>steal()</script><a href=\"javascript:steal()\">тут</a></p><button type=\"button\" data-video-src=\"javascript:steal()\">▶</button><iframe src=\"https://evil\"></iframe>"}]}],
		"terms":[{"id":1,"name":"Софист","definition":"Учитель спора"}],
		"quiz":[{"section":1,"text":"Когда жил?","options":[{"html":"Давно","right":true,"reply":"Да"},{"html":"<img src=x onerror=steal()>Вчера"}]}]}`
	call(t, h, "PUT", lessonURL, admin, body, 200, nil)

	var page article.Page
	call(t, h, "GET", "/api/v1/articles/socrates/intro", "", "", 200, &page)
	html := page.Lesson.Sections[0].Blocks[0].HTML + page.Lesson.Quiz[0].Options[1].HTML
	for _, bad := range []string{"steal", "script", "iframe", "onerror", "onclick"} {
		if strings.Contains(html, bad) {
			t.Errorf("%q survived: %s", bad, html)
		}
	}
	if !strings.Contains(html, "<b>давно</b>") || page.Lesson.Title != "Сократ" || page.Lesson.Minutes != 1 {
		t.Errorf("lesson = %q, %d min, %s", page.Lesson.Title, page.Lesson.Minutes, html)
	}

	var list article.List
	call(t, h, "GET", "/api/v1/admin/articles?q=СОКРАТ", admin, "", 200, &list)
	if list.Total != 1 || !list.Items[0].Published {
		t.Errorf("list = %+v", list)
	}
	call(t, h, "GET", "/api/v1/admin/articles?q=%25", admin, "", 200, &list)
	if list.Total != 0 {
		t.Errorf("%% matched %d lessons", list.Total)
	}
}

func TestLessonIsChecked(t *testing.T) {
	h, _, admin := newAdmin(t)
	call(t, h, "POST", "/api/v1/admin/articles", admin, `{"path":"socrates/intro","title":"Сократ"}`, 201, nil)
	for name, body := range map[string]string{
		"no title":         `{"title":" "}`,
		"unknown block":    `{"title":"a","sections":[{"blocks":[{"type":"iframe"}]}]}`,
		"script picture":   `{"title":"a","sections":[{"blocks":[{"type":"gallery","layout":"single","pictures":[{"src":"javascript:1"}]}]}]}`,
		"no right answer":  `{"title":"a","quiz":[{"text":"?","options":[{"html":"1"},{"html":"2"}]}]}`,
		"unknown section":  `{"title":"a","quiz":[{"section":3,"text":"?","options":[{"html":"1","right":true},{"html":"2"}]}]}`,
		"repeated term":    `{"title":"a","terms":[{"id":1,"name":"a","definition":"b"},{"id":1,"name":"c","definition":"d"}]}`,
		"script course":    `{"title":"a","course":{"path":"javascript:1","title":"x"}}`,
		"unknown author":   `{"title":"a","authorId":"nobody"}`,
		"offer, no course": `{"title":"a","sections":[{"blocks":[{"type":"offer"}]}]}`,
	} {
		t.Run(name, func(t *testing.T) { call(t, h, "PUT", lessonURL, admin, body, 422, nil) })
	}
	call(t, h, "PUT", "/api/v1/admin/articles/no/such", admin, `{"title":"a"}`, 404, nil)
}

func TestImportKeepsOurEdits(t *testing.T) {
	h, s, admin := newAdmin(t)
	ctx := context.Background()
	theirs := func(title string) []article.Article {
		return []article.Article{
			article.Prepare(article.Article{Path: "a/one", Title: title, Published: true}),
			article.Prepare(article.Article{Path: "a/two", Title: title, Published: true}),
		}
	}
	authors := []article.Author{{ID: "7", Name: "Анна", Linked: true}}
	if n, err := s.ImportArticles(ctx, authors, theirs("первый перенос")); err != nil || n != 2 {
		t.Fatal(n, err)
	}
	call(t, h, "PUT", "/api/v1/admin/articles/a/one", admin, `{"title":"наша правка","published":true,"authorId":"7"}`, 200, nil)
	if n, err := s.ImportArticles(ctx, authors, theirs("второй перенос")); err != nil || n != 1 {
		t.Fatal(n, err)
	}
	var one, two article.Page
	call(t, h, "GET", "/api/v1/articles/a/one", "", "", 200, &one)
	call(t, h, "GET", "/api/v1/articles/a/two", "", "", 200, &two)
	if one.Lesson.Title != "наша правка" || two.Lesson.Title != "второй перенос" || one.Author == nil || one.Author.Name != "Анна" {
		t.Errorf("got %q (%v) and %q", one.Lesson.Title, one.Author, two.Lesson.Title)
	}
}
