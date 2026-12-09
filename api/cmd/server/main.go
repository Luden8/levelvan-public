package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"levelvan/api/internal/account"
	"levelvan/api/internal/article"
	"levelvan/api/internal/catalog"
	"levelvan/api/internal/httpapi"
	"levelvan/api/internal/mailer"
	"levelvan/api/internal/member"
	"levelvan/api/internal/memstore"
	"levelvan/api/internal/page"
	"levelvan/api/internal/pgstore"
	"levelvan/api/internal/seed"
	"levelvan/api/internal/shop"
)

func main() {
	if err := run(); err != nil {
		slog.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

// setAdmin: `grant-admin <почта>` и `revoke-admin <почта>`. Пользователь уже должен
// быть зарегистрирован; права выдаёт только тот, у кого есть доступ к базе.
func setAdmin(ctx context.Context, url string, args []string) error {
	if len(args) != 2 || (args[0] != "grant-admin" && args[0] != "revoke-admin") {
		return errors.New("usage: server [import-catalog | import-lessons | grant-admin <email> | revoke-admin <email>]")
	}
	if url == "" {
		return errors.New("DATABASE_URL is required")
	}
	email, ok := account.NormalizeEmail(args[1])
	if !ok {
		return fmt.Errorf("invalid email %q", args[1])
	}
	pg, err := pgstore.Open(ctx, url)
	if err != nil {
		return err
	}
	defer pg.Close()
	grant := args[0] == "grant-admin"
	if err := pg.SetAdmin(ctx, email, grant); err != nil {
		if errors.Is(err, account.ErrNotFound) {
			return fmt.Errorf("user %s is not registered: sign up on the site first", email)
		}
		return err
	}
	slog.Info("admin access changed", "email", email, "admin", grant)
	return nil
}

func run() error {
	if len(os.Args) > 1 && os.Args[1] == "import-lessons" {
		return importLessons(context.Background(), os.Getenv("DATABASE_URL"))
	}
	if len(os.Args) > 1 && os.Args[1] == "import-catalog" {
		return importCatalog(context.Background(), os.Getenv("DATABASE_URL"))
	}
	if len(os.Args) > 1 {
		return setAdmin(context.Background(), os.Getenv("DATABASE_URL"), os.Args[1:])
	}
	addr := os.Getenv("API_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8090"
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	store, closeStore, err := openStore(ctx, os.Getenv("DATABASE_URL"), os.Getenv("SEED_DEMO"))
	if err != nil {
		return err
	}
	defer closeStore()
	stubPayments, err := stubPaymentsEnabled(addr, os.Getenv("PAYMENT_STUB"))
	if err != nil {
		return err
	}
	courses := catalog.NewService(store, time.Now)
	site := os.Getenv("SITE_URL")
	if site == "" {
		site = "http://localhost:3100"
	}
	mail := mailer.NewService(store, time.Now, site)
	accounts := account.NewService(store, time.Now, account.DefaultIterations)
	accounts.Notify = mail
	shopping := shop.NewService(store, courses, time.Now)
	shopping.Notify = mail
	secret := os.Getenv("PAYMENT_WEBHOOK_SECRET")
	if secret == "" && stubPayments {
		secret = account.NewID() // имитации оплаты свой секрет нужен только на время работы
	}
	mail.RevealLinks = stubPayments && os.Getenv("SMTP_ADDR") == ""
	if addr := os.Getenv("SMTP_ADDR"); addr != "" {
		go deliver(ctx, mail, mailer.SMTP{Addr: addr, From: os.Getenv("SMTP_FROM"), User: os.Getenv("SMTP_USER"), Password: os.Getenv("SMTP_PASSWORD")})
	}
	srv := &http.Server{
		Addr: addr,
		Handler: httpapi.New(httpapi.Deps{
			Catalog:       courses,
			Account:       accounts,
			Shop:          shopping,
			Articles:      article.NewService(store),
			Member:        member.NewService(store, courses, shopping, time.Now),
			Mail:          mail,
			Pages:         page.NewService(store, store, time.Now),
			StubPayments:  stubPayments,
			WebhookSecret: secret,
		}),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       time.Minute,
	}

	failed := make(chan error, 1)
	go func() { failed <- srv.ListenAndServe() }()
	slog.Info("listening", "addr", addr, "stubPayments", stubPayments)

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdown); err != nil && !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	}
}

type store interface {
	catalog.Repository
	account.Repository
	shop.Repository
	article.Repository
	member.Repository
	mailer.Repository
	page.Repository
}

// openStore: с DATABASE_URL данные живут в Postgres, без него в памяти.
func openStore(ctx context.Context, url, seedDemo string) (store, func(), error) {
	data, err := seed.Catalog(time.Now())
	if err != nil {
		return nil, nil, err
	}
	if url == "" {
		slog.Warn("DATABASE_URL is not set: data is kept in memory and lost on restart")
		mem := memstore.New(data)
		return mem, func() {}, loadLessons(ctx, mem)
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	pg, err := pgstore.Open(ctx, url)
	if err != nil {
		return nil, nil, err
	}
	if seedDemo != "off" {
		seeded, err := pg.SeedIfEmpty(ctx, data)
		if err != nil {
			pg.Close()
			return nil, nil, fmt.Errorf("seed demo data: %w", err)
		}
		if seeded {
			slog.Info("catalog loaded into empty database", "products", len(data.Courses))
		}
		_, total, err := pg.Articles(ctx, "", 0, 1)
		if err == nil && total == 0 {
			err = loadLessons(ctx, pg)
		}
		if err != nil {
			pg.Close()
			return nil, nil, fmt.Errorf("seed lessons: %w", err)
		}
	}
	return pg, pg.Close, nil
}

// deliver раз в несколько секунд отправляет накопившиеся письма.
func deliver(ctx context.Context, mail *mailer.Service, sender mailer.Sender) {
	tick := time.NewTicker(10 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			if err := mail.Deliver(ctx, sender); err != nil {
				slog.Error("mail delivery failed", "error", err)
			}
		}
	}
}

func loadLessons(ctx context.Context, repo article.Repository) error {
	authors, articles, err := seed.Articles()
	if err != nil {
		return err
	}
	written, err := repo.ImportArticles(ctx, authors, articles)
	if err == nil {
		slog.Info("lessons loaded", "written", written, "kept", len(articles)-written)
	}
	return err
}

// importCatalog: `import-catalog` — догрузить из файла то, чего в базе ещё нет.
func importCatalog(ctx context.Context, url string) error {
	if url == "" {
		return errors.New("DATABASE_URL is required")
	}
	data, err := seed.Catalog(time.Now())
	if err != nil {
		return err
	}
	pg, err := pgstore.Open(ctx, url)
	if err != nil {
		return err
	}
	defer pg.Close()
	added, err := pg.AddMissing(ctx, data)
	if err == nil {
		slog.Info("catalog updated", "categories", added.Categories, "lecturers", added.Lecturers, "products", added.Courses, "belts", added.Belts)
	}
	return err
}

// importLessons: `import-lessons` — обновить перенесённые уроки, не трогая правленные у нас.
func importLessons(ctx context.Context, url string) error {
	if url == "" {
		return errors.New("DATABASE_URL is required")
	}
	pg, err := pgstore.Open(ctx, url)
	if err != nil {
		return err
	}
	defer pg.Close()
	return loadLessons(ctx, pg)
}

// stubPaymentsEnabled не даёт случайно выставить наружу оплату без денег:
// на локальном адресе заглушка включена, на любом другом нужен PAYMENT_STUB=on.
func stubPaymentsEnabled(addr, setting string) (bool, error) {
	switch setting {
	case "on":
		return true, nil
	case "off":
		return false, nil
	case "":
		host, _, err := net.SplitHostPort(addr)
		if err != nil {
			return false, fmt.Errorf("API_ADDR %q: %w", addr, err)
		}
		ip := net.ParseIP(host)
		return host == "localhost" || (ip != nil && ip.IsLoopback()), nil
	}
	return false, fmt.Errorf("PAYMENT_STUB must be on or off, got %q", setting)
}
