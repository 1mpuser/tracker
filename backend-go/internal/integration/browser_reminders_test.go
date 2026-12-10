package integration

import (
	"context"
	"testing"
	"time"

	"github.com/1mpuser/tracker/backend-go/internal/days"
	"github.com/1mpuser/tracker/backend-go/internal/store"
)

func TestBrowserRemindersClaimOnceAcrossConcurrentRequests(t *testing.T) {
	st := store.NewPGStore(setupPool(t))
	ctx := context.Background()
	user := newUser(t, st)
	date := time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)
	kinds := []string{"close-day", "pomodoros"}
	enabled := true
	if _, err := st.UpdateSettings(ctx, user.ID, store.SettingsUpdate{NotificationsEnabled: &enabled}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.CreateDay(ctx, user.ID, date); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateDayPomodoros(ctx, user.ID, date, 2); err != nil {
		t.Fatal(err)
	}

	type result struct {
		reminders []store.BrowserReminder
		err       error
	}
	const clients = 12
	start := make(chan struct{})
	results := make(chan result, clients)
	for range clients {
		go func() {
			<-start
			reminders, err := st.ClaimBrowserReminders(ctx, user.ID, date, kinds, days.POMODORO_MIN)
			results <- result{reminders, err}
		}()
	}
	close(start)
	shown := map[string]int{}
	for range clients {
		got := <-results
		if got.err != nil {
			t.Error(got.err)
		}
		for _, reminder := range got.reminders {
			shown[reminder.Kind]++
			if reminder.Pomodoros != 2 {
				t.Errorf("pomodoros = %d, want 2", reminder.Pomodoros)
			}
		}
	}
	if len(shown) != 2 || shown["close-day"] != 1 || shown["pomodoros"] != 1 {
		t.Fatalf("claims by kind = %v, want exactly one each", shown)
	}

	other := newUser(t, st)
	if _, err := st.UpdateSettings(ctx, other.ID, store.SettingsUpdate{NotificationsEnabled: &enabled}); err != nil {
		t.Fatal(err)
	}
	if got, err := st.ClaimBrowserReminders(ctx, other.ID, date, kinds, days.POMODORO_MIN); err != nil || len(got) != 2 {
		t.Fatalf("another account's claims = %v, err = %v", got, err)
	}
	if got, err := st.ClaimBrowserReminders(ctx, user.ID, date.AddDate(0, 0, 1), kinds, days.POMODORO_MIN); err != nil || len(got) != 2 {
		t.Fatalf("next day's claims = %v, err = %v", got, err)
	}
}

func TestBrowserRemindersUseSavedProgressAndSettings(t *testing.T) {
	st := store.NewPGStore(setupPool(t))
	ctx := context.Background()
	user := newUser(t, st)
	date := time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)
	enabled, disabled := true, false
	if _, err := st.UpdateSettings(ctx, user.ID, store.SettingsUpdate{NotificationsEnabled: &disabled}); err != nil {
		t.Fatal(err)
	}
	if got, err := st.ClaimBrowserReminders(ctx, user.ID, date, []string{"weekly-review"}, days.POMODORO_MIN); err != nil || got == nil || len(got) != 0 {
		t.Fatalf("disabled claims = %v, err = %v", got, err)
	}
	if _, err := st.UpdateSettings(ctx, user.ID, store.SettingsUpdate{NotificationsEnabled: &enabled}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.CreateDay(ctx, user.ID, date); err != nil {
		t.Fatal(err)
	}
	if _, err := st.UpdateDay(ctx, user.ID, date, store.DayUpdate{EveningClosed: &enabled}); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateDayPomodoros(ctx, user.ID, date, days.POMODORO_MIN); err != nil {
		t.Fatal(err)
	}
	if _, err := st.CreateGtdItem(ctx, user.ID, "Done", "done", nil, 0, &date, date); err != nil {
		t.Fatal(err)
	}
	kinds := []string{"plan", "close-day", "pomodoros", "weekly-review"}
	got, err := st.ClaimBrowserReminders(ctx, user.ID, date, kinds, days.POMODORO_MIN)
	if err != nil || len(got) != 1 || got[0].Kind != "weekly-review" {
		t.Fatalf("claims after saved progress = %v, err = %v", got, err)
	}
}
