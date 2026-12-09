package shop

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"levelvan/api/internal/account"
	"levelvan/api/internal/catalog"
)

var paymentMethods = []string{"card_ru", "card_foreign", "split", "dolyame"}

type CartLine struct {
	Course     catalog.CourseCard `json:"course"`
	TariffCode string             `json:"tariffCode"`
	TariffName string             `json:"tariffName"`
	Price      catalog.Price      `json:"price"`
	Owned      bool               `json:"owned"`
}

type CartView struct {
	ID       string     `json:"id"`
	Items    []CartLine `json:"items"`
	Subtotal int64      `json:"subtotal"`
	Discounts
	// PromoIdle: промокод принят, но скидка акции выгоднее и действует она.
	PromoIdle bool  `json:"promoIdle"`
	Total     int64 `json:"total"`
	inviterID string
	// amounts — цены строк до списания бонусов.
	amounts []int64
}

type Service struct {
	repo    Repository
	courses Courses
	now     func() time.Time
	// Notify получает события для писем; nil — писем нет.
	Notify Notifier
}

func NewService(repo Repository, courses Courses, now func() time.Time) *Service {
	return &Service{repo: repo, courses: courses, now: now}
}

func (s *Service) CreateCart(ctx context.Context) (CartView, error) {
	cart := Cart{ID: account.NewID()}
	if err := s.repo.CreateCart(ctx, cart); err != nil {
		return CartView{}, err
	}
	return s.view(ctx, cart, "")
}

// Cart: userID пуст для гостя.
func (s *Service) Cart(ctx context.Context, id, userID string) (CartView, error) {
	cart, err := s.repo.Cart(ctx, id)
	if err != nil {
		return CartView{}, err
	}
	return s.view(ctx, cart, userID)
}

func (s *Service) owned(ctx context.Context, userID string) (map[string]Enrollment, error) {
	out := map[string]Enrollment{}
	if userID == "" {
		return out, nil
	}
	list, err := s.repo.Enrollments(ctx, userID)
	for _, e := range list {
		out[e.CourseSlug] = e
	}
	return out, err
}

func (s *Service) tariff(ctx context.Context, slug, code string) (catalog.CourseDetail, catalog.TariffView, error) {
	course, err := s.courses.Product(ctx, slug)
	if errors.Is(err, catalog.ErrNotFound) {
		return course, catalog.TariffView{}, ErrUnknownTariff
	}
	if err != nil {
		return course, catalog.TariffView{}, err
	}
	for _, t := range course.Tariffs {
		if t.Code == code {
			return course, t, nil
		}
	}
	return course, catalog.TariffView{}, ErrUnknownTariff
}

func (s *Service) view(ctx context.Context, cart Cart, userID string) (CartView, error) {
	owned, err := s.owned(ctx, userID)
	if err != nil {
		return CartView{}, err
	}
	v := CartView{ID: cart.ID, Items: []CartLine{}}
	v.Promocode = cart.Promocode
	promo, err := s.courses.Promo(ctx)
	if err != nil {
		return CartView{}, err
	}
	for _, item := range cart.Items {
		course, tariff, err := s.tariff(ctx, item.CourseSlug, item.TariffCode)
		if errors.Is(err, ErrUnknownTariff) {
			continue // курс сняли с продажи, пока он лежал в корзине
		}
		if err != nil {
			return CartView{}, err
		}
		_, has := owned[item.CourseSlug]
		v.Items = append(v.Items, CartLine{
			Course: course.CourseCard, TariffCode: tariff.Code, TariffName: tariff.Name,
			Price: tariff.Price, Owned: has,
		})
	}

	// Чем больше курсов в заказе, тем больше скидка на каждый; записи в счёт не идут.
	courses := 0
	for _, line := range v.Items {
		if line.Course.Kind == catalog.KindCourse {
			courses++
		}
	}
	lines := make([]quoteLine, len(v.Items))
	for i, line := range v.Items {
		if line.Course.Kind == catalog.KindCourse {
			v.Items[i].Price = line.Price.Discounted(promo.ForCourses(courses))
		}
		v.Subtotal += v.Items[i].Price.BaseAmount
		lines[i] = quoteLine{
			base: v.Items[i].Price.BaseAmount, sale: v.Items[i].Price.BaseAmount - v.Items[i].Price.Amount,
			course: line.Course.Kind == catalog.KindCourse,
		}
	}

	terms, err := s.terms(ctx, cart, userID)
	if err != nil {
		return CartView{}, err
	}
	amounts, applied, idle := quote(lines, terms)
	v.Discounts, v.PromoIdle, v.amounts = applied, idle, amounts
	if v.Promocode == "" {
		v.Promocode = cart.Promocode
	}
	if v.FriendDiscount > 0 {
		v.inviterID = terms.inviterID
	}
	for i := range v.Items {
		v.Total += amounts[i]
	}
	v.Total -= v.BonusSpent
	return v, nil
}

// terms — что положено этому покупателю: промокод, лояльность, скидка друга, бонусы.
func (s *Service) terms(ctx context.Context, cart Cart, userID string) (terms, error) {
	var t terms
	orders := 0
	if userID != "" {
		spent, n, err := s.repo.Spent(ctx, userID)
		if err != nil {
			return t, err
		}
		orders = n
		t.loyalty = levelFor(spent).Percent
		if t.bonus, err = s.balance(ctx, userID); err != nil {
			return t, err
		}
	}
	if cart.Promocode != "" {
		p, err := s.repo.Promocode(ctx, cart.Promocode)
		switch {
		case errors.Is(err, ErrUnknownPromo):
		case err != nil:
			return t, err
		case p.usable(s.now(), orders):
			t.promo = &p
		}
	}
	if cart.FriendCode != "" && orders == 0 {
		inviter, err := s.repo.Inviter(ctx, cart.FriendCode)
		switch {
		case errors.Is(err, ErrNotFound):
		case err != nil:
			return t, err
		case inviter != userID:
			t.inviterID = inviter
		}
	}
	return t, nil
}

// AddItem кладёт курс в корзину; повторное добавление меняет тариф.
func (s *Service) AddItem(ctx context.Context, cartID, userID, slug, tariffCode string) (CartView, error) {
	if _, _, err := s.tariff(ctx, slug, tariffCode); err != nil {
		return CartView{}, err
	}
	owned, err := s.owned(ctx, userID)
	if err != nil {
		return CartView{}, err
	}
	if _, has := owned[slug]; has {
		return CartView{}, ErrAlreadyOwned
	}
	cart, err := s.repo.UpdateCart(ctx, cartID, func(c *Cart) {
		item := CartItem{CourseSlug: slug, TariffCode: tariffCode}
		if i := slices.IndexFunc(c.Items, func(x CartItem) bool { return x.CourseSlug == slug }); i >= 0 {
			c.Items[i] = item
			return
		}
		c.Items = append(c.Items, item)
	})
	if err != nil {
		return CartView{}, err
	}
	return s.view(ctx, cart, userID)
}

func (s *Service) RemoveItem(ctx context.Context, cartID, userID, slug string) (CartView, error) {
	cart, err := s.repo.UpdateCart(ctx, cartID, func(c *Cart) {
		c.Items = slices.DeleteFunc(c.Items, func(x CartItem) bool { return x.CourseSlug == slug })
	})
	if err != nil {
		return CartView{}, err
	}
	return s.view(ctx, cart, userID)
}

// SetPromocode с пустым кодом снимает промокод.
func (s *Service) SetPromocode(ctx context.Context, cartID, userID, code string) (CartView, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code != "" {
		p, err := s.repo.Promocode(ctx, code)
		if err != nil {
			return CartView{}, err
		}
		orders := 0
		if userID != "" {
			if _, orders, err = s.repo.Spent(ctx, userID); err != nil {
				return CartView{}, err
			}
		}
		if p.FirstOrderOnly && orders > 0 {
			return CartView{}, ErrPromoNotFirst
		}
		if !p.usable(s.now(), orders) {
			return CartView{}, ErrUnknownPromo
		}
	}
	cart, err := s.repo.UpdateCart(ctx, cartID, func(c *Cart) { c.Promocode = code })
	if err != nil {
		return CartView{}, err
	}
	return s.view(ctx, cart, userID)
}

// SetFriend запоминает код из личной ссылки. Незнакомый или свой код просто не
// даст скидки: ссылка не повод показывать покупателю ошибку.
func (s *Service) SetFriend(ctx context.Context, cartID, userID, code string) (CartView, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if len(code) > 32 {
		code = ""
	}
	cart, err := s.repo.UpdateCart(ctx, cartID, func(c *Cart) { c.FriendCode = code })
	if err != nil {
		return CartView{}, err
	}
	return s.view(ctx, cart, userID)
}

func (s *Service) CreateOrder(ctx context.Context, userID, cartID string) (Order, error) {
	cart, err := s.repo.Cart(ctx, cartID)
	if err != nil {
		return Order{}, err
	}
	v, err := s.view(ctx, cart, userID)
	if err != nil {
		return Order{}, err
	}
	if len(v.Items) == 0 {
		return Order{}, ErrEmptyCart
	}
	order := Order{
		ID: account.NewID(), UserID: userID, CartID: cartID,
		Discounts: v.Discounts, InviterID: v.inviterID, Total: v.Total,
		Status: OrderPending, CreatedAt: s.now(),
	}
	if v.PromoDiscount == 0 {
		order.Promocode = "" // неиспользованный код не расходуется
	}
	for _, line := range v.Items {
		if line.Owned {
			return Order{}, ErrAlreadyOwned
		}
		order.Lines = append(order.Lines, OrderLine{
			CourseSlug: line.Course.Slug, Title: line.Course.Title,
			TariffCode: line.TariffCode, TariffName: line.TariffName,
		})
	}
	for i := range order.Lines {
		order.Lines[i].Amount = v.amounts[i]
	}
	return s.place(ctx, order)
}

// place сохраняет заказ; бесплатный оплачивать нечем, доступ выдаётся сразу.
func (s *Service) place(ctx context.Context, order Order) (Order, error) {
	if err := s.repo.CreateOrder(ctx, order); err != nil {
		return Order{}, err
	}
	if order.Total > 0 {
		return order, nil
	}
	return s.complete(ctx, order.ID, "free")
}

// Order отдаёт только свой заказ: чужой выглядит как отсутствующий.
func (s *Service) Order(ctx context.Context, userID, orderID string) (Order, error) {
	order, err := s.repo.Order(ctx, orderID)
	if err == nil && order.UserID != userID {
		return Order{}, ErrNotFound
	}
	return order, err
}

func (s *Service) Orders(ctx context.Context, userID string) ([]Order, error) {
	return s.repo.OrdersByUser(ctx, userID)
}
