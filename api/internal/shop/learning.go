package shop

import (
	"context"
	"time"

	"levelvan/api/internal/catalog"
)

type MyCourse struct {
	Course     catalog.CourseCard `json:"course"`
	TariffName string             `json:"tariffName"`
	Completed  int                `json:"completed"`
}

type MyLesson struct {
	Number      int        `json:"number"`
	Title       string     `json:"title"`
	Summary     string     `json:"summary"`
	DurationSec int        `json:"durationSec"`
	Locked      bool       `json:"locked"`
	OpensAt     *time.Time `json:"opensAt"`
	LessonProgress
}

type MyCourseDetail struct {
	MyCourse
	LecturerName string     `json:"lecturerName"`
	Lessons      []MyLesson `json:"lessons"`
}

func (s *Service) MyCourses(ctx context.Context, userID string) ([]MyCourse, error) {
	enrollments, err := s.repo.Enrollments(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := []MyCourse{}
	for _, e := range enrollments {
		detail, err := s.myCourse(ctx, e)
		if err != nil {
			return nil, err
		}
		out = append(out, detail.MyCourse)
	}
	return out, nil
}

// MyCourse возвращает ErrNotFound для некупленного курса.
func (s *Service) MyCourse(ctx context.Context, userID, slug string) (MyCourseDetail, error) {
	owned, err := s.owned(ctx, userID)
	if err != nil {
		return MyCourseDetail{}, err
	}
	e, ok := owned[slug]
	if !ok {
		return MyCourseDetail{}, ErrNotFound
	}
	return s.myCourse(ctx, e)
}

func (s *Service) myCourse(ctx context.Context, e Enrollment) (MyCourseDetail, error) {
	course, tariff, err := s.tariff(ctx, e.CourseSlug, e.TariffCode)
	if err != nil {
		return MyCourseDetail{}, err
	}
	progress, err := s.repo.Progress(ctx, e.UserID, e.CourseSlug)
	if err != nil {
		return MyCourseDetail{}, err
	}
	out := MyCourseDetail{MyCourse: MyCourse{Course: course.CourseCard, TariffName: tariff.Name}}
	if course.Lecturer != nil {
		out.LecturerName = course.Lecturer.Name
	}
	now := s.now()
	for i, l := range course.Lessons {
		lesson := MyLesson{
			Number: i + 1, Title: l.Title, Summary: l.Summary, DurationSec: l.DurationMin * 60,
			LessonProgress: progress[i+1],
		}
		// У потоковых курсов лекции открываются раз в неделю, у записей открыты все.
		if course.StartsAt != nil {
			opens := course.StartsAt.AddDate(0, 0, 7*i)
			lesson.OpensAt = &opens
			lesson.Locked = now.Before(opens)
		}
		if lesson.Completed {
			out.Completed++
		}
		out.Lessons = append(out.Lessons, lesson)
	}
	return out, nil
}

func (s *Service) SaveProgress(ctx context.Context, userID, slug string, number int, p LessonProgress) error {
	course, err := s.MyCourse(ctx, userID, slug)
	if err != nil {
		return err
	}
	if number < 1 || number > len(course.Lessons) {
		return ErrNotFound
	}
	lesson := course.Lessons[number-1]
	if lesson.Locked {
		return ErrLessonLocked
	}
	p.PositionSec = max(0, min(p.PositionSec, lesson.DurationSec))
	return s.repo.SaveProgress(ctx, userID, slug, number, p)
}
