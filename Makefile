DB_URL ?= postgres://levelvan:levelvan_dev@127.0.0.1:5440/levelvan?sslmode=disable

.PHONY: db db-stop db-reset api web test test-db admin admin-revoke lessons catalog

db: ## поднять Postgres
	docker compose up -d --wait db

db-stop:
	docker compose stop db

db-reset: ## стереть локальную базу вместе с данными
	docker compose down -v

api: db
	cd api && DATABASE_URL="$(DB_URL)" go run ./cmd/server

admin: db ## выдать права администратора: make admin EMAIL=you@example.com
	cd api && DATABASE_URL="$(DB_URL)" go run ./cmd/server grant-admin "$(EMAIL)"

admin-revoke: db
	cd api && DATABASE_URL="$(DB_URL)" go run ./cmd/server revoke-admin "$(EMAIL)"

catalog: db ## догрузить в базу новое из catalog.json, не трогая имеющееся
	cd api && DATABASE_URL="$(DB_URL)" go run ./cmd/server import-catalog

lessons: db ## обновить перенесённые уроки в базе, не трогая правленные
	cd api && DATABASE_URL="$(DB_URL)" go run ./cmd/server import-lessons

web:
	cd web && npm install && npm run dev

test: ## без базы
	cd api && go vet ./... && go test -race ./...
	cd web && npm run typecheck && npm run build

test-db: db ## тесты API на Postgres, каждый в своей схеме
	cd api && TEST_DATABASE_URL="$(DB_URL)" go test -race -count=1 ./...
