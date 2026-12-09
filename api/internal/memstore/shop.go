package memstore

import (
	"context"
	"maps"
	"slices"
	"strings"
	"time"

	"levelvan/api/internal/shop"
)

var _ shop.Repository = (*Store)(nil)

// Наружу отдаются только копии, чтобы вызывающий не менял данные в обход мьютекса.
func cloneCart(c shop.Cart) shop.Cart {
	c.Items = slices.Clone(c.Items)
	return c
}

func cloneOrder(o shop.Order) shop.Order {
	o.Lines = slices.Clone(o.Lines)
	return o
}

func (s *Store) CreateCart(_ context.Context, c shop.Cart) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.carts[c.ID] = cloneCart(c)
	return nil
}

func (s *Store) Cart(_ context.Context, id string) (shop.Cart, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if c, ok := s.carts[id]; ok {
		return cloneCart(c), nil
	}
	return shop.Cart{}, shop.ErrNotFound
}

func (s *Store) UpdateCart(_ context.Context, id string, change func(*shop.Cart)) (shop.Cart, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c, ok := s.carts[id]
	if !ok {
		return shop.Cart{}, shop.ErrNotFound
	}
	c = cloneCart(c)
	change(&c)
	s.carts[id] = c
	return cloneCart(c), nil
}

func (s *Store) CreateOrder(_ context.Context, o shop.Order) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.orders[o.ID] = cloneOrder(o)
	s.orderIDs = append(s.orderIDs, o.ID)
	return nil
}

func (s *Store) Order(_ context.Context, id string) (shop.Order, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if o, ok := s.orders[id]; ok {
		return cloneOrder(o), nil
	}
	return shop.Order{}, shop.ErrNotFound
}

// OrdersByUser отдаёт заказы от новых к старым.
func (s *Store) OrdersByUser(_ context.Context, userID string) ([]shop.Order, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []shop.Order{}
	for _, id := range slices.Backward(s.orderIDs) {
		if o := s.orders[id]; o.UserID == userID {
			out = append(out, cloneOrder(o))
		}
	}
	return out, nil
}

// paid считает деньги и число оплаченных заказов; вызывать под мьютексом.
func (s *Store) paid(userID string) (kopecks int64, orders int) {
	for _, o := range s.orders {
		if o.UserID == userID && o.Status == shop.OrderPaid {
			kopecks, orders = kopecks+o.Total, orders+1
		}
	}
	return kopecks, orders
}

func (s *Store) balanceOf(userID string) (sum int64) {
	for _, e := range s.bonus {
		if e.UserID == userID {
			sum += e.Amount
		}
	}
	return sum
}

func (s *Store) uses(code string) (n int) {
	for _, o := range s.orders {
		if o.Promocode == code && o.PromoDiscount > 0 && o.Status == shop.OrderPaid {
			n++
		}
	}
	return n
}

func (s *Store) stillValid(o shop.Order) error {
	_, orders := s.paid(o.UserID)
	if o.BonusSpent > max(0, s.balanceOf(o.UserID)) || (o.FriendDiscount > 0 && orders > 0) {
		return shop.ErrOrderOutdated
	}
	if o.PromoDiscount > 0 {
		p, ok := s.promocodes[o.Promocode]
		if !ok || (p.FirstOrderOnly && orders > 0) || (p.MaxUses > 0 && s.uses(p.Code) >= p.MaxUses) {
			return shop.ErrOrderOutdated
		}
	}
	return nil
}

func (s *Store) enrollment(userID, slug, tariff string) int {
	return slices.IndexFunc(s.enrollments[userID], func(e shop.Enrollment) bool {
		return e.CourseSlug == slug && (tariff == "" || e.TariffCode == tariff)
	})
}

func (s *Store) CompletePayment(_ context.Context, orderID, method string, at time.Time) (shop.Order, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	order, ok := s.orders[orderID]
	if !ok {
		return shop.Order{}, false, shop.ErrNotFound
	}
	if order.Status != shop.OrderPending {
		return cloneOrder(order), false, nil
	}
	if err := s.stillValid(order); err != nil {
		return shop.Order{}, false, err
	}
	bought := map[string]bool{}
	for _, line := range order.Lines {
		if line.PreviousTariff != "" {
			if s.enrollment(order.UserID, line.CourseSlug, line.PreviousTariff) < 0 {
				return shop.Order{}, false, shop.ErrOrderOutdated
			}
			continue
		}
		if s.enrollment(order.UserID, line.CourseSlug, "") >= 0 {
			return shop.Order{}, false, shop.ErrAlreadyOwned
		}
		bought[line.CourseSlug] = true
	}

	order.Status, order.Method, order.PaidAt = shop.OrderPaid, method, &at
	s.orders[orderID] = order
	for _, line := range order.Lines {
		if line.PreviousTariff != "" {
			i := s.enrollment(order.UserID, line.CourseSlug, line.PreviousTariff)
			s.enrollments[order.UserID][i].TariffCode = line.TariffCode
			continue
		}
		s.enrollments[order.UserID] = append(s.enrollments[order.UserID], shop.Enrollment{
			UserID: order.UserID, CourseSlug: line.CourseSlug, TariffCode: line.TariffCode, CreatedAt: at,
		})
	}
	if order.BonusSpent > 0 {
		s.bonus = append(s.bonus, shop.BonusEntry{UserID: order.UserID, Amount: -order.BonusSpent, Reason: "spent", OrderID: orderID, CreatedAt: at})
	}
	if order.InviterID != "" && order.FriendDiscount > 0 {
		s.bonus = append(s.bonus, shop.BonusEntry{UserID: order.InviterID, Amount: shop.FriendBonus, Reason: "invite", OrderID: orderID, CreatedAt: at})
	}
	if cart, ok := s.carts[order.CartID]; ok {
		cart = cloneCart(cart)
		cart.Items = slices.DeleteFunc(cart.Items, func(i shop.CartItem) bool { return bought[i.CourseSlug] })
		cart.Promocode = ""
		s.carts[order.CartID] = cart
	}
	return cloneOrder(order), true, nil
}

func (s *Store) Refund(_ context.Context, orderID string, at time.Time) (shop.Order, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	order, ok := s.orders[orderID]
	if !ok {
		return shop.Order{}, shop.ErrNotFound
	}
	if order.Status != shop.OrderPaid {
		return shop.Order{}, shop.ErrNotRefundable
	}
	for _, line := range order.Lines {
		if s.enrollment(order.UserID, line.CourseSlug, line.TariffCode) < 0 {
			return shop.Order{}, shop.ErrNotRefundable
		}
	}
	for _, line := range order.Lines {
		i := s.enrollment(order.UserID, line.CourseSlug, line.TariffCode)
		if line.PreviousTariff != "" {
			s.enrollments[order.UserID][i].TariffCode = line.PreviousTariff
			continue
		}
		s.enrollments[order.UserID] = slices.Delete(s.enrollments[order.UserID], i, i+1)
	}
	order.Status, order.RefundedAt = shop.OrderRefunded, &at
	s.orders[orderID] = order
	for _, e := range slices.Clone(s.bonus) {
		if e.OrderID == orderID {
			e.Amount, e.Reason, e.CreatedAt = -e.Amount, "refund", at
			s.bonus = append(s.bonus, e)
		}
	}
	return cloneOrder(order), nil
}

func (s *Store) AllOrders(_ context.Context, query string, offset, limit int) ([]shop.AdminOrder, int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var found []shop.AdminOrder
	for _, id := range slices.Backward(s.orderIDs) {
		o := s.orders[id]
		email := s.users[o.UserID].Email
		if query == "" || o.ID == query || strings.Contains(strings.ToLower(email), strings.ToLower(query)) {
			found = append(found, shop.AdminOrder{Order: cloneOrder(o), Email: email})
		}
	}
	return found[min(offset, len(found)):min(offset+limit, len(found))], len(found), nil
}

func (s *Store) Spent(_ context.Context, userID string) (int64, int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	kopecks, orders := s.paid(userID)
	return kopecks, orders, nil
}

func (s *Store) BonusEntries(_ context.Context, userID string) ([]shop.BonusEntry, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []shop.BonusEntry
	for _, e := range slices.Backward(s.bonus) {
		if e.UserID == userID {
			out = append(out, e)
		}
	}
	return out, nil
}

func (s *Store) ReferralCode(_ context.Context, userID, fresh string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if code, ok := s.referrals[userID]; ok {
		return code, nil
	}
	s.referrals[userID] = fresh
	return fresh, nil
}

func (s *Store) Inviter(_ context.Context, code string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for userID, c := range s.referrals {
		if c == code {
			return userID, nil
		}
	}
	return "", shop.ErrNotFound
}

func (s *Store) Promocode(_ context.Context, code string) (shop.Promocode, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.promocodes[code]
	if !ok {
		return shop.Promocode{}, shop.ErrUnknownPromo
	}
	p.Uses = s.uses(code)
	return p, nil
}

func (s *Store) Promocodes(context.Context) ([]shop.Promocode, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []shop.Promocode
	for _, code := range slices.Sorted(maps.Keys(s.promocodes)) {
		p := s.promocodes[code]
		p.Uses = s.uses(code)
		out = append(out, p)
	}
	return out, nil
}

func (s *Store) SavePromocode(_ context.Context, p shop.Promocode) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.promocodes[p.Code] = p
	return nil
}

func (s *Store) Enrollments(_ context.Context, userID string) ([]shop.Enrollment, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.enrollments[userID]), nil
}

func (s *Store) Progress(_ context.Context, userID, slug string) (map[int]shop.LessonProgress, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return maps.Clone(s.progress[userID+"/"+slug]), nil
}

func (s *Store) SaveProgress(_ context.Context, userID, slug string, lesson int, p shop.LessonProgress) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	key := userID + "/" + slug
	if s.progress[key] == nil {
		s.progress[key] = map[int]shop.LessonProgress{}
	}
	s.progress[key][lesson] = p
	return nil
}
