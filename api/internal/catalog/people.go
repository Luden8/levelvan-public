package catalog

import (
	"context"
	"slices"
	"time"

	"levelvan/api/internal/valid"
)

// LecturerProfile — всё, что есть на странице лектора.
type LecturerProfile struct {
	Lecturer
	Headline string `json:"headline"`
	Summary  string `json:"summary"`
	Quote    string `json:"quote"`
	// About — абзацы и выделения; разметку чистит импорт.
	About   string   `json:"about"`
	Reviews []Review `json:"reviews"`
}

type LecturerPage struct {
	LecturerProfile
	Courses    []CourseCard `json:"courses"`
	Recordings []CourseCard `json:"recordings"`
}

type EventType string

const (
	EventWebinar EventType = "webinar"
	EventLive    EventType = "live"
	EventTour    EventType = "tour"
)

// Event — занятие в расписании.
type Event struct {
	ID       int       `json:"id"`
	StartsAt time.Time `json:"startsAt"`
	Type     EventType `json:"type"`
	Title    string    `json:"title"`
	Category string    `json:"-"`
	// Group объединяет темы в расписании: наука, культура.
	Group    string `json:"group"`
	Lecturer string `json:"lecturer"`
	Place    string `json:"place"`
	// Course — slug курса, в который входит занятие; пусто, если такого курса нет.
	Course   string `json:"course"`
	InCourse bool   `json:"inCourse"`
	Filled   bool   `json:"filled"`
	Rubles   int64  `json:"rubles"`
}

type EventView struct {
	Event
	Category Category `json:"category"`
}

// Lecturers — те, кто есть в общем списке, в порядке из админки.
func (s *Service) Lecturers(ctx context.Context) ([]Lecturer, error) {
	all, err := s.repo.Lecturers(ctx)
	if err != nil {
		return nil, err
	}
	return valid.OrEmpty(slices.DeleteFunc(slices.Clone(all), func(l Lecturer) bool { return !l.Listed })), nil
}

func (s *Service) LecturerPage(ctx context.Context, id string) (LecturerPage, error) {
	sn, err := s.snapshot(ctx)
	if err != nil {
		return LecturerPage{}, err
	}
	profile, err := s.repo.LecturerProfile(ctx, id)
	if err != nil {
		return LecturerPage{}, err
	}
	courses, err := s.repo.Courses(ctx)
	if err != nil {
		return LecturerPage{}, err
	}
	profile.Reviews = valid.OrEmpty(profile.Reviews)
	page := LecturerPage{LecturerProfile: profile, Courses: []CourseCard{}, Recordings: []CourseCard{}}
	for _, c := range courses {
		switch {
		case c.LecturerID != id:
		case c.Kind == KindRecording:
			page.Recordings = append(page.Recordings, sn.card(c))
		default:
			page.Courses = append(page.Courses, sn.card(c))
		}
	}
	return page, nil
}

// Events — расписание с начала сегодняшнего дня.
func (s *Service) Events(ctx context.Context) ([]EventView, error) {
	sn, err := s.snapshot(ctx)
	if err != nil {
		return nil, err
	}
	events, err := s.repo.Events(ctx)
	if err != nil {
		return nil, err
	}
	today := time.Date(sn.now.Year(), sn.now.Month(), sn.now.Day(), 0, 0, 0, 0, sn.now.Location())
	out := []EventView{}
	for _, e := range events {
		if !e.StartsAt.Before(today) {
			out = append(out, EventView{Event: e, Category: sn.categories[e.Category]})
		}
	}
	slices.SortStableFunc(out, func(a, b EventView) int { return a.StartsAt.Compare(b.StartsAt) })
	return out, nil
}

// RecordingsPage — подборки каталога видеозаписей.
func (s *Service) RecordingsPage(ctx context.Context) ([]BeltView, error) {
	return s.belts(ctx, "recordings")
}
