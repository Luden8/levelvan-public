package httpapi_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"

	"levelvan/api/internal/catalog"
	"levelvan/api/internal/httpapi"
	"levelvan/api/internal/mailer"
	"levelvan/api/internal/member"
	"levelvan/api/internal/shop"
)

func buy(t *testing.T, h http.Handler, token, cartID string) shop.Order {
	t.Helper()
	var order shop.Order
	call(t, h, "POST", "/api/v1/orders", token, `{"cartId":"`+cartID+`"}`, 201, &order)
	pay(t, h, token, order.ID, 200)
	call(t, h, "GET", "/api/v1/orders/"+order.ID, token, "", 200, &order)
	return order
}

func pay(t *testing.T, h http.Handler, token, orderID string, want int) {
	t.Helper()
	call(t, h, "POST", "/api/v1/orders/"+orderID+"/stub-payment", token, `{"method":"card_ru","outcome":"success"}`, want, nil)
}

func rewards(t *testing.T, h http.Handler, token string) (out shop.Rewards) {
	t.Helper()
	call(t, h, "GET", "/api/v1/me/rewards", token, "", 200, &out)
	return out
}

func cartOf(t *testing.T, h http.Handler, token, id string) (out shop.CartView) {
	t.Helper()
	call(t, h, "GET", "/api/v1/carts/"+id, token, "", 200, &out)
	return out
}

func TestPromocodeReplacesSale(t *testing.T) {
	h, _, admin := newAdmin(t)
	token := register(t, h, "a@example.com")
	call(t, h, "PUT", "/api/v1/admin/promocodes", admin, `{"code":"big","kind":"percent","value":60,"maxUses":1,"active":true}`, 204, nil)
	call(t, h, "PUT", "/api/v1/admin/promocodes", admin, `{"code":"bad","kind":"percent","value":100}`, 422, nil)
	call(t, h, "PUT", "/api/v1/admin/promocodes", token, `{"code":"mine","kind":"percent","value":99,"active":true}`, 403, nil)

	id := newCart(t, h, "great-artists", "silk-road")
	url := "/api/v1/carts/" + id + "/promocode"
	var cart shop.CartView
	call(t, h, "PUT", url, token, `{"code":"BIG"}`, 200, &cart)
	// 60% от цены без скидки вместо 35% акции.
	if cart.PromoDiscount != 864_000 || cart.SaleDiscount != 0 || cart.Total != 576_000 {
		t.Fatalf("totals: %+v", cart)
	}
	buy(t, h, token, id)

	// Лимит исчерпан, а приветственный код — только на первый заказ.
	again := "/api/v1/carts/" + newCart(t, h, "modern-style") + "/promocode"
	call(t, h, "PUT", again, token, `{"code":"BIG"}`, 422, nil)
	body := call(t, h, "PUT", again, token, `{"code":"WELCOME"}`, 422, nil)
	if !strings.Contains(body, "promo_first_order") {
		t.Errorf("body = %s", body)
	}
	call(t, h, "PUT", "/api/v1/admin/promocodes", admin, `{"code":"MINUS10","kind":"percent","value":10,"active":false}`, 204, nil)
	call(t, h, "PUT", again, token, `{"code":"MINUS10"}`, 422, nil)
}

func TestLoyaltyGrowsWithPurchases(t *testing.T) {
	h := newHandler(t)
	token := register(t, h, "a@example.com")
	if r := rewards(t, h, token); r.Percent != 0 || r.NextPercent != 2 {
		t.Fatalf("newcomer: %+v", r)
	}
	first := buy(t, h, token, newCart(t, h, "great-artists", "silk-road"))
	if first.LoyaltyDiscount != 0 {
		t.Errorf("the first purchase has no loyalty discount: %+v", first)
	}
	// Куплено на 9360 ₽: это ступень 4%.
	r := rewards(t, h, token)
	if r.Percent != 4 || r.Spent != 936_000 || r.NextPercent != 5 || r.Remaining != 1_200_100-936_000 {
		t.Fatalf("rewards: %+v", r)
	}
	id := newCart(t, h, "russian-icon")
	cart := cartOf(t, h, token, id)
	// Личная скидка считается от цены без скидки и добавляется к акции.
	if want := cart.Subtotal * 4 / 100; cart.LoyaltyDiscount != want-want%100 || cart.Total != cart.Subtotal-cart.SaleDiscount-cart.LoyaltyDiscount {
		t.Errorf("cart: %+v", cart)
	}
}

func TestFriendLink(t *testing.T) {
	h, s, admin := newAdmin(t)
	inviter := register(t, h, "inviter@example.com")
	friend := register(t, h, "friend@example.com")
	code := rewards(t, h, inviter).FriendCode
	if code == "" || rewards(t, h, inviter).FriendCode != code {
		t.Fatal("the code must be stable")
	}

	own := newCart(t, h, "great-artists")
	var cart shop.CartView
	call(t, h, "PUT", "/api/v1/carts/"+own+"/friend", inviter, `{"code":"`+code+`"}`, 200, &cart)
	if cart.FriendDiscount != 0 {
		t.Errorf("own link: %+v", cart)
	}

	id := newCart(t, h, "great-artists")
	call(t, h, "PUT", "/api/v1/carts/"+id+"/friend", friend, `{"code":"`+strings.ToLower(code)+`"}`, 200, &cart)
	if cart.FriendDiscount != 70_000 || cart.Total != 468_000-70_000 {
		t.Fatalf("friend: %+v", cart)
	}
	order := buy(t, h, friend, id)
	if got := rewards(t, h, inviter).Bonus; got != 70_000 {
		t.Fatalf("bonus = %d", got)
	}
	mails, err := s.Mails(context.Background(), 10)
	if err != nil || !slices.ContainsFunc(mails, func(m mailer.Mail) bool { return m.To == "inviter@example.com" && strings.Contains(m.Body, "700 ₽") }) {
		t.Errorf("no bonus mail: %v %v", mails, err)
	}

	// Два заказа на одни и те же бонусы: оплатить можно только один.
	var one, two shop.Order
	call(t, h, "POST", "/api/v1/orders", inviter, `{"cartId":"`+newCart(t, h, "silk-road")+`"}`, 201, &one)
	call(t, h, "POST", "/api/v1/orders", inviter, `{"cartId":"`+newCart(t, h, "russian-icon")+`"}`, 201, &two)
	if one.BonusSpent != 70_000 || two.BonusSpent != 70_000 {
		t.Fatalf("spent: %+v %+v", one, two)
	}
	pay(t, h, inviter, one.ID, 200)
	pay(t, h, inviter, two.ID, 409)
	if got := rewards(t, h, inviter).Bonus; got != 0 {
		t.Errorf("bonus after spending = %d", got)
	}

	// Возврат заказа друга забирает и бонус пригласившего.
	call(t, h, "POST", "/api/v1/admin/orders/"+order.ID+"/refund", admin, "", 200, nil)
	entries := rewards(t, h, inviter).History
	var sum int64
	for _, e := range entries {
		sum += e.Amount
	}
	if sum != -70_000 || rewards(t, h, inviter).Bonus != 0 {
		t.Errorf("history: %+v", entries)
	}
}

func TestRefundClosesAccess(t *testing.T) {
	h, _, admin := newAdmin(t)
	token := register(t, h, "a@example.com")
	order := buy(t, h, token, newCart(t, h, "modern-style"))
	url := "/api/v1/admin/orders/" + order.ID + "/refund"

	call(t, h, "POST", url, token, "", 403, nil)
	var refunded shop.Order
	call(t, h, "POST", url, admin, "", 200, &refunded)
	call(t, h, "POST", url, admin, "", 200, nil)
	if refunded.Status != shop.OrderRefunded || refunded.RefundedAt == nil {
		t.Errorf("order: %+v", refunded)
	}
	call(t, h, "GET", "/api/v1/me/courses/modern-style", token, "", 404, nil)
	if r := rewards(t, h, token); r.Spent != 0 || r.Percent != 0 {
		t.Errorf("loyalty after refund: %+v", r)
	}
	// Возвращённое можно купить снова.
	buy(t, h, token, newCart(t, h, "modern-style"))

	var pending shop.Order
	call(t, h, "POST", "/api/v1/orders", token, `{"cartId":"`+newCart(t, h, "silk-road")+`"}`, 201, &pending)
	call(t, h, "POST", "/api/v1/admin/orders/"+pending.ID+"/refund", admin, "", 409, nil)
	var list shop.OrderList
	call(t, h, "GET", "/api/v1/admin/orders?q=A@EXAMPLE", admin, "", 200, &list)
	if list.Total != 3 || list.Items[0].Email != "a@example.com" {
		t.Errorf("orders: %+v", list)
	}
}

func TestPaymentWebhook(t *testing.T) {
	h := newHandler(t)
	token := register(t, h, "a@example.com")
	var order shop.Order
	call(t, h, "POST", "/api/v1/orders", token, `{"cartId":"`+newCart(t, h, "modern-style")+`"}`, 201, &order)

	send := func(body, signature string, want int) {
		t.Helper()
		req := httptest.NewRequest("POST", "/api/v1/payments/webhook", strings.NewReader(body))
		req.Header.Set("X-Signature", signature)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Fatalf("webhook %s: %d, want %d: %s", body, rec.Code, want, rec.Body)
		}
	}
	signed := func(body string, want int) {
		t.Helper()
		send(body, httpapi.Sign(webhookSecret, []byte(body)), want)
	}
	event := func(status string, amount int64) string {
		return `{"orderId":"` + order.ID + `","status":"` + status + `","method":"card_ru","amount":` + itoa(amount) + `}`
	}

	send(event("succeeded", order.Total), "", 401)
	send(event("succeeded", order.Total), httpapi.Sign("other", []byte(event("succeeded", order.Total))), 401)
	signed(event("succeeded", order.Total-100), 422)
	call(t, h, "GET", "/api/v1/me/courses/modern-style", token, "", 404, nil)
	signed(event("succeeded", order.Total), 200)
	signed(event("succeeded", order.Total), 200)
	call(t, h, "GET", "/api/v1/me/courses/modern-style", token, "", 200, nil)
	signed(event("refunded", order.Total), 200)
	call(t, h, "GET", "/api/v1/me/courses/modern-style", token, "", 404, nil)
	// Запоздавшее уведомление об оплате не возвращает доступ.
	signed(event("succeeded", order.Total), 200)
	call(t, h, "GET", "/api/v1/me/courses/modern-style", token, "", 404, nil)
}

func TestTariffUpgrade(t *testing.T) {
	h, _, admin := newAdmin(t)
	token := register(t, h, "a@example.com")
	first := buy(t, h, token, newCart(t, h, "great-artists"))
	const url = "/api/v1/me/courses/great-artists/upgrades"
	var options struct{ Items []catalog.TariffView }
	call(t, h, "GET", url, token, "", 200, &options)
	if len(options.Items) == 0 || options.Items[0].Price.Amount <= 0 {
		t.Fatalf("options: %+v", options.Items)
	}
	to := options.Items[0]
	call(t, h, "POST", url, token, `{"tariffCode":"base"}`, 422, nil)
	var order shop.Order
	call(t, h, "POST", url, token, `{"tariffCode":"`+to.Code+`"}`, 201, &order)
	if order.Total != to.Price.Amount || order.Lines[0].PreviousTariff != "base" {
		t.Fatalf("order: %+v", order)
	}
	pay(t, h, token, order.ID, 200)
	tariff := func() string {
		var mine shop.MyCourseDetail
		call(t, h, "GET", "/api/v1/me/courses/great-artists", token, "", 200, &mine)
		return mine.TariffName
	}
	if tariff() != to.Name {
		t.Fatalf("tariff = %s, want %s", tariff(), to.Name)
	}
	// Сначала возвращают доплату, потом саму покупку.
	call(t, h, "POST", "/api/v1/admin/orders/"+first.ID+"/refund", admin, "", 409, nil)
	call(t, h, "POST", "/api/v1/admin/orders/"+order.ID+"/refund", admin, "", 200, nil)
	if tariff() == to.Name {
		t.Error("tariff was not reverted")
	}
	call(t, h, "POST", "/api/v1/admin/orders/"+first.ID+"/refund", admin, "", 200, nil)
}

func TestPasswordReset(t *testing.T) {
	h, s, _ := newAdmin(t)
	old := register(t, h, "a@example.com")
	reset := regexp.MustCompile(`http://site\.test/password/reset\?token=(\S+)`)
	token := func() (found []string) {
		mails, err := s.Mails(context.Background(), 20)
		if err != nil {
			t.Fatal(err)
		}
		for _, m := range mails {
			if match := reset.FindStringSubmatch(m.Body); match != nil {
				value, _ := url.QueryUnescape(match[1])
				found = append(found, value)
			}
		}
		return found
	}
	call(t, h, "POST", "/api/v1/auth/password/forgot", "", `{"email":"nobody@example.com"}`, 202, nil)
	if len(token()) != 0 {
		t.Fatal("a mail was sent for an unknown address")
	}
	call(t, h, "POST", "/api/v1/auth/password/forgot", "", `{"email":"A@Example.com"}`, 202, nil)
	link := token()[0]
	// Администратор видит письмо, но не саму ссылку.
	var out struct{ Token string }
	call(t, h, "POST", "/api/v1/auth/login", "", `{"email":"boss@example.com","password":"correct horse"}`, 200, &out)
	if shown := call(t, h, "GET", "/api/v1/admin/mails", out.Token, "", 200, nil); strings.Contains(shown, link) || !strings.Contains(shown, "token=скрыт") {
		t.Errorf("reset link is visible to admins: %s", shown)
	}

	body := func(token, password string) string { return `{"token":"` + token + `","password":"` + password + `"}` }
	call(t, h, "POST", "/api/v1/auth/password/reset", "", body(link, "short"), 422, nil)
	call(t, h, "POST", "/api/v1/auth/password/reset", "", body("wrong", "new password 1"), 422, nil)
	call(t, h, "POST", "/api/v1/auth/password/reset", "", body(link, "new password 1"), 204, nil)
	call(t, h, "POST", "/api/v1/auth/password/reset", "", body(link, "new password 2"), 422, nil)
	call(t, h, "GET", "/api/v1/me", old, "", 401, nil)
	call(t, h, "POST", "/api/v1/auth/login", "", `{"email":"a@example.com","password":"correct horse"}`, 401, nil)
	call(t, h, "POST", "/api/v1/auth/login", "", `{"email":"a@example.com","password":"new password 1"}`, 200, nil)
}

func TestFavoritesAndRecommendations(t *testing.T) {
	h := newHandler(t)
	token := register(t, h, "a@example.com")
	call(t, h, "PUT", "/api/v1/me/favorites/silk-road", "", "", 401, nil)
	call(t, h, "PUT", "/api/v1/me/favorites/no-such", token, "", 404, nil)
	call(t, h, "PUT", "/api/v1/me/favorites/silk-road", token, "", 204, nil)
	call(t, h, "PUT", "/api/v1/me/favorites/silk-road", token, "", 204, nil)
	var favorites member.Favorites
	call(t, h, "GET", "/api/v1/me/favorites", token, "", 200, &favorites)
	if len(favorites.Items) != 1 || favorites.Slugs[0] != "silk-road" {
		t.Fatalf("favorites: %+v", favorites)
	}

	var rec struct{ Items []catalog.CourseCard }
	call(t, h, "GET", "/api/v1/me/recommendations", token, "", 200, &rec)
	if len(rec.Items) == 0 || rec.Items[0].Category.Slug != "history" {
		t.Errorf("the favourite topic goes first: %+v", rec.Items)
	}
	buy(t, h, token, newCart(t, h, "great-artists"))
	call(t, h, "GET", "/api/v1/me/recommendations", token, "", 200, &rec)
	if slices.ContainsFunc(rec.Items, func(c catalog.CourseCard) bool { return c.Slug == "great-artists" }) {
		t.Error("a bought course is recommended")
	}
	call(t, h, "DELETE", "/api/v1/me/favorites/silk-road", token, "", 204, nil)
	call(t, h, "GET", "/api/v1/me/favorites", token, "", 200, &favorites)
	if len(favorites.Items) != 0 {
		t.Errorf("favorites: %+v", favorites)
	}
}

func TestReviews(t *testing.T) {
	h, _, admin := newAdmin(t)
	token := register(t, h, "a@example.com")
	review := func(subject string, rating int, text string, private bool, want int) {
		t.Helper()
		body := `{"subject":"` + subject + `","rating":` + itoa(int64(rating)) + `,"text":"` + text + `","private":` + map[bool]string{true: "true", false: "false"}[private] + `}`
		call(t, h, "PUT", "/api/v1/me/reviews", token, body, want, nil)
	}
	review("course:great-artists", 5, "Отлично", false, 403)
	buy(t, h, token, newCart(t, h, "great-artists"))
	review("course:great-artists", 6, "Отлично", false, 422)
	review("course:great-artists", 5, strings.Repeat("я", 3000), false, 204)
	review("course:great-artists", 4, "Хорошо", false, 204) // заменяет прежний
	review("edu:impressionism", 2, "Не понравилось", true, 204)
	review("edu:nothing", 5, "x", false, 404)

	var queue struct{ Items []member.Review }
	call(t, h, "GET", "/api/v1/admin/reviews?status=new", admin, "", 200, &queue)
	if len(queue.Items) != 2 {
		t.Fatalf("queue: %+v", queue.Items)
	}
	var published struct{ Items []member.Review }
	call(t, h, "GET", "/api/v1/reviews?subject=course:great-artists", "", "", 200, &published)
	if len(published.Items) != 0 {
		t.Fatal("unchecked reviews are public")
	}
	for _, r := range queue.Items {
		want := 204
		if r.Private {
			want = 422
		}
		call(t, h, "PUT", "/api/v1/admin/reviews/"+r.ID, admin, `{"status":"published"}`, want, nil)
	}
	body := call(t, h, "GET", "/api/v1/reviews?subject=course:great-artists", "", "", 200, &published)
	if len(published.Items) != 1 || published.Items[0].Author != "Тест" || strings.Contains(body, "@") {
		t.Errorf("published: %s", body)
	}
	var course catalog.CourseDetail
	call(t, h, "GET", "/api/v1/courses/great-artists", "", "", 200, &course)
	if len(course.Reviews) == 0 || course.Reviews[0].Text != "Хорошо" || course.Reviews[0].Stars != 4 {
		t.Errorf("course reviews: %+v", course.Reviews)
	}
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }

// Без отзывов страница курса получает пустой список: на null фронт падал.
func TestCourseWithoutReviews(t *testing.T) {
	s := newStore(t)
	h := handlerFor(s)
	var page catalog.Page
	call(t, h, "GET", "/api/v1/courses", "", "", 200, &page)
	for _, c := range page.Items {
		body := call(t, h, "GET", "/api/v1/courses/"+c.Slug, "", "", 200, nil)
		if strings.Contains(body, `"reviews":null`) {
			t.Fatalf("%s: reviews is null", c.Slug)
		}
	}
}
