package httpapi_test

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"

	"levelvan/api/internal/catalog"
	"levelvan/api/internal/shop"
)

func newAdmin(t *testing.T) (http.Handler, store, string) {
	t.Helper()
	s := newStore(t)
	h := handlerFor(s)
	token := register(t, h, "boss@example.com")
	if err := s.SetAdmin(context.Background(), "boss@example.com", true); err != nil {
		t.Fatal(err)
	}
	return h, s, token
}

func TestAdminIsClosedToOthers(t *testing.T) {
	h, s, admin := newAdmin(t)
	user := register(t, h, "user@example.com")
	for _, route := range [][2]string{
		{"GET", "/api/v1/admin/courses/great-artists"},
		{"PUT", "/api/v1/admin/courses/great-artists"},
		{"PUT", "/api/v1/admin/promo"},
		{"GET", "/api/v1/admin/belts/home"},
		{"PUT", "/api/v1/admin/belts/home"},
	} {
		call(t, h, route[0], route[1], "", `{}`, 401, nil)
		call(t, h, route[0], route[1], user, `{}`, 403, nil)
	}
	// Права проверяются на каждый запрос: отзыв действует на открытую сессию.
	call(t, h, "GET", "/api/v1/admin/belts/home", admin, "", 200, nil)
	if err := s.SetAdmin(context.Background(), "boss@example.com", false); err != nil {
		t.Fatal(err)
	}
	call(t, h, "GET", "/api/v1/admin/belts/home", admin, "", 403, nil)

	// Назначить себя администратором при регистрации нельзя.
	body := strings.Replace(registration("sneaky@example.com"), `{`, `{"admin":true,`, 1)
	var out struct{ Token string }
	call(t, h, "POST", "/api/v1/auth/register", "", body, 201, &out)
	call(t, h, "GET", "/api/v1/admin/belts/home", out.Token, "", 403, nil)
}

func TestAdminEditsCourse(t *testing.T) {
	h, s, admin := newAdmin(t)

	// Как у перенесённых курсов: цена карточки задана явно и равна первому тарифу.
	course, err := s.Course(context.Background(), "great-artists")
	if err != nil {
		t.Fatal(err)
	}
	course.BaseKopecks = course.Tariffs[0].BaseKopecks
	if err := s.SaveCourse(context.Background(), course); err != nil {
		t.Fatal(err)
	}

	const url = "/api/v1/admin/courses/great-artists"
	var form catalog.CourseForm
	call(t, h, "GET", url, admin, "", 200, &form)
	if form.CardTariff != "base" || len(form.Tariffs) != 2 {
		t.Fatalf("form %+v", form)
	}

	cart := newCart(t, h, "great-artists")
	edit := `{"title":"  Новое название ","subtitle":"","startsAt":"2027-03-01T16:00:00Z","tariffs":[
		{"code":"plus","name":"С куратором","features":["Чат",""],"baseKopecks":2000000,"popular":true},
		{"code":"base","name":"Лекции","features":[],"baseKopecks":1000000,"popular":false}]}`
	call(t, h, "PUT", url, admin, edit, 200, &form)
	if form.Tariffs[0].Code != "base" || !slices.Equal(form.Tariffs[1].Features, []string{"Чат"}) {
		t.Fatalf("tariff order or features: %+v", form.Tariffs)
	}

	var page catalog.CourseDetail
	call(t, h, "GET", "/api/v1/courses/great-artists", "", "", 200, &page)
	if page.Title != "Новое название" || page.Status != catalog.StatusUpcoming || page.Price.BaseAmount != 1000000 || page.TariffCode != "base" {
		t.Fatalf("public page %+v", page.CourseCard)
	}
	var view shop.CartView
	call(t, h, "GET", "/api/v1/carts/"+cart, "", "", 200, &view)
	if len(view.Items) != 1 || view.Subtotal != 1000000 {
		t.Fatalf("cart after price change: %+v", view)
	}

	for field, bad := range map[string]string{
		"title":   strings.Replace(edit, "  Новое название ", "   ", 1),
		"price":   strings.Replace(edit, "1000000", "50", 1),
		"tariffs": strings.Replace(edit, `"code":"plus"`, `"code":"other"`, 1),
	} {
		var failure struct {
			Error struct{ Code string }
		}
		call(t, h, "PUT", url, admin, bad, 422, &failure)
		if failure.Error.Code != "invalid_"+field {
			t.Errorf("%s: code %q", field, failure.Error.Code)
		}
	}
	call(t, h, "PUT", "/api/v1/admin/courses/nope", admin, edit, 404, nil)
}

func TestAdminEditsPromo(t *testing.T) {
	h, _, admin := newAdmin(t)
	const url = "/api/v1/admin/promo"

	// Присланная скидка не берётся: она всегда равна первой ступени.
	call(t, h, "PUT", url, admin, `{"title":"Весна","subtitle":"","discountPercent":90,"tiers":[10,20,30]}`, 200, nil)
	var promo catalog.Promo
	call(t, h, "GET", "/api/v1/promo", "", "", 200, &promo)
	if promo.Title != "Весна" || promo.DiscountPercent != 10 || !slices.Equal(promo.Tiers, []int{10, 20, 30}) {
		t.Fatalf("promo %+v", promo)
	}

	for _, bad := range []string{
		`{"title":"x","tiers":[30,20,10]}`,
		`{"title":"x","tiers":[10,20]}`,
		`{"title":"x","tiers":[10,20,100]}`,
		`{"title":"","tiers":[10,20,30]}`,
	} {
		call(t, h, "PUT", url, admin, bad, 422, nil)
	}

	call(t, h, "PUT", url, admin, `{"title":"","subtitle":"","tiers":[]}`, 200, nil)
	var page catalog.CourseDetail
	call(t, h, "GET", "/api/v1/courses/great-artists", "", "", 200, &page)
	if page.Price.Amount != page.Price.BaseAmount {
		t.Fatalf("discount stays after the sale is off: %+v", page.Price)
	}
}

func TestAdminEditsBelts(t *testing.T) {
	h, _, admin := newAdmin(t)
	type belts struct{ Belts []catalog.BeltForm }
	titles := func(page string) []string {
		var out belts
		call(t, h, "GET", "/api/v1/admin/belts/"+page, admin, "", 200, &out)
		var names []string
		for _, b := range out.Belts {
			names = append(names, b.Title)
		}
		return names
	}
	catalogBefore := titles("catalog")

	body := `{"belts":[{"title":"Вторая","items":["pirates","great-artists"]},{"title":"Пустая","items":[]}]}`
	call(t, h, "PUT", "/api/v1/admin/belts/home", admin, body, 204, nil)
	call(t, h, "PUT", "/api/v1/admin/belts/home", admin, body, 204, nil)
	if got := titles("home"); !slices.Equal(got, []string{"Вторая", "Пустая"}) {
		t.Fatalf("home belts %v", got)
	}
	if got := titles("catalog"); !slices.Equal(got, catalogBefore) {
		t.Fatalf("other page changed: %v", got)
	}

	var home catalog.Home
	call(t, h, "GET", "/api/v1/home", "", "", 200, &home)
	if len(home.Belts) != 1 || len(home.Belts[0].Courses) != 2 || home.Belts[0].Courses[0].Slug != "pirates" {
		t.Fatalf("public home %+v", home.Belts)
	}

	for _, bad := range []string{
		`{"belts":[{"title":"x","items":["nope"]}]}`,
		`{"belts":[{"title":"x","items":["pirates","pirates"]}]}`,
		`{"belts":[{"title":"","items":[]}]}`,
		`{"belts":[{"title":"x","category":"nope","items":[]}]}`,
		`{"belts":[{"title":"x","items":[]},{"title":"x","items":[]}]}`,
		`{"belts":[{"title":"x","category":"art","items":[]},{"title":"y","category":"art","items":[]}]}`,
		`{"belts":[{"title":"x","group":"courses","items":[]}]}`,
	} {
		call(t, h, "PUT", "/api/v1/admin/belts/home", admin, bad, 422, nil)
	}
	call(t, h, "PUT", "/api/v1/admin/belts/home", admin, `{}`, 400, nil)
	call(t, h, "PUT", "/api/v1/admin/belts/category:nope", admin, body, 404, nil)
	// На странице темы подборка без раздела не показалась бы.
	call(t, h, "PUT", "/api/v1/admin/belts/category:art", admin, body, 422, nil)
	call(t, h, "PUT", "/api/v1/admin/belts/category:art", admin, `{"belts":[{"title":"x","group":"courses","items":["pirates"]}]}`, 204, nil)
	if got := titles("home"); len(got) != 2 {
		t.Fatalf("rejected saves changed the page: %v", got)
	}

	call(t, h, "PUT", "/api/v1/admin/belts/home", admin, `{"belts":[]}`, 204, nil)
	if got := titles("home"); len(got) != 0 {
		t.Fatalf("page is not emptied: %v", got)
	}
}
