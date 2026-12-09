// Package shop отвечает за корзину, заказы, доступ к купленным курсам и прогресс.
package shop

import (
	"context"
	"errors"
	"time"

	"levelvan/api/internal/catalog"
)

var (
	ErrNotFound        = errors.New("not found")
	ErrEmptyCart       = errors.New("cart is empty")
	ErrAlreadyOwned    = errors.New("course already owned")
	ErrUnknownTariff   = errors.New("unknown course or tariff")
	ErrUnknownPromo    = errors.New("unknown promocode")
	ErrLessonLocked    = errors.New("lesson is not open yet")
	ErrUnknownMethod   = errors.New("unknown payment method")
	ErrPaymentDeclined = errors.New("payment declined")
	// ErrOrderOutdated: скидки или бонусы, на которых посчитан заказ, уже потрачены.
	ErrOrderOutdated  = errors.New("order is outdated, create a new one")
	ErrPromoNotFirst  = errors.New("promocode is for the first order only")
	ErrNotRefundable  = errors.New("order cannot be refunded")
	ErrAmountMismatch = errors.New("payment amount does not match the order")
)

type CartItem struct {
	CourseSlug string
	TariffCode string
}

type Cart struct {
	ID        string
	Items     []CartItem
	Promocode string
	// FriendCode — из личной ссылки пригласившего.
	FriendCode string
}

type OrderStatus string

const (
	OrderPending  OrderStatus = "pending"
	OrderPaid     OrderStatus = "paid"
	OrderRefunded OrderStatus = "refunded"
)

type OrderLine struct {
	CourseSlug string `json:"courseSlug"`
	Title      string `json:"title"`
	TariffCode string `json:"tariffCode"`
	TariffName string `json:"tariffName"`
	Amount     int64  `json:"amount"`
	// PreviousTariff непуст, если строка повышает тариф уже купленного курса.
	PreviousTariff string `json:"previousTariff"`
}

// Order фиксирует цены на момент оформления.
type Order struct {
	ID     string      `json:"id"`
	UserID string      `json:"-"`
	CartID string      `json:"-"`
	Lines  []OrderLine `json:"lines"`
	Discounts
	// InviterID получает бонус, когда заказ со скидкой друга оплачен.
	InviterID  string      `json:"-"`
	Total      int64       `json:"total"`
	Status     OrderStatus `json:"status"`
	Method     string      `json:"method"`
	CreatedAt  time.Time   `json:"createdAt"`
	PaidAt     *time.Time  `json:"paidAt"`
	RefundedAt *time.Time  `json:"refundedAt"`
}

type Enrollment struct {
	UserID     string
	CourseSlug string
	TariffCode string
	CreatedAt  time.Time
}

type LessonProgress struct {
	PositionSec int  `json:"positionSec"`
	Completed   bool `json:"completed"`
}

type Repository interface {
	CreateCart(ctx context.Context, c Cart) error
	Cart(ctx context.Context, id string) (Cart, error)
	// UpdateCart применяет change атомарно.
	UpdateCart(ctx context.Context, id string, change func(*Cart)) (Cart, error)

	CreateOrder(ctx context.Context, o Order) error
	Order(ctx context.Context, id string) (Order, error)
	OrdersByUser(ctx context.Context, userID string) ([]Order, error)
	// CompletePayment одной транзакцией: помечает заказ оплаченным, выдаёт доступ,
	// списывает и начисляет бонусы и убирает купленное из корзины. Повторный вызов
	// ничего не меняет и возвращает paidNow = false.
	// ErrAlreadyOwned, если курс из заказа уже куплен другим заказом;
	// ErrOrderOutdated, если скидки или бонусы заказа больше не действуют.
	CompletePayment(ctx context.Context, orderID, method string, at time.Time) (order Order, paidNow bool, err error)
	// Refund закрывает доступ по оплаченному заказу и откатывает бонусы.
	// ErrNotRefundable, если заказ не оплачен или поверх него куплено повышение тарифа.
	Refund(ctx context.Context, orderID string, at time.Time) (Order, error)
	AllOrders(ctx context.Context, query string, offset, limit int) (orders []AdminOrder, total int, err error)

	// Spent — сумма и число оплаченных и не возвращённых заказов.
	Spent(ctx context.Context, userID string) (kopecks int64, orders int, err error)
	BonusEntries(ctx context.Context, userID string) ([]BonusEntry, error)
	// ReferralCode возвращает код пользователя; если его не было, сохраняет fresh.
	ReferralCode(ctx context.Context, userID, fresh string) (string, error)
	// Inviter — владелец кода; ErrNotFound для незнакомого.
	Inviter(ctx context.Context, code string) (userID string, err error)

	// Promocode возвращает ErrUnknownPromo; Uses считается по оплаченным заказам.
	Promocode(ctx context.Context, code string) (Promocode, error)
	Promocodes(ctx context.Context) ([]Promocode, error)
	SavePromocode(ctx context.Context, p Promocode) error

	Enrollments(ctx context.Context, userID string) ([]Enrollment, error)
	Progress(ctx context.Context, userID, courseSlug string) (map[int]LessonProgress, error)
	SaveProgress(ctx context.Context, userID, courseSlug string, lesson int, p LessonProgress) error
}

// Courses — то, что магазину нужно знать о каталоге.
type Courses interface {
	Product(ctx context.Context, slug string) (catalog.CourseDetail, error)
	Promo(ctx context.Context) (catalog.Promo, error)
}
