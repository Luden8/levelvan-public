package httpapi

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"slices"
	"strconv"

	"levelvan/api/internal/account"
	"levelvan/api/internal/catalog"
	"levelvan/api/internal/member"
	"levelvan/api/internal/shop"
	"levelvan/api/internal/valid"
)

// Отзыв в три тысячи букв кириллицей не помещается в обычный лимит.
const maxReviewBody = 16 << 10

func (a api) memberRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/v1/auth/password/forgot", a.forgotPassword)
	mux.HandleFunc("POST /api/v1/auth/password/reset", a.resetPassword)
	mux.HandleFunc("PUT /api/v1/carts/{id}/friend", a.setFriend)

	mux.HandleFunc("GET /api/v1/me/rewards", a.authed(a.rewards))
	mux.HandleFunc("GET /api/v1/me/favorites", a.authed(a.favorites))
	mux.HandleFunc("PUT /api/v1/me/favorites/{slug}", a.authed(a.setFavorite(true)))
	mux.HandleFunc("DELETE /api/v1/me/favorites/{slug}", a.authed(a.setFavorite(false)))
	mux.HandleFunc("GET /api/v1/me/recommendations", a.authed(a.recommendations))
	mux.HandleFunc("GET /api/v1/me/reviews", a.authed(a.myReviews))
	mux.HandleFunc("PUT /api/v1/me/reviews", a.authed(a.addReview))
	mux.HandleFunc("GET /api/v1/reviews", a.publishedReviews)
	mux.HandleFunc("GET /api/v1/me/courses/{slug}/upgrades", a.authed(a.upgrades))
	mux.HandleFunc("POST /api/v1/me/courses/{slug}/upgrades", a.authed(a.upgrade))

	if a.WebhookSecret != "" {
		mux.HandleFunc("POST /api/v1/payments/webhook", a.webhook)
	}

	mux.HandleFunc("GET /api/v1/admin/orders", a.admin(a.allOrders))
	mux.HandleFunc("POST /api/v1/admin/orders/{id}/refund", a.admin(a.refund))
	mux.HandleFunc("GET /api/v1/admin/promocodes", a.admin(a.promocodes))
	mux.HandleFunc("PUT /api/v1/admin/promocodes", a.admin(a.savePromocode))
	mux.HandleFunc("GET /api/v1/admin/reviews", a.admin(a.moderation))
	mux.HandleFunc("PUT /api/v1/admin/reviews/{id}", a.admin(a.moderate))
	mux.HandleFunc("GET /api/v1/admin/mails", a.admin(a.mails))
}

func done(w http.ResponseWriter, err error) {
	if err != nil {
		respond(w, nil, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// --- пароль ---

func (a api) forgotPassword(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email string `json:"email"`
	}
	if !decode(w, r, &body) {
		return
	}
	err := a.Account.ForgotPassword(r.Context(), body.Email)
	respondStatus(w, http.StatusAccepted, map[string]bool{"accepted": true}, err)
}

func (a api) resetPassword(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	if !decode(w, r, &body) {
		return
	}
	done(w, a.Account.ResetPassword(r.Context(), body.Token, body.Password))
}

// --- кабинет ---

func (a api) setFriend(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Code string `json:"code"`
	}
	if !decode(w, r, &body) {
		return
	}
	a.cartCall(w, r, func(userID string) (shop.CartView, error) {
		return a.Shop.SetFriend(r.Context(), r.PathValue("id"), userID, body.Code)
	})
}

func (a api) rewards(w http.ResponseWriter, r *http.Request, user account.User) {
	rewards, err := a.Shop.Rewards(r.Context(), user.ID)
	respond(w, rewards, err)
}

func (a api) favorites(w http.ResponseWriter, r *http.Request, user account.User) {
	favorites, err := a.Member.Favorites(r.Context(), user.ID)
	respond(w, favorites, err)
}

func (a api) setFavorite(on bool) userHandler {
	return func(w http.ResponseWriter, r *http.Request, user account.User) {
		done(w, a.Member.SetFavorite(r.Context(), user.ID, r.PathValue("slug"), on))
	}
}

func (a api) recommendations(w http.ResponseWriter, r *http.Request, user account.User) {
	items, err := a.Member.Recommendations(r.Context(), user.ID)
	respond(w, map[string]any{"items": items}, err)
}

func (a api) myReviews(w http.ResponseWriter, r *http.Request, user account.User) {
	reviews, err := a.Member.Mine(r.Context(), user.ID, r.URL.Query().Get("subject"))
	respond(w, map[string]any{"items": reviews}, err)
}

func (a api) addReview(w http.ResponseWriter, r *http.Request, user account.User) {
	var body member.NewReview
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxReviewBody)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_body", "expected a JSON object")
		return
	}
	done(w, a.Member.AddReview(r.Context(), user.ID, body))
}

func (a api) publishedReviews(w http.ResponseWriter, r *http.Request) {
	subject := r.URL.Query().Get("subject")
	if subject == "" {
		respond(w, nil, member.ErrNotFound)
		return
	}
	reviews, err := a.Member.Published(r.Context(), subject)
	respond(w, map[string]any{"items": reviews}, err)
}

// withReviews ставит проверенные отзывы наших покупателей перед перенесёнными.
func (a api) withReviews(r *http.Request, course catalog.CourseDetail) (catalog.CourseDetail, error) {
	reviews, err := a.Member.Published(r.Context(), "course:"+course.Slug)
	if err != nil {
		return course, err
	}
	var ours []catalog.Review
	for _, rv := range reviews {
		lecture := ""
		if rv.Lecture > 0 && rv.Lecture <= len(course.Lessons) {
			lecture = course.Lessons[rv.Lecture-1].Title
		}
		ours = append(ours, catalog.Review{Author: rv.Author, Date: &rv.CreatedAt, Stars: rv.Rating, Text: rv.Text, Lecture: lecture})
	}
	// Пустой список, а не null: у части курсов отзывов нет вовсе.
	course.Reviews = valid.OrEmpty(slices.Concat(ours, course.Reviews))
	return course, nil
}

func (a api) upgrades(w http.ResponseWriter, r *http.Request, user account.User) {
	tariffs, err := a.Shop.Upgrades(r.Context(), user.ID, r.PathValue("slug"))
	respond(w, map[string]any{"items": tariffs}, err)
}

func (a api) upgrade(w http.ResponseWriter, r *http.Request, user account.User) {
	var body struct {
		TariffCode string `json:"tariffCode"`
	}
	if !decode(w, r, &body) {
		return
	}
	order, err := a.Shop.Upgrade(r.Context(), user.ID, r.PathValue("slug"), body.TariffCode)
	respondStatus(w, http.StatusCreated, order, err)
}

// --- оплата ---

// paymentEvent — то, что присылает платёжный сервис.
type paymentEvent struct {
	OrderID string `json:"orderId"`
	// Status: succeeded или refunded.
	Status string `json:"status"`
	Method string `json:"method"`
	// Amount — сумма в копейках, сверяется с заказом.
	Amount int64 `json:"amount"`
}

// Sign — подпись уведомления в заголовке X-Signature.
func Sign(secret string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	return hex.EncodeToString(mac.Sum(nil))
}

func (a api) webhook(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_body", "body is too large")
		return
	}
	a.applyPayment(w, r, body, r.Header.Get("X-Signature"))
}

// applyPayment — единственный путь, которым заказ становится оплаченным через деньги.
func (a api) applyPayment(w http.ResponseWriter, r *http.Request, body []byte, signature string) {
	if !hmac.Equal([]byte(signature), []byte(Sign(a.WebhookSecret, body))) {
		writeError(w, http.StatusUnauthorized, "bad_signature", "signature does not match")
		return
	}
	var event paymentEvent
	if err := json.Unmarshal(body, &event); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_body", "expected a JSON object")
		return
	}
	var order shop.Order
	var err error
	switch event.Status {
	case "succeeded":
		order, err = a.Shop.Confirm(r.Context(), event.OrderID, event.Method, event.Amount)
	case "refunded":
		order, err = a.Shop.Refund(r.Context(), event.OrderID)
	default:
		writeError(w, http.StatusBadRequest, "invalid_status", "status must be succeeded or refunded")
		return
	}
	respond(w, order, err)
}

// --- админка ---

func (a api) allOrders(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	list, err := a.Shop.AllOrders(r.Context(), r.URL.Query().Get("q"), page)
	respond(w, list, err)
}

func (a api) refund(w http.ResponseWriter, r *http.Request) {
	order, err := a.Shop.Refund(r.Context(), r.PathValue("id"))
	respond(w, order, err)
}

func (a api) promocodes(w http.ResponseWriter, r *http.Request) {
	list, err := a.Shop.Promocodes(r.Context())
	respond(w, map[string]any{"items": list}, err)
}

func (a api) savePromocode(w http.ResponseWriter, r *http.Request) {
	var body shop.Promocode
	if !decodeAdmin(w, r, &body) {
		return
	}
	done(w, a.Shop.SavePromocode(r.Context(), body))
}

func (a api) moderation(w http.ResponseWriter, r *http.Request) {
	reviews, err := a.Member.ForModeration(r.Context(), r.URL.Query().Get("status"))
	respond(w, map[string]any{"items": reviews}, err)
}

func (a api) moderate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Status string `json:"status"`
	}
	if !decodeAdmin(w, r, &body) {
		return
	}
	done(w, a.Member.Moderate(r.Context(), r.PathValue("id"), body.Status))
}

func (a api) mails(w http.ResponseWriter, r *http.Request) {
	mails, err := a.Mail.Recent(r.Context())
	respond(w, map[string]any{"items": mails}, err)
}
