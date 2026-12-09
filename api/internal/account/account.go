// Package account отвечает за регистрацию, вход и сессии.
package account

import (
	"context"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"net/mail"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"levelvan/api/internal/valid"
)

var (
	ErrNotFound        = errors.New("user or session not found")
	ErrEmailTaken      = errors.New("email already registered")
	ErrBadCredentials  = errors.New("wrong email or password")
	ErrTooManyAttempts = errors.New("too many failed attempts")
	ErrUnauthorized    = errors.New("unauthorized")
)

type User struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
	Phone string `json:"phone"`
	// Admin открывает админку. Выдаётся только командой на сервере.
	Admin bool `json:"admin"`

	PasswordHash []byte    `json:"-"`
	PasswordSalt []byte    `json:"-"`
	CreatedAt    time.Time `json:"-"`
}

// Session хранит только хеш токена: утечка хранилища не даёт войти.
type Session struct {
	TokenHash string
	UserID    string
	ExpiresAt time.Time
}

type Repository interface {
	// CreateUser возвращает ErrEmailTaken, проверка и вставка атомарны.
	CreateUser(ctx context.Context, u User) error
	UserByEmail(ctx context.Context, email string) (User, error)
	UserByID(ctx context.Context, id string) (User, error)
	// SetAdmin возвращает ErrNotFound для незнакомого адреса.
	SetAdmin(ctx context.Context, email string, admin bool) error
	SaveSession(ctx context.Context, s Session) error
	SessionByHash(ctx context.Context, hash string) (Session, error)
	DeleteSession(ctx context.Context, hash string) error
	// SaveReset заменяет прежнюю ссылку восстановления этого пользователя.
	SaveReset(ctx context.Context, tokenHash, userID string, expires time.Time) error
	// ResetPassword одной операцией гасит ссылку, меняет пароль и закрывает все
	// сессии. ErrNotFound, если ссылки нет или она протухла.
	ResetPassword(ctx context.Context, tokenHash string, now time.Time, hash, salt []byte) error
}

type Token struct {
	Value     string    `json:"token"`
	ExpiresAt time.Time `json:"expiresAt"`
}

type Registration struct {
	Name                 string `json:"name"`
	Email                string `json:"email"`
	Phone                string `json:"phone"`
	Password             string `json:"password"`
	AcceptTerms          bool   `json:"acceptTerms"`
	AcceptDataProcessing bool   `json:"acceptDataProcessing"`
}

const (
	// DefaultIterations — рекомендация OWASP для PBKDF2-HMAC-SHA256.
	DefaultIterations = 600_000

	maxFailures   = 5
	failureWindow = 15 * time.Minute
	shortSession  = 24 * time.Hour
	longSession   = 30 * 24 * time.Hour
)

type Service struct {
	repo       Repository
	now        func() time.Time
	iterations int
	// Notify получает события для писем; nil — писем нет.
	Notify Notifier

	mu       sync.Mutex
	failures map[string][]time.Time
}

func NewService(repo Repository, now func() time.Time, iterations int) *Service {
	return &Service{repo: repo, now: now, iterations: iterations, failures: map[string][]time.Time{}}
}

// NewID возвращает случайный идентификатор, который нельзя угадать.
func NewID() string { return rand.Text() }

func NormalizeEmail(email string) (string, bool) {
	email = strings.ToLower(strings.TrimSpace(email))
	addr, err := mail.ParseAddress(email)
	if err != nil || addr.Address != email || len(email) > 254 {
		return "", false
	}
	if _, domain, _ := strings.Cut(email, "@"); !strings.Contains(domain, ".") {
		return "", false
	}
	return email, true
}

func (s *Service) Register(ctx context.Context, r Registration) (User, Token, error) {
	name := strings.TrimSpace(r.Name)
	if n := utf8.RuneCountInString(name); n < 2 || n > 100 {
		return User{}, Token{}, valid.FieldError{Field: "name"}
	}
	email, ok := NormalizeEmail(r.Email)
	if !ok {
		return User{}, Token{}, valid.FieldError{Field: "email"}
	}
	phone := strings.TrimSpace(r.Phone)
	if len(phone) > 32 || strings.Trim(phone, "+0123456789 ()-") != "" {
		return User{}, Token{}, valid.FieldError{Field: "phone"}
	}
	if !validPassword(r.Password) {
		return User{}, Token{}, valid.FieldError{Field: "password"}
	}
	if !r.AcceptTerms || !r.AcceptDataProcessing {
		return User{}, Token{}, valid.FieldError{Field: "consent"}
	}

	salt := make([]byte, 16)
	rand.Read(salt)
	hash, err := s.hash(r.Password, salt)
	if err != nil {
		return User{}, Token{}, err
	}
	user := User{ID: NewID(), Name: name, Email: email, Phone: phone, PasswordHash: hash, PasswordSalt: salt, CreatedAt: s.now()}
	if err := s.repo.CreateUser(ctx, user); err != nil {
		return User{}, Token{}, err
	}
	if s.Notify != nil {
		s.Notify.Welcome(ctx, user)
	}
	token, err := s.startSession(ctx, user.ID, longSession)
	return user, token, err
}

func (s *Service) Login(ctx context.Context, email, password string, remember bool) (User, Token, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	if len(email) > 254 || len(password) > 128 {
		return User{}, Token{}, ErrBadCredentials
	}
	if !s.allowAttempt(email) {
		return User{}, Token{}, ErrTooManyAttempts
	}

	user, err := s.repo.UserByEmail(ctx, email)
	found := err == nil
	if err != nil && !errors.Is(err, ErrNotFound) {
		return User{}, Token{}, err
	}
	// Хеш считается и для незнакомого адреса, чтобы время ответа не выдавало его.
	salt := user.PasswordSalt
	if !found {
		salt = make([]byte, 16)
	}
	hash, err := s.hash(password, salt)
	if err != nil {
		return User{}, Token{}, err
	}
	if !found || subtle.ConstantTimeCompare(hash, user.PasswordHash) != 1 {
		return User{}, Token{}, ErrBadCredentials
	}

	s.mu.Lock()
	delete(s.failures, email)
	s.mu.Unlock()
	ttl := shortSession
	if remember {
		ttl = longSession
	}
	token, err := s.startSession(ctx, user.ID, ttl)
	return user, token, err
}

// allowAttempt засчитывает попытку заранее, чтобы параллельные запросы не обошли лимит.
func (s *Service) allowAttempt(email string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	cutoff := s.now().Add(-failureWindow)
	recent := s.failures[email][:0]
	for _, t := range s.failures[email] {
		if t.After(cutoff) {
			recent = append(recent, t)
		}
	}
	if len(recent) >= maxFailures {
		s.failures[email] = recent
		return false
	}
	s.failures[email] = append(recent, s.now())
	return true
}

func (s *Service) Authenticate(ctx context.Context, token string) (User, error) {
	if token == "" {
		return User{}, ErrUnauthorized
	}
	session, err := s.repo.SessionByHash(ctx, tokenHash(token))
	if errors.Is(err, ErrNotFound) {
		return User{}, ErrUnauthorized
	}
	if err != nil {
		return User{}, err
	}
	if !s.now().Before(session.ExpiresAt) {
		return User{}, ErrUnauthorized
	}
	return s.repo.UserByID(ctx, session.UserID)
}

func (s *Service) Logout(ctx context.Context, token string) error {
	return s.repo.DeleteSession(ctx, tokenHash(token))
}

func (s *Service) startSession(ctx context.Context, userID string, ttl time.Duration) (Token, error) {
	token := Token{Value: NewID() + NewID(), ExpiresAt: s.now().Add(ttl)}
	err := s.repo.SaveSession(ctx, Session{TokenHash: tokenHash(token.Value), UserID: userID, ExpiresAt: token.ExpiresAt})
	return token, err
}

func (s *Service) hash(password string, salt []byte) ([]byte, error) {
	return pbkdf2.Key(sha256.New, password, salt, s.iterations, 32)
}

func tokenHash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
