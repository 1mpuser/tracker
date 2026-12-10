package days

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/1mpuser/tracker/backend-go/internal/store"
	"github.com/1mpuser/tracker/backend-go/internal/store/storetest"
)

func TestClaimBrowserRemindersUsesAccountTime(t *testing.T) {
	for _, tc := range []struct {
		utc  string
		date string
		want []string
	}{
		{"2026-07-26T05:59:00Z", "2026-07-26", nil},
		{"2026-07-26T06:00:00Z", "2026-07-26", []string{"plan"}},
		{"2026-07-26T07:59:00Z", "2026-07-26", []string{"plan"}},
		{"2026-07-26T08:00:00Z", "2026-07-26", []string{"plan", "weekly-review"}},
		{"2026-07-26T18:29:00Z", "2026-07-26", []string{"plan", "weekly-review"}},
		{"2026-07-26T18:30:00Z", "2026-07-26", []string{"close-day", "pomodoros", "weekly-review"}},
		{"2026-07-26T20:59:00Z", "2026-07-26", []string{"close-day", "pomodoros", "weekly-review"}},
		{"2026-07-26T21:00:00Z", "2026-07-27", nil},
		{"2026-07-27T18:30:00Z", "2026-07-27", []string{"close-day", "pomodoros"}},
	} {
		t.Run(tc.utc, func(t *testing.T) {
			now, err := time.Parse(time.RFC3339, tc.utc)
			if err != nil {
				t.Fatal(err)
			}
			user := dUser
			user.Timezone = "Europe/Moscow"
			var requested []string
			fake := &storetest.Fake{ClaimBrowserRemindersFn: func(_ context.Context, userID int64, date time.Time, kinds []string, threshold int) ([]store.BrowserReminder, error) {
				if userID != user.ID || date.Format(time.DateOnly) != tc.date || threshold != POMODORO_MIN {
					t.Fatalf("claim user=%d, date=%s, threshold=%d", userID, date, threshold)
				}
				requested = kinds
				return []store.BrowserReminder{}, nil
			}}
			svc := newDaysSvc(fake, nil)
			svc.now = func() time.Time { return now }
			if _, err := svc.ClaimBrowserReminders(context.Background(), user); err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(requested, tc.want) {
				t.Fatalf("requested %v, want %v", requested, tc.want)
			}
		})
	}
}
