package httpapi_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"

	"levelvan/api/internal/shop"
)

func call(t *testing.T, h http.Handler, method, url, token, body string, wantStatus int, out any) string {
	t.Helper()
	req := httptest.NewRequest(method, url, strings.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != wantStatus {
		t.Fatalf("%s %s: status %d, want %d; body %s", method, url, rec.Code, wantStatus, rec.Body)
	}
	if out != nil {
		if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
			t.Fatalf("%s %s: %v", method, url, err)
		}
	}
	return rec.Body.String()
}

func registration(email string) string {
	return `{"name":"Тест Тестов","email":"` + email + `","password":"correct horse","acceptTerms":true,"acceptDataProcessing":true}`
}

func register(t *testing.T, h http.Handler, email string) string {
	t.Helper()
	var out struct{ Token string }
	body := call(t, h, "POST", "/api/v1/auth/register", "", registration(email), 201, &out)
	if strings.Contains(strings.ToLower(body), "password") {
		t.Fatalf("registration response leaks password data: %s", body)
	}
	return out.Token
}

func newCart(t *testing.T, h http.Handler, slugs ...string) string {
	t.Helper()
	var cart shop.CartView
	call(t, h, "POST", "/api/v1/carts", "", "", 201, &cart)
	for _, slug := range slugs {
		call(t, h, "POST", "/api/v1/carts/"+cart.ID+"/items", "", `{"courseSlug":"`+slug+`","tariffCode":"base"}`, 200, nil)
	}
	return cart.ID
}

func TestAuth(t *testing.T) {
	h := newHandler(t)
	token := register(t, h, "a@example.com")
	call(t, h, "GET", "/api/v1/me", token, "", 200, nil)
	call(t, h, "GET", "/api/v1/me", "", "", 401, nil)
	call(t, h, "GET", "/api/v1/me", "forged", "", 401, nil)
	call(t, h, "POST", "/api/v1/auth/register", "", registration("A@Example.com"), 409, nil)
	call(t, h, "POST", "/api/v1/auth/register", "", `{"name":"Тест","email":"b@example.com","password":"short","acceptTerms":true,"acceptDataProcessing":true}`, 422, nil)
	call(t, h, "POST", "/api/v1/auth/register", "", `{"name":"Тест","email":"b@example.com","password":"long enough"}`, 422, nil)

	call(t, h, "POST", "/api/v1/auth/logout", token, "", 204, nil)
	call(t, h, "GET", "/api/v1/me", token, "", 401, nil)

	var out struct{ Token string }
	call(t, h, "POST", "/api/v1/auth/login", "", `{"email":"A@example.com","password":"correct horse"}`, 200, &out)
	call(t, h, "GET", "/api/v1/me", out.Token, "", 200, nil)
}

func TestLoginIsThrottled(t *testing.T) {
	h := newHandler(t)
	register(t, h, "a@example.com")
	for range 5 {
		call(t, h, "POST", "/api/v1/auth/login", "", `{"email":"a@example.com","password":"wrong password"}`, 401, nil)
	}
	// После пяти промахов не пускает даже с верным паролем.
	call(t, h, "POST", "/api/v1/auth/login", "", `{"email":"a@example.com","password":"correct horse"}`, 429, nil)
}

func TestCartTotals(t *testing.T) {
	h := newHandler(t)
	id := newCart(t, h, "great-artists", "silk-road")
	url := "/api/v1/carts/" + id

	var cart shop.CartView
	call(t, h, "GET", url, "", "", 200, &cart)
	// Два курса по 7200 ₽ со скидкой 35%.
	if cart.Subtotal != 1_440_000 || cart.Total != 936_000 || cart.SaleDiscount != 504_000 {
		t.Fatalf("totals: %+v", cart)
	}
	// Промокод меньше скидки акции: принят, но действует акция. Они не складываются.
	call(t, h, "PUT", url+"/promocode", "", `{"code":" welcome "}`, 200, &cart)
	if !cart.PromoIdle || cart.Promocode != "WELCOME" || cart.PromoDiscount != 0 || cart.Total != 936_000 {
		t.Errorf("idle promocode: %+v", cart)
	}
	call(t, h, "PUT", url+"/promocode", "", `{"code":"NOPE"}`, 422, nil)
	call(t, h, "DELETE", url+"/promocode", "", "", 200, &cart)
	if cart.PromoDiscount != 0 || cart.Total != 936_000 {
		t.Errorf("after removal: %+v", cart)
	}
	// Повторное добавление меняет тариф, а не плодит строки.
	call(t, h, "POST", url+"/items", "", `{"courseSlug":"great-artists","tariffCode":"plus"}`, 200, &cart)
	if len(cart.Items) != 2 || cart.Items[0].TariffCode != "plus" {
		t.Errorf("tariff change: %+v", cart.Items)
	}
	call(t, h, "POST", url+"/items", "", `{"courseSlug":"great-artists","tariffCode":"gold"}`, 422, nil)
	call(t, h, "DELETE", url+"/items/silk-road", "", "", 200, &cart)
	if len(cart.Items) != 1 {
		t.Errorf("after remove: %+v", cart.Items)
	}
	call(t, h, "GET", "/api/v1/carts/missing", "", "", 404, nil)
}

func TestPurchaseGrantsAccess(t *testing.T) {
	h := newHandler(t)
	token := register(t, h, "a@example.com")
	stranger := register(t, h, "b@example.com")
	cartID := newCart(t, h, "modern-style")

	body := `{"cartId":"` + cartID + `"}`
	call(t, h, "POST", "/api/v1/orders", "", body, 401, nil)
	var order, second shop.Order
	call(t, h, "POST", "/api/v1/orders", token, body, 201, &order)
	call(t, h, "POST", "/api/v1/orders", token, body, 201, &second)
	pay := "/api/v1/orders/" + order.ID + "/stub-payment"

	call(t, h, "GET", "/api/v1/orders/"+order.ID, stranger, "", 404, nil)
	call(t, h, "POST", pay, stranger, `{"method":"card_ru","outcome":"success"}`, 404, nil)
	call(t, h, "POST", pay, token, `{"method":"cash","outcome":"success"}`, 422, nil)
	call(t, h, "POST", pay, token, `{"method":"card_ru","outcome":"decline"}`, 402, nil)
	call(t, h, "GET", "/api/v1/me/courses/modern-style", token, "", 404, nil)

	call(t, h, "POST", pay, token, `{"method":"card_ru","outcome":"success"}`, 200, &order)
	if order.Status != shop.OrderPaid {
		t.Fatalf("status = %s", order.Status)
	}
	// Повтор не выдаёт доступ второй раз, а второй заказ на тот же курс не оплатить.
	call(t, h, "POST", pay, token, `{"method":"card_ru","outcome":"success"}`, 200, nil)
	call(t, h, "POST", "/api/v1/orders/"+second.ID+"/stub-payment", token, `{"method":"card_ru","outcome":"success"}`, 409, nil)

	var mine struct{ Items []shop.MyCourse }
	call(t, h, "GET", "/api/v1/me/courses", token, "", 200, &mine)
	if len(mine.Items) != 1 {
		t.Fatalf("courses = %+v", mine.Items)
	}
	var cart shop.CartView
	call(t, h, "GET", "/api/v1/carts/"+cartID, token, "", 200, &cart)
	if len(cart.Items) != 0 {
		t.Errorf("cart not cleared: %+v", cart.Items)
	}
	call(t, h, "POST", "/api/v1/carts/"+cartID+"/items", token, `{"courseSlug":"modern-style","tariffCode":"base"}`, 409, nil)
	call(t, h, "GET", "/api/v1/me/courses/modern-style", stranger, "", 404, nil)
}

func TestProgressAndLockedLessons(t *testing.T) {
	h := newHandler(t)
	token := register(t, h, "a@example.com")
	// modern-style — запись, russian-icon идёт 10 дней: открыты две лекции из четырёх.
	cartID := newCart(t, h, "modern-style", "russian-icon")
	var order shop.Order
	call(t, h, "POST", "/api/v1/orders", token, `{"cartId":"`+cartID+`"}`, 201, &order)
	call(t, h, "POST", "/api/v1/orders/"+order.ID+"/stub-payment", token, `{"method":"split","outcome":"success"}`, 200, nil)

	var course shop.MyCourseDetail
	call(t, h, "GET", "/api/v1/me/courses/russian-icon", token, "", 200, &course)
	var locked []bool
	for _, l := range course.Lessons {
		locked = append(locked, l.Locked)
	}
	if len(locked) != 4 || locked[0] || locked[1] || !locked[2] || !locked[3] {
		t.Errorf("locked = %v", locked)
	}
	call(t, h, "PUT", "/api/v1/me/courses/russian-icon/lessons/3", token, `{"positionSec":10}`, 403, nil)
	call(t, h, "PUT", "/api/v1/me/courses/russian-icon/lessons/9", token, `{"positionSec":10}`, 404, nil)
	call(t, h, "PUT", "/api/v1/me/courses/russian-icon/lessons/1", token, `{"positionSec":999999,"completed":true}`, 204, nil)

	call(t, h, "GET", "/api/v1/me/courses/russian-icon", token, "", 200, &course)
	if course.Completed != 1 || course.Lessons[0].PositionSec != 7200 {
		t.Errorf("progress: completed %d, position %d", course.Completed, course.Lessons[0].PositionSec)
	}
}

// Параллельные оплаты одного заказа выдают доступ один раз.
func TestConcurrentPayment(t *testing.T) {
	h := newHandler(t)
	token := register(t, h, "a@example.com")
	cartID := newCart(t, h, "modern-style")
	var order shop.Order
	call(t, h, "POST", "/api/v1/orders", token, `{"cartId":"`+cartID+`"}`, 201, &order)

	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() {
			req := httptest.NewRequest("POST", "/api/v1/orders/"+order.ID+"/stub-payment", strings.NewReader(`{"method":"card_ru","outcome":"success"}`))
			req.Header.Set("Authorization", "Bearer "+token)
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != 200 {
				t.Errorf("status %d: %s", rec.Code, rec.Body)
			}
		})
	}
	wg.Wait()

	var mine struct{ Items []shop.MyCourse }
	call(t, h, "GET", "/api/v1/me/courses", token, "", 200, &mine)
	if len(mine.Items) != 1 {
		t.Errorf("enrollments = %d", len(mine.Items))
	}
}

// status выполняет запрос из горутины, где t.Fatalf вызывать нельзя.
func status(h http.Handler, url, token, body string) int {
	req := httptest.NewRequest("POST", url, strings.NewReader(body))
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec.Code
}

// Два разных заказа на один курс, оплаченные одновременно: деньги берутся один раз.
func TestConcurrentOrdersForSameCourse(t *testing.T) {
	h := newHandler(t)
	token := register(t, h, "a@example.com")
	cartID := newCart(t, h, "modern-style")
	var urls []string
	for range 6 {
		var order shop.Order
		call(t, h, "POST", "/api/v1/orders", token, `{"cartId":"`+cartID+`"}`, 201, &order)
		urls = append(urls, "/api/v1/orders/"+order.ID+"/stub-payment")
	}

	codes := make([]int, len(urls))
	var wg sync.WaitGroup
	for i, url := range urls {
		wg.Go(func() { codes[i] = status(h, url, token, `{"method":"card_ru","outcome":"success"}`) })
	}
	wg.Wait()

	slices.Sort(codes)
	if !slices.Equal(codes, []int{200, 409, 409, 409, 409, 409}) {
		t.Errorf("codes = %v", codes)
	}
}

// Одновременные добавления в одну корзину не затирают друг друга.
func TestConcurrentCartAdds(t *testing.T) {
	h := newHandler(t)
	id := newCart(t, h)
	slugs := []string{"great-artists", "silk-road", "pirates", "stoics", "universe", "animals"}
	var wg sync.WaitGroup
	for _, slug := range slugs {
		wg.Go(func() {
			if code := status(h, "/api/v1/carts/"+id+"/items", "", `{"courseSlug":"`+slug+`","tariffCode":"base"}`); code != 200 {
				t.Errorf("%s: status %d", slug, code)
			}
		})
	}
	wg.Wait()
	var cart shop.CartView
	call(t, h, "GET", "/api/v1/carts/"+id, "", "", 200, &cart)
	if len(cart.Items) != len(slugs) {
		t.Errorf("items = %d, want %d", len(cart.Items), len(slugs))
	}
}
