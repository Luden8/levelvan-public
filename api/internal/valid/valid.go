// Package valid — проверки ввода, общие для сервисов.
package valid

import (
	"strings"
	"unicode/utf8"
)

// FieldError — неверное значение поля; HTTP отдаёт его как 422 invalid_<поле>.
type FieldError struct{ Field string }

func (e FieldError) Error() string { return "invalid " + e.Field }

// Text обрезает пробелы и проверяет длину в символах.
func Text(s string, from, to int) (string, bool) {
	s = strings.TrimSpace(s)
	n := utf8.RuneCountInString(s)
	return s, n >= from && n <= to
}

// OrEmpty заменяет nil пустым списком, чтобы в JSON не было null.
func OrEmpty[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}
