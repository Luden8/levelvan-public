// Package httpapi переводит HTTP в вызовы сервисов.
package httpapi

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"levelvan/api/internal/account"
	"levelvan/api/internal/article"
	"levelvan/api/internal/catalog"
	"levelvan/api/internal/mailer"
	"levelvan/api/internal/member"
	"levelvan/api/internal/page"
	"levelvan/api/internal/shop"
	"levelvan/api/internal/valid"
)

const maxBody = 4 << 10

type Deps struct {
	Catalog  *catalog.Service
	Account  *account.Service
	Shop     *shop.Service
	Articles *article.Service
	Member   *member.Service
	Mail     *mailer.Service
	Pages    *page.Service
	// StubPayments включает оплату без денег. Только для разработки.
	StubPayments bool
	// WebhookSecret подписывает уведомления об оплате; пустой — приём выключен.
	WebhookSecret string
}

type api struct{ Deps }

func New(deps Deps) http.Handler {
	a := api{deps}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	mux.HandleFunc("GET /api/v1/home", a.home)
	mux.HandleFunc("GET /api/v1/categories", a.categories)
	mux.HandleFunc("GET /api/v1/categories/{slug}", a.categoryPage)
	mux.HandleFunc("GET /api/v1/catalog", a.catalogPage)
	mux.HandleFunc("GET /api/v1/promo", a.promo)
	mux.HandleFunc("GET /api/v1/recordings", a.recordingsPage)
	mux.HandleFunc("GET /api/v1/lecturers", a.lecturers)
	mux.HandleFunc("GET /api/v1/lecturers/{id}", a.lecturer)
	mux.HandleFunc("GET /api/v1/events", a.events)
	mux.HandleFunc("GET /api/v1/courses", a.courses)
	mux.HandleFunc("GET /api/v1/courses/{slug}", a.course)
	mux.HandleFunc("POST /api/v1/subscriptions", a.subscribe)

	mux.HandleFunc("POST /api/v1/auth/register", a.register)
	mux.HandleFunc("POST /api/v1/auth/login", a.login)
	mux.HandleFunc("POST /api/v1/auth/logout", a.logout)

	mux.HandleFunc("GET /api/v1/me", a.authed(a.me))
	mux.HandleFunc("GET /api/v1/me/orders", a.authed(a.myOrders))
	mux.HandleFunc("GET /api/v1/me/courses", a.authed(a.myCourses))
	mux.HandleFunc("GET /api/v1/me/courses/{slug}", a.authed(a.myCourse))
	mux.HandleFunc("PUT /api/v1/me/courses/{slug}/lessons/{number}", a.authed(a.saveProgress))

	mux.HandleFunc("POST /api/v1/carts", a.createCart)
	mux.HandleFunc("GET /api/v1/carts/{id}", a.cart)
	mux.HandleFunc("POST /api/v1/carts/{id}/items", a.addItem)
	mux.HandleFunc("DELETE /api/v1/carts/{id}/items/{slug}", a.removeItem)
	mux.HandleFunc("PUT /api/v1/carts/{id}/promocode", a.setPromocode)
	mux.HandleFunc("DELETE /api/v1/carts/{id}/promocode", a.removePromocode)

	mux.HandleFunc("POST /api/v1/orders", a.authed(a.createOrder))
	mux.HandleFunc("GET /api/v1/orders/{id}", a.authed(a.order))
	if a.StubPayments {
		mux.HandleFunc("POST /api/v1/orders/{id}/stub-payment", a.authed(a.stubPayment))
	}
	a.adminRoutes(mux)
	a.articleRoutes(mux)
	a.memberRoutes(mux)
	a.pageRoutes(mux)
	return mux
}

// --- каталог ---

func (a api) home(w http.ResponseWriter, r *http.Request) {
	home, err := a.Catalog.Home(r.Context())
	respond(w, home, err)
}

func (a api) categories(w http.ResponseWriter, r *http.Request) {
	cats, err := a.Catalog.Categories(r.Context())
	respond(w, map[string]any{"items": cats}, err)
}

func (a api) categoryPage(w http.ResponseWriter, r *http.Request) {
	page, err := a.Catalog.CategoryPage(r.Context(), r.PathValue("slug"))
	respond(w, page, err)
}

func (a api) catalogPage(w http.ResponseWriter, r *http.Request) {
	belts, err := a.Catalog.CatalogPage(r.Context())
	respond(w, map[string]any{"belts": belts}, err)
}

func (a api) promo(w http.ResponseWriter, r *http.Request) {
	promo, err := a.Catalog.Promo(r.Context())
	respond(w, promo, err)
}

func (a api) recordingsPage(w http.ResponseWriter, r *http.Request) {
	belts, err := a.Catalog.RecordingsPage(r.Context())
	respond(w, map[string]any{"belts": belts}, err)
}

func (a api) lecturers(w http.ResponseWriter, r *http.Request) {
	items, err := a.Catalog.Lecturers(r.Context())
	respond(w, map[string]any{"items": items}, err)
}

func (a api) lecturer(w http.ResponseWriter, r *http.Request) {
	page, err := a.Catalog.LecturerPage(r.Context(), r.PathValue("id"))
	respond(w, page, err)
}

func (a api) events(w http.ResponseWriter, r *http.Request) {
	events, err := a.Catalog.Events(r.Context())
	respond(w, map[string]any{"items": events}, err)
}

func (a api) courses(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f := catalog.Filter{Category: q.Get("category"), Query: q.Get("q"), Status: catalog.Status(q.Get("status"))}
	switch f.Status {
	case "", catalog.StatusUpcoming, catalog.StatusRunning, catalog.StatusRecorded:
	default:
		writeError(w, http.StatusBadRequest, "invalid_status", "status must be upcoming, running or recorded")
		return
	}
	for name, dst := range map[string]*int{"limit": &f.Limit, "offset": &f.Offset} {
		if v := q.Get(name); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil || n < 0 {
				writeError(w, http.StatusBadRequest, "invalid_"+name, name+" must be a non-negative integer")
				return
			}
			*dst = n
		}
	}
	page, err := a.Catalog.List(r.Context(), f)
	respond(w, page, err)
}

func (a api) course(w http.ResponseWriter, r *http.Request) {
	course, err := a.Catalog.Detail(r.Context(), r.PathValue("slug"))
	if err == nil {
		course, err = a.withReviews(r, course)
	}
	respond(w, course, err)
}

func (a api) subscribe(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email string `json:"email"`
	}
	if !decode(w, r, &body) {
		return
	}
	created, err := a.Catalog.Subscribe(r.Context(), body.Email)
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	respondStatus(w, status, map[string]bool{"subscribed": true}, err)
}

// --- вход ---

type authResponse struct {
	User account.User `json:"user"`
	account.Token
}

func (a api) register(w http.ResponseWriter, r *http.Request) {
	var body account.Registration
	if !decode(w, r, &body) {
		return
	}
	user, token, err := a.Account.Register(r.Context(), body)
	respondStatus(w, http.StatusCreated, authResponse{user, token}, err)
}

func (a api) login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Remember bool   `json:"remember"`
	}
	if !decode(w, r, &body) {
		return
	}
	user, token, err := a.Account.Login(r.Context(), body.Email, body.Password, body.Remember)
	respond(w, authResponse{user, token}, err)
}

func (a api) logout(w http.ResponseWriter, r *http.Request) {
	if err := a.Account.Logout(r.Context(), bearer(r)); err != nil {
		respond(w, nil, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func bearer(r *http.Request) string {
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok {
		return ""
	}
	return token
}

type userHandler func(w http.ResponseWriter, r *http.Request, user account.User)

func (a api) authed(next userHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, err := a.Account.Authenticate(r.Context(), bearer(r))
		if err != nil {
			respond(w, nil, err)
			return
		}
		next(w, r, user)
	}
}

// optionalUser возвращает пустой ID для гостя и для протухшей сессии.
func (a api) optionalUser(r *http.Request) (string, error) {
	user, err := a.Account.Authenticate(r.Context(), bearer(r))
	if errors.Is(err, account.ErrUnauthorized) {
		return "", nil
	}
	return user.ID, err
}

// --- кабинет ---

func (a api) me(w http.ResponseWriter, _ *http.Request, user account.User) {
	writeJSON(w, http.StatusOK, user)
}

func (a api) myOrders(w http.ResponseWriter, r *http.Request, user account.User) {
	orders, err := a.Shop.Orders(r.Context(), user.ID)
	respond(w, map[string]any{"items": orders}, err)
}

func (a api) myCourses(w http.ResponseWriter, r *http.Request, user account.User) {
	courses, err := a.Shop.MyCourses(r.Context(), user.ID)
	respond(w, map[string]any{"items": courses}, err)
}

func (a api) myCourse(w http.ResponseWriter, r *http.Request, user account.User) {
	course, err := a.Shop.MyCourse(r.Context(), user.ID, r.PathValue("slug"))
	respond(w, course, err)
}

func (a api) saveProgress(w http.ResponseWriter, r *http.Request, user account.User) {
	number, err := strconv.Atoi(r.PathValue("number"))
	if err != nil {
		respond(w, nil, shop.ErrNotFound)
		return
	}
	var body shop.LessonProgress
	if !decode(w, r, &body) {
		return
	}
	if err := a.Shop.SaveProgress(r.Context(), user.ID, r.PathValue("slug"), number, body); err != nil {
		respond(w, nil, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// --- корзина и заказы ---

func (a api) createCart(w http.ResponseWriter, r *http.Request) {
	cart, err := a.Shop.CreateCart(r.Context())
	respondStatus(w, http.StatusCreated, cart, err)
}

func (a api) cartCall(w http.ResponseWriter, r *http.Request, call func(userID string) (shop.CartView, error)) {
	userID, err := a.optionalUser(r)
	if err != nil {
		respond(w, nil, err)
		return
	}
	cart, err := call(userID)
	respond(w, cart, err)
}

func (a api) cart(w http.ResponseWriter, r *http.Request) {
	a.cartCall(w, r, func(userID string) (shop.CartView, error) {
		return a.Shop.Cart(r.Context(), r.PathValue("id"), userID)
	})
}

func (a api) addItem(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CourseSlug string `json:"courseSlug"`
		TariffCode string `json:"tariffCode"`
	}
	if !decode(w, r, &body) {
		return
	}
	a.cartCall(w, r, func(userID string) (shop.CartView, error) {
		return a.Shop.AddItem(r.Context(), r.PathValue("id"), userID, body.CourseSlug, body.TariffCode)
	})
}

func (a api) removeItem(w http.ResponseWriter, r *http.Request) {
	a.cartCall(w, r, func(userID string) (shop.CartView, error) {
		return a.Shop.RemoveItem(r.Context(), r.PathValue("id"), userID, r.PathValue("slug"))
	})
}

func (a api) setPromocode(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Code string `json:"code"`
	}
	if !decode(w, r, &body) {
		return
	}
	if strings.TrimSpace(body.Code) == "" {
		respond(w, nil, shop.ErrUnknownPromo)
		return
	}
	a.cartCall(w, r, func(userID string) (shop.CartView, error) {
		return a.Shop.SetPromocode(r.Context(), r.PathValue("id"), userID, body.Code)
	})
}

func (a api) removePromocode(w http.ResponseWriter, r *http.Request) {
	a.cartCall(w, r, func(userID string) (shop.CartView, error) {
		return a.Shop.SetPromocode(r.Context(), r.PathValue("id"), userID, "")
	})
}

func (a api) createOrder(w http.ResponseWriter, r *http.Request, user account.User) {
	var body struct {
		CartID string `json:"cartId"`
	}
	if !decode(w, r, &body) {
		return
	}
	order, err := a.Shop.CreateOrder(r.Context(), user.ID, body.CartID)
	respondStatus(w, http.StatusCreated, order, err)
}

func (a api) order(w http.ResponseWriter, r *http.Request, user account.User) {
	order, err := a.Shop.Order(r.Context(), user.ID, r.PathValue("id"))
	respond(w, order, err)
}

func (a api) stubPayment(w http.ResponseWriter, r *http.Request, user account.User) {
	var body struct {
		Method  string `json:"method"`
		Outcome string `json:"outcome"`
	}
	if !decode(w, r, &body) {
		return
	}
	if body.Outcome != "success" && body.Outcome != "decline" {
		writeError(w, http.StatusBadRequest, "invalid_outcome", "outcome must be success or decline")
		return
	}
	order, err := a.Shop.CheckPayment(r.Context(), user.ID, r.PathValue("id"), body.Method)
	switch {
	case err != nil || order.Status != shop.OrderPending:
		respond(w, order, err)
	case body.Outcome == "decline":
		respond(w, nil, shop.ErrPaymentDeclined)
	default:
		// Имитация платёжного сервиса: то же подписанное уведомление, что прислал бы он.
		event, err := json.Marshal(paymentEvent{OrderID: order.ID, Status: "succeeded", Method: body.Method, Amount: order.Total})
		if err != nil {
			respond(w, nil, err)
			return
		}
		a.applyPayment(w, r, event, Sign(a.WebhookSecret, event))
	}
}

// --- ответы ---

func decode(w http.ResponseWriter, r *http.Request, out any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody)).Decode(out); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_body", "expected a JSON object")
		return false
	}
	return true
}

var failures = []struct {
	err    error
	status int
	code   string
}{
	{catalog.ErrNotFound, http.StatusNotFound, "not_found"},
	{shop.ErrNotFound, http.StatusNotFound, "not_found"},
	{catalog.ErrInvalidEmail, http.StatusUnprocessableEntity, "invalid_email"},
	{account.ErrEmailTaken, http.StatusConflict, "email_taken"},
	{account.ErrBadCredentials, http.StatusUnauthorized, "bad_credentials"},
	{account.ErrTooManyAttempts, http.StatusTooManyRequests, "too_many_attempts"},
	{account.ErrUnauthorized, http.StatusUnauthorized, "unauthorized"},
	{shop.ErrEmptyCart, http.StatusUnprocessableEntity, "empty_cart"},
	{shop.ErrAlreadyOwned, http.StatusConflict, "already_owned"},
	{shop.ErrUnknownTariff, http.StatusUnprocessableEntity, "unknown_tariff"},
	{shop.ErrUnknownPromo, http.StatusUnprocessableEntity, "unknown_promocode"},
	{shop.ErrUnknownMethod, http.StatusUnprocessableEntity, "unknown_method"},
	{shop.ErrPaymentDeclined, http.StatusPaymentRequired, "payment_declined"},
	{shop.ErrLessonLocked, http.StatusForbidden, "lesson_locked"},
	{shop.ErrOrderOutdated, http.StatusConflict, "order_outdated"},
	{shop.ErrPromoNotFirst, http.StatusUnprocessableEntity, "promo_first_order"},
	{shop.ErrNotRefundable, http.StatusConflict, "not_refundable"},
	{shop.ErrAmountMismatch, http.StatusUnprocessableEntity, "amount_mismatch"},
	{article.ErrNotFound, http.StatusNotFound, "not_found"},
	{article.ErrExists, http.StatusConflict, "lesson_exists"},
	{member.ErrNotFound, http.StatusNotFound, "not_found"},
	{member.ErrNotBought, http.StatusForbidden, "not_bought"},
	{page.ErrNotFound, http.StatusNotFound, "not_found"},
	{account.ErrBadToken, http.StatusUnprocessableEntity, "bad_token"},
}

func respond(w http.ResponseWriter, v any, err error) {
	respondStatus(w, http.StatusOK, v, err)
}

func respondStatus(w http.ResponseWriter, status int, v any, err error) {
	if err == nil {
		writeJSON(w, status, v)
		return
	}
	var field valid.FieldError
	if errors.As(err, &field) {
		writeError(w, http.StatusUnprocessableEntity, "invalid_"+field.Field, err.Error())
		return
	}
	for _, f := range failures {
		if errors.Is(err, f.err) {
			writeError(w, f.status, f.code, f.err.Error())
			return
		}
	}
	slog.Error("request failed", "error", err)
	writeError(w, http.StatusInternalServerError, "internal", "internal error")
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Warn("write response", "error", err)
	}
}
