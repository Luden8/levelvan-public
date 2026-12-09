package httpapi_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"levelvan/api/internal/account"
	"levelvan/api/internal/article"
	"levelvan/api/internal/catalog"
	"levelvan/api/internal/httpapi"
	"levelvan/api/internal/mailer"
	"levelvan/api/internal/member"
	"levelvan/api/internal/memstore"
	"levelvan/api/internal/page"
	"levelvan/api/internal/pgstore"
	"levelvan/api/internal/seed"
	"levelvan/api/internal/shop"
)

var now = time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)

func newHandler(t *testing.T) http.Handler {
	t.Helper()
	return handlerFor(newStore(t))
}

const webhookSecret = "test-secret"

func handlerFor(store store) http.Handler {
	clock := func() time.Time { return now }
	courses := catalog.NewService(store, clock)
	mail := mailer.NewService(store, clock, "http://site.test")
	accounts := account.NewService(store, clock, 1000) // мало итераций ради скорости тестов
	accounts.Notify = mail
	shopping := shop.NewService(store, courses, clock)
	shopping.Notify = mail
	return httpapi.New(httpapi.Deps{
		Catalog:       courses,
		Account:       accounts,
		Shop:          shopping,
		Articles:      article.NewService(store),
		Member:        member.NewService(store, courses, shopping, clock),
		Mail:          mail,
		Pages:         page.NewService(store, store, clock),
		StubPayments:  true,
		WebhookSecret: webhookSecret,
	})
}

func demo(t *testing.T) seed.Data {
	t.Helper()
	data, err := seed.Demo(now)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

type store interface {
	catalog.Repository
	account.Repository
	shop.Repository
	article.Repository
	member.Repository
	mailer.Repository
	page.Repository
}

// newStore даёт каждому тесту пустое хранилище. На Postgres это отдельная схема.
func newStore(t *testing.T) store {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		return memstore.New(demo(t))
	}

	ctx := context.Background()
	schema := "test_" + strings.ToLower(account.NewID())
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := admin.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error(err)
		}
		admin.Close(ctx)
	})

	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	pg, err := pgstore.Open(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pg.Close) // выполнится раньше удаления схемы
	if _, err := pg.SeedIfEmpty(ctx, demo(t)); err != nil {
		t.Fatal(err)
	}
	return pg
}

func do(t *testing.T, h http.Handler, method, url, body string, wantStatus int, out any) {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, url, strings.NewReader(body)))
	if rec.Code != wantStatus {
		t.Fatalf("%s %s: status %d, want %d; body %s", method, url, rec.Code, wantStatus, rec.Body)
	}
	if out != nil {
		if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
			t.Fatalf("%s %s: %v", method, url, err)
		}
	}
}

func TestPagesAreBuiltFromBelts(t *testing.T) {
	h := newHandler(t)
	var home catalog.Home
	do(t, h, "GET", "/api/v1/home", "", 200, &home)
	if len(home.Belts) != 2 || home.Belts[0].Title != "Скоро старт" || home.Belts[1].Category == nil || home.Belts[1].Category.Slug != "art" {
		t.Fatalf("home belts = %+v", home.Belts)
	}
	for _, c := range home.Belts[0].Courses {
		if c.Status != catalog.StatusUpcoming || c.Path != "/courses/"+c.Slug {
			t.Errorf("%s: status %s, path %s", c.Slug, c.Status, c.Path)
		}
	}
	// Порядок в подборке задаёт тот, кто её составил.
	var art catalog.CategoryPage
	do(t, h, "GET", "/api/v1/categories/art", "", 200, &art)
	var slugs []string
	for _, c := range art.Belts[0].Courses {
		slugs = append(slugs, c.Slug)
	}
	if !slices.Equal(slugs, []string{"great-artists", "russian-icon", "modern-style"}) {
		t.Errorf("art belt = %v", slugs)
	}
	var all struct{ Belts []catalog.BeltView }
	do(t, h, "GET", "/api/v1/catalog", "", 200, &all)
	if len(all.Belts) != 1 || len(all.Belts[0].Courses) == 0 {
		t.Errorf("catalog belts = %+v", all.Belts)
	}
	do(t, h, "GET", "/api/v1/categories/nope", "", 404, nil)
}

func TestCoursesFilterAndPaging(t *testing.T) {
	h := newHandler(t)
	var page catalog.Page
	do(t, h, "GET", "/api/v1/courses?category=art", "", 200, &page)
	if page.Total == 0 {
		t.Fatal("no art courses")
	}
	for _, c := range page.Items {
		if c.Category.Slug != "art" {
			t.Errorf("%s has category %s", c.Slug, c.Category.Slug)
		}
	}

	do(t, h, "GET", "/api/v1/courses?q=%D0%98%D0%9A%D0%9E%D0%9D%D0%90", "", 200, &page) // «ИКОНА»
	if page.Total != 1 || page.Items[0].Slug != "russian-icon" {
		t.Errorf("search = %+v", page)
	}

	do(t, h, "GET", "/api/v1/courses?limit=2&offset=1000", "", 200, &page)
	if len(page.Items) != 0 || page.Total == 0 {
		t.Errorf("offset past end: %d items, total %d", len(page.Items), page.Total)
	}

	do(t, h, "GET", "/api/v1/courses?status=nope", "", 400, nil)
	do(t, h, "GET", "/api/v1/courses?limit=-1", "", 400, nil)
}

func TestCourseDetail(t *testing.T) {
	h := newHandler(t)
	var c catalog.CourseDetail
	do(t, h, "GET", "/api/v1/courses/great-artists", "", 200, &c)
	// 7200 ₽ со скидкой 35% = 4680 ₽.
	want := catalog.Price{Amount: 468000, BaseAmount: 720000, DiscountPercent: 35}
	if c.Price != want || c.Tariffs[0].Price != want {
		t.Errorf("price = %+v, tariff = %+v, want %+v", c.Price, c.Tariffs[0].Price, want)
	}
	if c.Lecturer == nil || c.Lecturer.Name == "" || len(c.Lessons) != 6 || len(c.Related) != 3 {
		t.Errorf("incomplete detail: lecturer %v, lessons %d, related %d", c.Lecturer, len(c.Lessons), len(c.Related))
	}
	do(t, h, "GET", "/api/v1/courses/missing", "", 404, nil)
}

// Фронт перебирает списки без проверок, поэтому null вместо [] сломает страницу.
func TestEveryCourseHasArraysNotNull(t *testing.T) {
	h := newHandler(t)
	var page catalog.Page
	do(t, h, "GET", "/api/v1/courses", "", 200, &page)
	for _, card := range page.Items {
		var raw map[string]any
		do(t, h, "GET", "/api/v1/courses/"+card.Slug, "", 200, &raw)
		for _, key := range []string{"lessons", "blocks", "tariffs", "reviews", "faq", "related"} {
			if _, ok := raw[key].([]any); !ok {
				t.Errorf("%s: %s is not an array", card.Slug, key)
			}
		}
	}
}

func TestSubscribe(t *testing.T) {
	h := newHandler(t)
	do(t, h, "POST", "/api/v1/subscriptions", `{"email":"reader@example.com"}`, 201, nil)
	do(t, h, "POST", "/api/v1/subscriptions", `{"email":" Reader@Example.com "}`, 200, nil)
	for _, bad := range []string{"", "nope", "a@b", "Name <a@example.com>"} {
		body, _ := json.Marshal(map[string]string{"email": bad})
		do(t, h, "POST", "/api/v1/subscriptions", string(body), 422, nil)
	}
	do(t, h, "POST", "/api/v1/subscriptions", `not json`, 400, nil)
	do(t, h, "POST", "/api/v1/subscriptions", `{"email":"`+strings.Repeat("a", 5000)+`"}`, 400, nil)
}

func TestLecturersAndSchedule(t *testing.T) {
	h := newHandler(t)
	var list struct{ Items []catalog.Lecturer }
	do(t, h, "GET", "/api/v1/lecturers", "", 200, &list)
	if len(list.Items) != 5 || list.Items[0].ID != "orlova" {
		t.Errorf("listed lecturers = %d", len(list.Items))
	}

	var page catalog.LecturerPage
	do(t, h, "GET", "/api/v1/lecturers/orlova", "", 200, &page)
	if page.Quote == "" || page.About == "" || len(page.Courses) == 0 {
		t.Errorf("profile: quote %q, courses %d", page.Quote, len(page.Courses))
	}
	do(t, h, "GET", "/api/v1/lecturers/nobody", "", 404, nil)

	// Прошедшие занятия не показываются, остальные идут по времени.
	var events struct{ Items []catalog.EventView }
	do(t, h, "GET", "/api/v1/events", "", 200, &events)
	if len(events.Items) != 2 || events.Items[0].ID != 2 || events.Items[1].Category.Name != "Искусство" {
		t.Errorf("events = %+v", events.Items)
	}
}
