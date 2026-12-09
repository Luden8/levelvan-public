package article_test

import (
	"context"
	"encoding/json"
	"reflect"
	"testing"

	"levelvan/api/internal/article"
	"levelvan/api/internal/memstore"
	"levelvan/api/internal/seed"
)

// Каждый перенесённый урок должен сохраняться из админки как есть: иначе правка
// опечатки откажет или молча что-то переделает.
func TestImportedLessonsSaveUnchanged(t *testing.T) {
	authors, articles, err := seed.Articles()
	if err != nil {
		t.Fatal(err)
	}
	if len(articles) == 0 {
		t.Skip("в публичной копии нет перенесённых уроков")
	}
	if len(articles) < 2000 || len(authors) == 0 {
		t.Fatalf("imported %d lessons, %d authors", len(articles), len(authors))
	}
	ctx := context.Background()
	store := memstore.New(seed.Data{})
	if _, err := store.ImportArticles(ctx, authors, articles); err != nil {
		t.Fatal(err)
	}
	lessons := article.NewService(store)
	refused, changed := map[string][]string{}, []string{}
	for _, a := range articles {
		before, err := lessons.Edit(ctx, a.Path)
		if err != nil {
			t.Fatal(a.Path, err)
		}
		// Хранилище в памяти отдаёт общие срезы: сравнивать надо с настоящей копией,
		// а сохранять то, что пришло бы из админки по HTTP.
		before.Lesson = copyOf(t, before.Lesson)
		saved, err := lessons.Save(ctx, a.Path, copyOf(t, before.Lesson))
		if err != nil {
			refused[err.Error()] = append(refused[err.Error()], a.Path)
			continue
		}
		// Время чтения без значения досчитывается, это не изменение содержимого.
		if before.Lesson.Minutes == 0 {
			saved.Minutes = 0
		}
		again, err := lessons.Edit(ctx, a.Path)
		if err != nil {
			t.Fatal(a.Path, err)
		}
		again.Lesson.Minutes = saved.Minutes
		before.Lesson.Minutes = saved.Minutes
		if !reflect.DeepEqual(before.Lesson, again.Lesson) {
			changed = append(changed, a.Path)
		}
	}
	for reason, paths := range refused {
		t.Errorf("%s: %d lessons, e.g. %v", reason, len(paths), paths[:min(3, len(paths))])
	}
	if len(changed) > 0 {
		t.Errorf("%d lessons change on save, e.g. %v", len(changed), changed[:min(3, len(changed))])
	}
}

func copyOf(t *testing.T, a article.Article) article.Article {
	body, err := json.Marshal(a)
	if err != nil {
		t.Fatal(err)
	}
	var out article.Article
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatal(err)
	}
	return out
}
