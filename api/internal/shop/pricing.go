package shop

import "time"

// Правила скидок. Откуда они и что придумано — docs/server-logic.md.

// Level — ступень программы лояльности.
type Level struct {
	Percent int `json:"percent"`
	// From — с какой суммы покупок, в копейках.
	From int64 `json:"from"`
}

// Levels взяты из window.loyaltyProgram действующего сайта.
var Levels = []Level{
	{0, 0}, {2, 1_00}, {3, 3001_00}, {4, 7001_00}, {5, 12001_00},
	{6, 22001_00}, {7, 37001_00}, {8, 57001_00}, {9, 85001_00}, {10, 130001_00},
}

// FriendBonus: столько получает друг скидкой и пригласивший бонусом.
const FriendBonus = 700_00

func levelFor(spent int64) Level {
	level := Levels[0]
	for _, l := range Levels {
		if spent >= l.From {
			level = l
		}
	}
	return level
}

type Promocode struct {
	Code string `json:"code"`
	// Kind: percent или amount.
	Kind string `json:"kind"`
	// Value — процент или копейки.
	Value     int64      `json:"value"`
	ExpiresAt *time.Time `json:"expiresAt"`
	// MaxUses 0 — без ограничения.
	MaxUses        int  `json:"maxUses"`
	FirstOrderOnly bool `json:"firstOrderOnly"`
	Active         bool `json:"active"`
	Uses           int  `json:"uses"`
}

func (p Promocode) usable(now time.Time, userOrders int) bool {
	return p.Active && (p.ExpiresAt == nil || now.Before(*p.ExpiresAt)) &&
		(p.MaxUses == 0 || p.Uses < p.MaxUses) && !(p.FirstOrderOnly && userOrders > 0)
}

// Discounts — из чего сложилась цена заказа.
type Discounts struct {
	// SaleDiscount и PromoDiscount не складываются: действует что-то одно.
	SaleDiscount    int64  `json:"saleDiscount"`
	Promocode       string `json:"promocode"`
	PromoDiscount   int64  `json:"promoDiscount"`
	LoyaltyPercent  int    `json:"loyaltyPercent"`
	LoyaltyDiscount int64  `json:"loyaltyDiscount"`
	FriendDiscount  int64  `json:"friendDiscount"`
	BonusSpent      int64  `json:"bonusSpent"`
}

type quoteLine struct {
	// base — цена без скидок, sale — скидка акции на неё.
	base, sale int64
	course     bool
}

type terms struct {
	promo     *Promocode
	loyalty   int
	inviterID string
	bonus     int64
}

// percentOf округляет скидку вниз до целого рубля.
func percentOf(amount int64, percent int64) int64 {
	d := amount * percent / 100
	return d - d%100
}

// quote возвращает цену каждой строки до списания бонусов и разбор скидок.
// idle: промокод есть, но акция выгоднее.
func quote(lines []quoteLine, t terms) (amounts []int64, d Discounts, idle bool) {
	var sale, promo int64
	byPromo := make([]int64, len(lines))
	left := int64(0)
	if t.promo != nil {
		left = t.promo.Value
	}
	for i, l := range lines {
		sale += l.sale
		switch {
		case t.promo == nil:
		case t.promo.Kind == "percent":
			byPromo[i] = percentOf(l.base, t.promo.Value)
		default:
			byPromo[i] = min(left, l.base)
			left -= byPromo[i]
		}
		promo += byPromo[i]
	}
	usePromo := t.promo != nil && promo > sale
	if usePromo {
		d.Promocode, d.PromoDiscount = t.promo.Code, promo
	} else {
		d.SaleDiscount = sale
		idle = t.promo != nil
		if idle {
			d.Promocode = t.promo.Code
		}
	}
	d.LoyaltyPercent = t.loyalty

	friend := int64(0)
	if t.inviterID != "" {
		friend = FriendBonus
	}
	total := int64(0)
	for i, l := range lines {
		amount := l.base - l.sale
		if usePromo {
			amount = l.base - byPromo[i]
		}
		loyalty := min(percentOf(l.base, int64(t.loyalty)), amount)
		amount -= loyalty
		d.LoyaltyDiscount += loyalty
		// скидка друга — на один курс
		if friend > 0 && l.course {
			off := min(friend, amount)
			amount -= off
			d.FriendDiscount, friend = off, 0
		}
		amounts = append(amounts, amount)
		total += amount
	}
	d.BonusSpent = max(0, min(t.bonus, total))
	return amounts, d, idle
}
