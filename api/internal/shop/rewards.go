package shop

import (
	"context"
	"regexp"
	"strings"
	"time"

	"levelvan/api/internal/account"
	"levelvan/api/internal/valid"
)

type BonusEntry struct {
	UserID string `json:"-"`
	Amount int64  `json:"amount"`
	// Reason: invite, spent, refund.
	Reason    string    `json:"reason"`
	OrderID   string    `json:"-"`
	CreatedAt time.Time `json:"createdAt"`
}

// Rewards — личная скидка, бонусы и ссылка для друзей.
type Rewards struct {
	Percent int   `json:"percent"`
	Spent   int64 `json:"spent"`
	// NextPercent и Remaining нулевые на верхней ступени.
	NextPercent int          `json:"nextPercent"`
	Remaining   int64        `json:"remaining"`
	Levels      []Level      `json:"levels"`
	Bonus       int64        `json:"bonus"`
	FriendBonus int64        `json:"friendBonus"`
	FriendCode  string       `json:"friendCode"`
	History     []BonusEntry `json:"history"`
}

func (s *Service) balance(ctx context.Context, userID string) (int64, error) {
	entries, err := s.repo.BonusEntries(ctx, userID)
	var sum int64
	for _, e := range entries {
		sum += e.Amount
	}
	return max(0, sum), err
}

func (s *Service) Rewards(ctx context.Context, userID string) (Rewards, error) {
	spent, _, err := s.repo.Spent(ctx, userID)
	if err != nil {
		return Rewards{}, err
	}
	level := levelFor(spent)
	r := Rewards{Percent: level.Percent, Spent: spent, Levels: Levels, FriendBonus: FriendBonus}
	for _, l := range Levels {
		if l.From > spent {
			r.NextPercent, r.Remaining = l.Percent, l.From-spent
			break
		}
	}
	if r.History, err = s.repo.BonusEntries(ctx, userID); err != nil {
		return Rewards{}, err
	}
	r.History = valid.OrEmpty(r.History)
	if r.Bonus, err = s.balance(ctx, userID); err != nil {
		return Rewards{}, err
	}
	r.FriendCode, err = s.repo.ReferralCode(ctx, userID, account.NewID()[:10])
	return r, err
}

// --- админка ---

type AdminOrder struct {
	Order
	Email string `json:"email"`
}

type OrderList struct {
	Items []AdminOrder `json:"items"`
	Total int          `json:"total"`
	Pages int          `json:"pages"`
}

const ordersPerPage = 50

func (s *Service) AllOrders(ctx context.Context, query string, page int) (OrderList, error) {
	page = max(page, 1)
	items, total, err := s.repo.AllOrders(ctx, strings.TrimSpace(query), (page-1)*ordersPerPage, ordersPerPage)
	return OrderList{Items: valid.OrEmpty(items), Total: total, Pages: (total + ordersPerPage - 1) / ordersPerPage}, err
}

var promoCode = regexp.MustCompile(`^[A-ZА-ЯЁ0-9_-]{3,32}$`)

func (s *Service) Promocodes(ctx context.Context) ([]Promocode, error) {
	list, err := s.repo.Promocodes(ctx)
	return valid.OrEmpty(list), err
}

// SavePromocode создаёт промокод или меняет существующий. Удалять нельзя, только
// выключить: на него ссылаются заказы.
func (s *Service) SavePromocode(ctx context.Context, p Promocode) error {
	p.Code = strings.ToUpper(strings.TrimSpace(p.Code))
	switch {
	case !promoCode.MatchString(p.Code):
		return valid.FieldError{Field: "code"}
	case p.Kind != "percent" && p.Kind != "amount":
		return valid.FieldError{Field: "kind"}
	case p.Value <= 0 || (p.Kind == "percent" && p.Value > 99) || p.Value > 1_000_000_00:
		return valid.FieldError{Field: "value"}
	case p.MaxUses < 0:
		return valid.FieldError{Field: "max_uses"}
	}
	return s.repo.SavePromocode(ctx, p)
}
