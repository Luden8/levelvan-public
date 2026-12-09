package seed

import (
	"bufio"
	"bytes"
	"compress/gzip"
	_ "embed"
	"encoding/json"
	"fmt"

	"levelvan/api/internal/article"
)

// Уроки перенесены с действующего сайта: tools/import/lessons.mjs. Строка файла —
// либо автор, либо урок.
//
//go:embed lessons.jsonl.gz
var lessonsGz []byte

// Articles разбирает перенесённые уроки.
func Articles() (authors []article.Author, articles []article.Article, err error) {
	zr, err := gzip.NewReader(bytes.NewReader(lessonsGz))
	if err != nil {
		return nil, nil, fmt.Errorf("lessons: %w", err)
	}
	lines := bufio.NewScanner(zr)
	lines.Buffer(nil, 4<<20)
	for lines.Scan() {
		var row struct {
			Author *article.Author  `json:"author"`
			Lesson *article.Article `json:"lesson"`
		}
		if err := json.Unmarshal(lines.Bytes(), &row); err != nil {
			return nil, nil, fmt.Errorf("lessons: %w", err)
		}
		if row.Author != nil {
			authors = append(authors, *row.Author)
		}
		if row.Lesson != nil {
			articles = append(articles, article.Prepare(*row.Lesson))
		}
	}
	return authors, articles, lines.Err()
}
