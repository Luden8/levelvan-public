package shop

import (
	"context"
	"errors"
	"slices"

	"levelvan/api/internal/account"
	"levelvan/api/internal/catalog"
)

// Notifier получает события, о которых пишут письма.
type Notifier interface {
	OrderPaid(ctx context.Context, o Order)
	OrderRefunded(ctx context.Context, o Order)
	BonusEarned(ctx context.Context, userID string, amount int64)
}

func (s *Service) complete(ctx context.Context, orderID, method string) (Order, error) {
	order, paidNow, err := s.repo.CompletePayment(ctx, orderID, method, s.now())
	if err == nil && paidNow && s.Notify != nil {
		s.Notify.OrderPaid(ctx, order)
		if order.InviterID != "" && order.FriendDiscount > 0 {
			s.Notify.BonusEarned(ctx, order.InviterID, FriendBonus)
		}
	}
	return order, err
}

// CheckPayment проверяет то, что выбрал покупатель, до обращения к платёжному сервису.
func (s *Service) CheckPayment(ctx context.Context, userID, orderID, method string) (Order, error) {
	order, err := s.Order(ctx, userID, orderID)
	if err != nil {
		return Order{}, err
	}
	if !slices.Contains(paymentMethods, method) {
		return Order{}, ErrUnknownMethod
	}
	return order, nil
}

// Confirm — платёжный сервис сообщил об успешной оплате. Повторы безвредны.
func (s *Service) Confirm(ctx context.Context, orderID, method string, amount int64) (Order, error) {
	order, err := s.repo.Order(ctx, orderID)
	if err != nil {
		return Order{}, err
	}
	if !slices.Contains(paymentMethods, method) {
		return Order{}, ErrUnknownMethod
	}
	if order.Status != OrderPending {
		return order, nil
	}
	if amount != order.Total {
		return Order{}, ErrAmountMismatch
	}
	return s.complete(ctx, orderID, method)
}

// Refund — возврат денег: доступ закрывается. Повторы безвредны.
func (s *Service) Refund(ctx context.Context, orderID string) (Order, error) {
	order, err := s.repo.Order(ctx, orderID)
	if err != nil || order.Status == OrderRefunded {
		return order, err
	}
	if order, err = s.repo.Refund(ctx, orderID, s.now()); err == nil && s.Notify != nil {
		s.Notify.OrderRefunded(ctx, order)
	}
	return order, err
}

// longer: forever (-1) длиннее любого срока.
func longer(a, b int) bool {
	return a == -1 || (b != -1 && a >= b)
}

// Upgrades — тарифы, на которые можно перейти, с доплатой в Price.Amount.
func (s *Service) Upgrades(ctx context.Context, userID, slug string) ([]catalog.TariffView, error) {
	owned, err := s.owned(ctx, userID)
	if err != nil {
		return nil, err
	}
	e, ok := owned[slug]
	if !ok {
		return nil, ErrNotFound
	}
	course, current, err := s.tariff(ctx, slug, e.TariffCode)
	if errors.Is(err, ErrUnknownTariff) {
		return []catalog.TariffView{}, nil
	}
	if err != nil {
		return nil, err
	}
	out := []catalog.TariffView{}
	for _, t := range course.Tariffs {
		extra := t.Price.Amount - current.Price.Amount
		if t.Code == current.Code || extra <= 0 || !longer(t.Period, current.Period) {
			continue
		}
		t.Price = catalog.Price{Amount: extra, BaseAmount: t.Price.BaseAmount - current.Price.BaseAmount, DiscountPercent: t.Price.DiscountPercent}
		out = append(out, t)
	}
	return out, nil
}

// Upgrade оформляет заказ на доплату. Бонусы списываются, прочие скидки нет:
// разница уже посчитана по ценам со скидкой акции.
func (s *Service) Upgrade(ctx context.Context, userID, slug, tariffCode string) (Order, error) {
	options, err := s.Upgrades(ctx, userID, slug)
	if err != nil {
		return Order{}, err
	}
	i := slices.IndexFunc(options, func(t catalog.TariffView) bool { return t.Code == tariffCode })
	if i < 0 {
		return Order{}, ErrUnknownTariff
	}
	owned, err := s.owned(ctx, userID)
	if err != nil {
		return Order{}, err
	}
	course, err := s.courses.Product(ctx, slug)
	if err != nil {
		return Order{}, err
	}
	bonus, err := s.balance(ctx, userID)
	if err != nil {
		return Order{}, err
	}
	extra := options[i].Price.Amount
	spent := max(0, min(bonus, extra))
	return s.place(ctx, Order{
		ID: account.NewID(), UserID: userID, Status: OrderPending, CreatedAt: s.now(),
		Discounts: Discounts{BonusSpent: spent}, Total: extra - spent,
		Lines: []OrderLine{{
			CourseSlug: slug, Title: course.Title, TariffCode: tariffCode, TariffName: options[i].Name,
			Amount: extra, PreviousTariff: owned[slug].TariffCode,
		}},
	})
}
