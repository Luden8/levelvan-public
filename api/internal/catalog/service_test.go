package catalog

import (
	"testing"
	"time"
)

func TestDiscountGrowsWithCourseCount(t *testing.T) {
	sale := Promo{DiscountPercent: 35, Tiers: []int{35, 40, 50}}
	for n, want := range map[int]int{0: 35, 1: 35, 2: 40, 3: 50, 7: 50} {
		if got := sale.ForCourses(n); got != want {
			t.Errorf("%d courses: %d%%, want %d%%", n, got, want)
		}
	}
	if got := (Promo{DiscountPercent: 10}).ForCourses(5); got != 10 {
		t.Errorf("without tiers: %d%%", got)
	}
	// 7200 ₽ со скидкой 50% от базы, а не от уже сниженной цены.
	p := price(720000, 35).Discounted(50)
	if p.Amount != 360000 || p.DiscountPercent != 50 {
		t.Errorf("price = %+v", p)
	}
}

func TestCourseBecomesRecordingAfterSixtyPercent(t *testing.T) {
	start := time.Date(2026, 11, 17, 19, 30, 0, 0, time.UTC)
	course := Course{StartsAt: &start, Lessons: make([]Lesson, 5)}
	for days, want := range map[int]Status{-1: StatusUpcoming, 1: StatusRunning, 13: StatusRunning, 15: StatusRecorded, 99: StatusRecorded} {
		if got := status(course, start.AddDate(0, 0, days)); got != want {
			t.Errorf("day %d: %s, want %s", days, got, want)
		}
	}
	if status(Course{}, start) != StatusRecorded {
		t.Error("course without a start date must be a recording")
	}
}
