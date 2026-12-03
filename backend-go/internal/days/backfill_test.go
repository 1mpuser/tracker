package days

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/1mpuser/tracker/backend-go/internal/apperr"
	"github.com/1mpuser/tracker/backend-go/internal/model"
	"github.com/1mpuser/tracker/backend-go/internal/store/storetest"
)

func TestBackfillDateUsesAccountWeek(t *testing.T) {
	svc := newDaysSvc(&storetest.Fake{}, nil)
	user := dUser
	user.Timezone = "Europe/Moscow"
	// В Москве уже вторник, хотя по UTC всё ещё понедельник.
	svc.now = func() time.Time { return time.Date(2026, 12, 7, 22, 0, 0, 0, time.UTC) }
	for _, tt := range []struct {
		date string
		ok   bool
	}{
		{"2026-12-06", false},
		{"2026-12-07", true},
		{"2026-12-08", false},
		{"2026-12-09", false},
		{"2026-12-33", false},
	} {
		t.Run(tt.date, func(t *testing.T) {
			_, err := svc.backfillDate(user, tt.date)
			if (err == nil) != tt.ok {
				t.Fatalf("backfillDate: %v, want allowed = %v", err, tt.ok)
			}
		})
	}
}

func TestBackfillReportRequiresClosedDayInCurrentWeek(t *testing.T) {
	ctx := context.Background()
	fake := &storetest.Fake{}
	row := dayRow("2026-07-14", func(d *model.Day) { d.Pomodoros = 6 })
	fake.FindDayFn = func(_ context.Context, userID int64, date time.Time) (*model.Day, error) {
		if userID != dUser.ID || !date.Equal(row.Date) {
			t.Fatalf("unexpected report lookup for %d on %v", userID, date)
		}
		return row, nil
	}
	svc := newDaysSvc(fake, nil)
	delivery := &fakeDeliverer{}
	svc.deliverer = delivery
	for _, invalid := range []string{"2026-07-12", "2026-07-14", "2026-07-15"} {
		if _, err := svc.PostBackfillReport(ctx, dUser, invalid); err == nil {
			t.Fatalf("unexpected send allowed for %s", invalid)
		}
	}
	if delivery.dayCalls != 0 {
		t.Fatal("sent a report before the day was closed")
	}
	row.EveningClosed = true
	if _, err := svc.PostBackfillReport(ctx, dUser, "2026-07-14"); err != nil {
		t.Fatal(err)
	}
	if delivery.dayCalls != 1 || delivery.lastView.Pomodoros != 6 || delivery.lastView.Date != "2026-07-14" {
		t.Fatalf("unexpected report: %+v", delivery)
	}
}

func TestPastPomodorosCannotBeChangedThroughDailyEndpoints(t *testing.T) {
	svc := newDaysSvc(&storetest.Fake{}, nil)
	ctx := context.Background()
	_, patchErr := svc.UpdatePomodoros(ctx, dUser, "2026-07-14", nil, true)
	_, syncErr := svc.SetPomodoros(ctx, dUser, "2026-07-14", 1)
	for _, err := range []error{patchErr, syncErr} {
		var domain *apperr.Error
		if !errors.As(err, &domain) || domain.Kind != apperr.KindBadRequest {
			t.Fatalf("past count must be rejected before persistence, got %v", err)
		}
	}
}
