// Package mailer складывает письма в ящик исходящих и отправляет их, если задан
// почтовый сервер. Без него письма только видны в админке.
package mailer

import (
	"context"
	"fmt"
	"log/slog"
	"net/url"
	"regexp"
	"strings"
	"time"

	"levelvan/api/internal/account"
	"levelvan/api/internal/shop"
	"levelvan/api/internal/valid"
)

var resetToken = regexp.MustCompile(`token=\S+`)

// После стольких неудач письмо больше не пытаются отправить.
const maxAttempts = 5

type Mail struct {
	ID        int64      `json:"id"`
	To        string     `json:"to"`
	Subject   string     `json:"subject"`
	Body      string     `json:"body"`
	CreatedAt time.Time  `json:"createdAt"`
	SentAt    *time.Time `json:"sentAt"`
	Attempts  int        `json:"attempts"`
	Error     string     `json:"error"`
}

type Repository interface {
	AddMail(ctx context.Context, m Mail) error
	// Mails — последние письма, новые сначала.
	Mails(ctx context.Context, limit int) ([]Mail, error)
	UnsentMails(ctx context.Context, maxAttempts, limit int) ([]Mail, error)
	// MarkMail: с sentAt письмо отправлено, с failure — не вышло, попытка засчитана.
	MarkMail(ctx context.Context, id int64, sentAt *time.Time, failure string) error
	UserByID(ctx context.Context, id string) (account.User, error)
}

type Sender interface {
	Send(ctx context.Context, m Mail) error
}

type Service struct {
	repo Repository
	now  func() time.Time
	// site — адрес сайта для ссылок в письмах, без косой черты на конце.
	site string
	// RevealLinks показывает в админке ссылки восстановления пароля. Только на
	// локальном стенде без почты: иначе администратор вошёл бы в чужой аккаунт.
	RevealLinks bool
}

func NewService(repo Repository, now func() time.Time, site string) *Service {
	return &Service{repo: repo, now: now, site: strings.TrimRight(site, "/")}
}

var (
	_ shop.Notifier    = (*Service)(nil)
	_ account.Notifier = (*Service)(nil)
)

// put не возвращает ошибку: из-за письма не должны срываться оплата и регистрация.
func (s *Service) put(ctx context.Context, to, subject, body string) {
	body += "\n\n—\nLevel One\n" + s.site
	if err := s.repo.AddMail(ctx, Mail{To: to, Subject: subject, Body: body, CreatedAt: s.now()}); err != nil {
		slog.Error("mail was not queued", "subject", subject, "error", err)
	}
}

func (s *Service) toUser(ctx context.Context, userID, subject string, body func(account.User) string) {
	user, err := s.repo.UserByID(ctx, userID)
	if err != nil {
		slog.Error("mail recipient not found", "subject", subject, "error", err)
		return
	}
	s.put(ctx, user.Email, subject, body(user))
}

func rubles(kopecks int64) string { return fmt.Sprintf("%d ₽", kopecks/100) }

func lines(o shop.Order) string {
	var b strings.Builder
	for _, l := range o.Lines {
		fmt.Fprintf(&b, "• %s, тариф «%s» — %s\n", l.Title, l.TariffName, rubles(l.Amount))
	}
	return b.String()
}

func (s *Service) Welcome(ctx context.Context, u account.User) {
	s.put(ctx, u.Email, "Добро пожаловать в Level One",
		fmt.Sprintf("Здравствуйте, %s!\n\nВы зарегистрировались на Level One. Купленные курсы будут здесь:\n%s/account", u.Name, s.site))
}

func (s *Service) PasswordReset(ctx context.Context, u account.User, token string) {
	s.put(ctx, u.Email, "Восстановление пароля",
		fmt.Sprintf("Здравствуйте, %s!\n\nЧтобы задать новый пароль, откройте ссылку в течение часа:\n%s/password/reset?token=%s\n\nЕсли вы этого не просили, просто удалите письмо.",
			u.Name, s.site, url.QueryEscape(token)))
}

func (s *Service) OrderPaid(ctx context.Context, o shop.Order) {
	s.toUser(ctx, o.UserID, "Оплата прошла: доступ открыт", func(u account.User) string {
		paid := rubles(o.Total)
		if o.BonusSpent > 0 {
			paid += fmt.Sprintf(" (ещё %s списано бонусами)", rubles(o.BonusSpent))
		}
		return fmt.Sprintf("Здравствуйте, %s!\n\nВы оплатили:\n%s\nИтого: %s\n\nКурсы в личном кабинете:\n%s/account", u.Name, lines(o), paid, s.site)
	})
}

func (s *Service) OrderRefunded(ctx context.Context, o shop.Order) {
	s.toUser(ctx, o.UserID, "Возврат оформлен", func(u account.User) string {
		return fmt.Sprintf("Здравствуйте, %s!\n\nМы оформили возврат на %s:\n%s\nДоступ по этому заказу закрыт.", u.Name, rubles(o.Total), lines(o))
	})
}

func (s *Service) BonusEarned(ctx context.Context, userID string, amount int64) {
	s.toUser(ctx, userID, "Вам начислен бонус", func(u account.User) string {
		return fmt.Sprintf("Здравствуйте, %s!\n\nДруг оплатил курс по вашей ссылке. Вам начислено %s, они спишутся при следующей покупке.", u.Name, rubles(amount))
	})
}

func (s *Service) Recent(ctx context.Context) ([]Mail, error) {
	mails, err := s.repo.Mails(ctx, 100)
	if !s.RevealLinks {
		for i := range mails {
			mails[i].Body = resetToken.ReplaceAllString(mails[i].Body, "token=скрыт")
		}
	}
	return valid.OrEmpty(mails), err
}

// Deliver отправляет накопившееся.
func (s *Service) Deliver(ctx context.Context, sender Sender) error {
	mails, err := s.repo.UnsentMails(ctx, maxAttempts, 50)
	if err != nil {
		return err
	}
	for _, m := range mails {
		var sentAt *time.Time
		failure := ""
		if err := sender.Send(ctx, m); err != nil {
			failure = err.Error()
			slog.Warn("mail was not sent", "id", m.ID, "error", err)
		} else {
			now := s.now()
			sentAt = &now
		}
		if err := s.repo.MarkMail(ctx, m.ID, sentAt, failure); err != nil {
			return err
		}
	}
	return nil
}
