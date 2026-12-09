package pgstore

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"levelvan/api/internal/shop"
)

type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func (s *Store) CreateCart(ctx context.Context, c shop.Cart) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO carts (id, promocode, friend_code) VALUES ($1, $2, $3)`, c.ID, c.Promocode, c.FriendCode); err != nil {
			return err
		}
		return writeCartItems(ctx, tx, c)
	})
}

// loadCart с lock=" FOR UPDATE" держит строку корзины до конца транзакции.
func loadCart(ctx context.Context, q querier, id, lock string) (shop.Cart, error) {
	c := shop.Cart{ID: id}
	if err := q.QueryRow(ctx, `SELECT promocode, friend_code FROM carts WHERE id = $1`+lock, id).Scan(&c.Promocode, &c.FriendCode); err != nil {
		return shop.Cart{}, notFound(err, shop.ErrNotFound)
	}
	rows, err := q.Query(ctx, `SELECT course_slug, tariff_code FROM cart_items WHERE cart_id = $1 ORDER BY position`, id)
	if err != nil {
		return shop.Cart{}, err
	}
	c.Items, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (i shop.CartItem, err error) {
		err = row.Scan(&i.CourseSlug, &i.TariffCode)
		return i, err
	})
	return c, err
}

func writeCartItems(ctx context.Context, tx pgx.Tx, c shop.Cart) error {
	if _, err := tx.Exec(ctx, `DELETE FROM cart_items WHERE cart_id = $1`, c.ID); err != nil {
		return err
	}
	for position, item := range c.Items {
		_, err := tx.Exec(ctx, `INSERT INTO cart_items (cart_id, course_slug, tariff_code, position) VALUES ($1, $2, $3, $4)`,
			c.ID, item.CourseSlug, item.TariffCode, position)
		if err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) Cart(ctx context.Context, id string) (shop.Cart, error) {
	return loadCart(ctx, s.pool, id, "")
}

func (s *Store) UpdateCart(ctx context.Context, id string, change func(*shop.Cart)) (cart shop.Cart, err error) {
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		if cart, err = loadCart(ctx, tx, id, " FOR UPDATE"); err != nil {
			return err
		}
		change(&cart)
		if _, err := tx.Exec(ctx, `UPDATE carts SET promocode = $2, friend_code = $3 WHERE id = $1`, id, cart.Promocode, cart.FriendCode); err != nil {
			return err
		}
		return writeCartItems(ctx, tx, cart)
	})
	return cart, err
}

func (s *Store) CreateOrder(ctx context.Context, o shop.Order) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			INSERT INTO orders (id, user_id, cart_id, promocode, promo_discount, total, status, method, created_at, paid_at,
				sale_discount, loyalty_percent, loyalty_discount, friend_discount, bonus_spent, inviter_id)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
			o.ID, o.UserID, o.CartID, o.Promocode, o.PromoDiscount, o.Total, o.Status, o.Method, o.CreatedAt, o.PaidAt,
			o.SaleDiscount, o.LoyaltyPercent, o.LoyaltyDiscount, o.FriendDiscount, o.BonusSpent, o.InviterID)
		if err != nil {
			return err
		}
		for position, l := range o.Lines {
			_, err := tx.Exec(ctx, `INSERT INTO order_lines (order_id, position, course_slug, title, tariff_code, tariff_name, amount, previous_tariff)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
				o.ID, position, l.CourseSlug, l.Title, l.TariffCode, l.TariffName, l.Amount, l.PreviousTariff)
			if err != nil {
				return err
			}
		}
		return nil
	})
}

const orderColumns = `
SELECT o.id, o.user_id, o.cart_id, o.promocode, o.promo_discount, o.total, o.status, o.method, o.created_at, o.paid_at,
       o.sale_discount, o.loyalty_percent, o.loyalty_discount, o.friend_discount, o.bonus_spent, o.inviter_id, o.refunded_at,
       coalesce((SELECT jsonb_agg(jsonb_build_object('courseSlug', l.course_slug, 'title', l.title, 'tariffCode', l.tariff_code,
                                                     'tariffName', l.tariff_name, 'amount', l.amount,
                                                     'previousTariff', l.previous_tariff) ORDER BY l.position)
                 FROM order_lines l WHERE l.order_id = o.id), '[]')`

const orderQuery = orderColumns + ` FROM orders o`

func orderFields(o *shop.Order) []any {
	return []any{&o.ID, &o.UserID, &o.CartID, &o.Promocode, &o.PromoDiscount, &o.Total, &o.Status, &o.Method,
		&o.CreatedAt, &o.PaidAt, &o.SaleDiscount, &o.LoyaltyPercent, &o.LoyaltyDiscount, &o.FriendDiscount,
		&o.BonusSpent, &o.InviterID, &o.RefundedAt, &o.Lines}
}

func scanOrder(row pgx.CollectableRow) (o shop.Order, err error) {
	err = row.Scan(orderFields(&o)...)
	return o, err
}

func loadOrder(ctx context.Context, q querier, id, lock string) (shop.Order, error) {
	rows, err := q.Query(ctx, orderQuery+` WHERE o.id = $1`+lock, id)
	if err != nil {
		return shop.Order{}, err
	}
	o, err := pgx.CollectExactlyOneRow(rows, scanOrder)
	return o, notFound(err, shop.ErrNotFound)
}

func (s *Store) Order(ctx context.Context, id string) (shop.Order, error) {
	return loadOrder(ctx, s.pool, id, "")
}

// OrdersByUser отдаёт заказы от новых к старым.
func (s *Store) OrdersByUser(ctx context.Context, userID string) ([]shop.Order, error) {
	return collect(ctx, s, scanOrder, orderQuery+` WHERE o.user_id = $1 ORDER BY o.number DESC`, userID)
}

func (s *Store) AllOrders(ctx context.Context, query string, offset, limit int) ([]shop.AdminOrder, int, error) {
	const match = ` FROM orders o JOIN users u ON u.id = o.user_id
		WHERE ($1 = '' OR strpos(lower(u.email), lower($1)) > 0 OR o.id = $1)`
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*)`+match, query).Scan(&total); err != nil {
		return nil, 0, err
	}
	items, err := collect(ctx, s, func(row pgx.CollectableRow) (o shop.AdminOrder, err error) {
		err = row.Scan(append(orderFields(&o.Order), &o.Email)...)
		return o, err
	}, orderColumns+`, u.email`+match+` ORDER BY o.number DESC OFFSET $2 LIMIT $3`, query, offset, limit)
	return items, total, err
}

// lockUser ставит в очередь всё, что тратит бонусы и права на первый заказ.
func lockUser(ctx context.Context, tx pgx.Tx, userID string) error {
	_, err := tx.Exec(ctx, `SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE`, userID)
	return err
}

// stillValid: не потрачены ли с оформления заказа бонусы, право первого заказа и промокод.
func stillValid(ctx context.Context, tx pgx.Tx, o shop.Order) error {
	var balance int64
	var paid int
	err := tx.QueryRow(ctx, `SELECT
		(SELECT coalesce(sum(amount), 0) FROM bonus_entries WHERE user_id = $1),
		(SELECT count(*) FROM orders WHERE user_id = $1 AND status = 'paid')`, o.UserID).Scan(&balance, &paid)
	if err != nil {
		return err
	}
	if o.BonusSpent > max(0, balance) || (o.FriendDiscount > 0 && paid > 0) {
		return shop.ErrOrderOutdated
	}
	if o.PromoDiscount == 0 {
		return nil
	}
	var maxUses, uses int
	var firstOnly bool
	if err := tx.QueryRow(ctx, `SELECT max_uses, first_order_only FROM promocodes WHERE code = $1 FOR UPDATE`, o.Promocode).
		Scan(&maxUses, &firstOnly); err != nil {
		return notFound(err, shop.ErrOrderOutdated)
	}
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM orders WHERE promocode = $1 AND promo_discount > 0 AND status = 'paid'`, o.Promocode).
		Scan(&uses); err != nil {
		return err
	}
	if (firstOnly && paid > 0) || (maxUses > 0 && uses >= maxUses) {
		return shop.ErrOrderOutdated
	}
	return nil
}

func addBonus(ctx context.Context, tx pgx.Tx, userID string, amount int64, reason, orderID string, at time.Time) error {
	_, err := tx.Exec(ctx, `INSERT INTO bonus_entries (user_id, amount, reason, order_id, created_at) VALUES ($1, $2, $3, $4, $5)`,
		userID, amount, reason, orderID, at)
	return err
}

func (s *Store) CompletePayment(ctx context.Context, orderID, method string, at time.Time) (order shop.Order, paidNow bool, err error) {
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		// Блокировка заказа ставит параллельные оплаты в очередь.
		if order, err = loadOrder(ctx, tx, orderID, " FOR UPDATE OF o"); err != nil {
			return err
		}
		if order.Status != shop.OrderPending {
			return nil
		}
		if err := lockUser(ctx, tx, order.UserID); err != nil {
			return err
		}
		if err := stillValid(ctx, tx, order); err != nil {
			return err
		}
		slugs := make([]string, 0, len(order.Lines))
		for _, line := range order.Lines {
			if line.PreviousTariff != "" {
				tag, err := tx.Exec(ctx, `UPDATE enrollments SET tariff_code = $4 WHERE user_id = $1 AND course_slug = $2 AND tariff_code = $3`,
					order.UserID, line.CourseSlug, line.PreviousTariff, line.TariffCode)
				if err != nil {
					return err
				}
				if tag.RowsAffected() == 0 {
					return shop.ErrOrderOutdated
				}
				continue
			}
			slugs = append(slugs, line.CourseSlug)
			_, err := tx.Exec(ctx, `INSERT INTO enrollments (user_id, course_slug, tariff_code, created_at) VALUES ($1, $2, $3, $4)`,
				order.UserID, line.CourseSlug, line.TariffCode, at)
			if isUniqueViolation(err) {
				return shop.ErrAlreadyOwned
			}
			if err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE orders SET status = $2, method = $3, paid_at = $4 WHERE id = $1`,
			orderID, shop.OrderPaid, method, at); err != nil {
			return err
		}
		if order.BonusSpent > 0 {
			if err := addBonus(ctx, tx, order.UserID, -order.BonusSpent, "spent", orderID, at); err != nil {
				return err
			}
		}
		if order.InviterID != "" && order.FriendDiscount > 0 {
			if err := addBonus(ctx, tx, order.InviterID, shop.FriendBonus, "invite", orderID, at); err != nil {
				return err
			}
		}
		// Сначала строка корзины, потом позиции: тот же порядок, что в UpdateCart, иначе взаимная блокировка.
		if _, err := tx.Exec(ctx, `UPDATE carts SET promocode = '' WHERE id = $1`, order.CartID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM cart_items WHERE cart_id = $1 AND course_slug = ANY($2)`, order.CartID, slugs); err != nil {
			return err
		}
		order.Status, order.Method, order.PaidAt = shop.OrderPaid, method, &at
		paidNow = true
		return nil
	})
	if err != nil {
		return shop.Order{}, false, err
	}
	return order, paidNow, nil
}

func (s *Store) Refund(ctx context.Context, orderID string, at time.Time) (order shop.Order, err error) {
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		if order, err = loadOrder(ctx, tx, orderID, " FOR UPDATE OF o"); err != nil {
			return err
		}
		if order.Status != shop.OrderPaid {
			return shop.ErrNotRefundable
		}
		if err := lockUser(ctx, tx, order.UserID); err != nil {
			return err
		}
		for _, line := range order.Lines {
			var tag pgconn.CommandTag
			// Тариф должен быть тем, что выдан этим заказом: иначе сначала возвращают повышение.
			if line.PreviousTariff != "" {
				tag, err = tx.Exec(ctx, `UPDATE enrollments SET tariff_code = $4 WHERE user_id = $1 AND course_slug = $2 AND tariff_code = $3`,
					order.UserID, line.CourseSlug, line.TariffCode, line.PreviousTariff)
			} else {
				tag, err = tx.Exec(ctx, `DELETE FROM enrollments WHERE user_id = $1 AND course_slug = $2 AND tariff_code = $3`,
					order.UserID, line.CourseSlug, line.TariffCode)
			}
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 0 {
				return shop.ErrNotRefundable
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE orders SET status = $2, refunded_at = $3 WHERE id = $1`, orderID, shop.OrderRefunded, at); err != nil {
			return err
		}
		// всё, что заказ дал или забрал, проводится обратно
		if _, err := tx.Exec(ctx, `INSERT INTO bonus_entries (user_id, amount, reason, order_id, created_at)
			SELECT user_id, -amount, 'refund', order_id, $2 FROM bonus_entries WHERE order_id = $1`, orderID, at); err != nil {
			return err
		}
		order.Status, order.RefundedAt = shop.OrderRefunded, &at
		return nil
	})
	if err != nil {
		return shop.Order{}, err
	}
	return order, nil
}

func (s *Store) Spent(ctx context.Context, userID string) (kopecks int64, orders int, err error) {
	err = s.pool.QueryRow(ctx, `SELECT coalesce(sum(total), 0), count(*) FROM orders WHERE user_id = $1 AND status = 'paid'`, userID).
		Scan(&kopecks, &orders)
	return kopecks, orders, err
}

func (s *Store) BonusEntries(ctx context.Context, userID string) ([]shop.BonusEntry, error) {
	return collect(ctx, s, func(row pgx.CollectableRow) (e shop.BonusEntry, err error) {
		err = row.Scan(&e.UserID, &e.Amount, &e.Reason, &e.OrderID, &e.CreatedAt)
		return e, err
	}, `SELECT user_id, amount, reason, order_id, created_at FROM bonus_entries WHERE user_id = $1 ORDER BY id DESC`, userID)
}

func (s *Store) ReferralCode(ctx context.Context, userID, fresh string) (code string, err error) {
	err = s.pool.QueryRow(ctx, `UPDATE users SET referral_code = coalesce(referral_code, $2) WHERE id = $1 RETURNING referral_code`,
		userID, fresh).Scan(&code)
	return code, notFound(err, shop.ErrNotFound)
}

func (s *Store) Inviter(ctx context.Context, code string) (userID string, err error) {
	err = s.pool.QueryRow(ctx, `SELECT id FROM users WHERE referral_code = $1`, code).Scan(&userID)
	return userID, notFound(err, shop.ErrNotFound)
}

const promoQuery = `SELECT p.code, p.kind, p.value, p.expires_at, p.max_uses, p.first_order_only, p.active,
	(SELECT count(*) FROM orders o WHERE o.promocode = p.code AND o.promo_discount > 0 AND o.status = 'paid')
	FROM promocodes p`

func scanPromo(row pgx.CollectableRow) (p shop.Promocode, err error) {
	err = row.Scan(&p.Code, &p.Kind, &p.Value, &p.ExpiresAt, &p.MaxUses, &p.FirstOrderOnly, &p.Active, &p.Uses)
	return p, err
}

func (s *Store) Promocode(ctx context.Context, code string) (shop.Promocode, error) {
	rows, err := s.pool.Query(ctx, promoQuery+` WHERE p.code = $1`, code)
	if err != nil {
		return shop.Promocode{}, err
	}
	p, err := pgx.CollectExactlyOneRow(rows, scanPromo)
	return p, notFound(err, shop.ErrUnknownPromo)
}

func (s *Store) Promocodes(ctx context.Context) ([]shop.Promocode, error) {
	return collect(ctx, s, scanPromo, promoQuery+` ORDER BY p.code`)
}

func (s *Store) SavePromocode(ctx context.Context, p shop.Promocode) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO promocodes (code, kind, value, expires_at, max_uses, first_order_only, active)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (code) DO UPDATE SET kind = excluded.kind, value = excluded.value, expires_at = excluded.expires_at,
			max_uses = excluded.max_uses, first_order_only = excluded.first_order_only, active = excluded.active`,
		p.Code, p.Kind, p.Value, p.ExpiresAt, p.MaxUses, p.FirstOrderOnly, p.Active)
	return err
}

func (s *Store) Enrollments(ctx context.Context, userID string) ([]shop.Enrollment, error) {
	return collect(ctx, s, func(row pgx.CollectableRow) (e shop.Enrollment, err error) {
		err = row.Scan(&e.UserID, &e.CourseSlug, &e.TariffCode, &e.CreatedAt)
		return e, err
	}, `SELECT user_id, course_slug, tariff_code, created_at FROM enrollments WHERE user_id = $1 ORDER BY created_at, course_slug`, userID)
}

func (s *Store) Progress(ctx context.Context, userID, slug string) (map[int]shop.LessonProgress, error) {
	rows, err := s.pool.Query(ctx, `SELECT lesson, position_sec, completed FROM lesson_progress WHERE user_id = $1 AND course_slug = $2`, userID, slug)
	if err != nil {
		return nil, err
	}
	out := map[int]shop.LessonProgress{}
	var lesson int
	var p shop.LessonProgress
	_, err = pgx.ForEachRow(rows, []any{&lesson, &p.PositionSec, &p.Completed}, func() error {
		out[lesson] = p
		return nil
	})
	return out, err
}

func (s *Store) SaveProgress(ctx context.Context, userID, slug string, lesson int, p shop.LessonProgress) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO lesson_progress (user_id, course_slug, lesson, position_sec, completed) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (user_id, course_slug, lesson) DO UPDATE SET position_sec = excluded.position_sec, completed = excluded.completed`,
		userID, slug, lesson, p.PositionSec, p.Completed)
	return err
}
