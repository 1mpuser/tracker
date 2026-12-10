package days

import (
	"context"
	"time"

	"github.com/1mpuser/tracker/backend-go/internal/model"
	"github.com/1mpuser/tracker/backend-go/internal/store"
)

func (s *Service) ClaimBrowserReminders(ctx context.Context, user model.AuthUser) ([]store.BrowserReminder, error) {
	loc, err := time.LoadLocation(user.Timezone)
	if err != nil {
		return nil, err
	}
	now := s.now().In(loc)
	minutes := now.Hour()*60 + now.Minute()
	var kinds []string
	if minutes >= 21*60+30 {
		kinds = append(kinds, "close-day", "pomodoros")
	} else if minutes >= 9*60 {
		kinds = append(kinds, "plan")
	}
	if now.Weekday() == time.Sunday && minutes >= 11*60 {
		kinds = append(kinds, "weekly-review")
	}
	if len(kinds) == 0 {
		return []store.BrowserReminder{}, nil
	}
	date := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	return s.store.ClaimBrowserReminders(ctx, user.ID, date, kinds, POMODORO_MIN)
}
