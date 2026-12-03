package days

import (
	"context"
	"errors"
	"time"

	"github.com/1mpuser/tracker/backend-go/internal/apperr"
	"github.com/1mpuser/tracker/backend-go/internal/dateutil"
	"github.com/1mpuser/tracker/backend-go/internal/model"
	"github.com/1mpuser/tracker/backend-go/internal/store"
	"github.com/jackc/pgx/v5"
)

type BackfillDay struct {
	Date          string            `json:"date"`
	Pomodoros     int               `json:"pomodoros"`
	EveningClosed bool              `json:"eveningClosed"`
	ReportSent    bool              `json:"reportSent"`
	Categories    []DayCategoryView `json:"categories"`
}

type BackfillWeek struct {
	Start string        `json:"start"`
	End   string        `json:"end"`
	Days  []BackfillDay `json:"days"`
}

// RequireToday limits the ordinary daily editor to the account's current date.
func (s *Service) RequireToday(user model.AuthUser, dateStr string) (time.Time, error) {
	date, err := dateutil.ParseDateParam(dateStr)
	if err != nil {
		return time.Time{}, apperr.BadRequest(err.Error())
	}
	today, err := s.todayFor(user.Timezone)
	if err != nil {
		return time.Time{}, err
	}
	if !date.Equal(today) {
		return time.Time{}, apperr.BadRequest("Дневной редактор доступен только на сегодня. Для прошедших дней откройте «Пропуски недели»")
	}
	return date, nil
}

func (s *Service) backfillDate(user model.AuthUser, dateStr string) (time.Time, error) {
	date, err := dateutil.ParseDateParam(dateStr)
	if err != nil {
		return time.Time{}, apperr.BadRequest(err.Error())
	}
	today, err := s.todayFor(user.Timezone)
	if err != nil {
		return time.Time{}, err
	}
	if date.Before(dateutil.MondayOf(today)) || !date.Before(today) {
		return time.Time{}, apperr.BadRequest("Доступны только прошедшие дни текущей недели")
	}
	return date, nil
}

// ListBackfill presents missing days without creating rows just by viewing them.
func (s *Service) ListBackfill(ctx context.Context, user model.AuthUser) (BackfillWeek, error) {
	today, err := s.todayFor(user.Timezone)
	if err != nil {
		return BackfillWeek{}, err
	}
	start := dateutil.MondayOf(today)
	week := BackfillWeek{
		Start: dateutil.FormatDate(start),
		End:   dateutil.FormatDate(dateutil.AddDays(start, 6)),
		Days:  make([]BackfillDay, 0, 6),
	}
	if start.Equal(today) {
		return week, nil
	}
	yesterday := dateutil.AddDays(today, -1)
	rows, err := s.store.ListDaysInRange(ctx, user.ID, start, yesterday)
	if err != nil {
		return BackfillWeek{}, err
	}
	statuses, err := s.store.ListDayCategoryStatusesInRange(ctx, user.ID, start, yesterday)
	if err != nil {
		return BackfillWeek{}, err
	}
	active, err := s.categories.FindActive(ctx, user.ID)
	if err != nil {
		return BackfillWeek{}, err
	}
	chats, err := s.store.ListTelegramChats(ctx, user.ID)
	if err != nil {
		return BackfillWeek{}, err
	}
	rowByDate := make(map[string]model.Day, len(rows))
	for _, row := range rows {
		rowByDate[dateutil.FormatDate(row.Date)] = row
	}
	done := make(map[[2]int64]bool, len(statuses))
	for _, status := range statuses {
		done[[2]int64{status.DayID, status.CategoryID}] = status.Done
	}
	for date := start; date.Before(today); date = dateutil.AddDays(date, 1) {
		day := BackfillDay{Date: dateutil.FormatDate(date), Categories: make([]DayCategoryView, 0, len(active))}
		row := rowByDate[day.Date]
		day.Pomodoros = row.Pomodoros
		day.EveningClosed = row.EveningClosed
		if row.EveningClosed {
			day.ReportSent, err = s.dayReportSent(ctx, row, chats)
			if err != nil {
				return BackfillWeek{}, err
			}
		}
		for _, cat := range active {
			day.Categories = append(day.Categories, DayCategoryView{
				Key: cat.Key, Label: cat.Label, Done: done[[2]int64{row.ID, cat.ID}],
			})
		}
		week.Days = append(week.Days, day)
	}
	return week, nil
}

func (s *Service) dayReportSent(ctx context.Context, day model.Day, chats []model.TelegramChat) (bool, error) {
	if day.TelegramMessageID != nil {
		return true, nil
	}
	hasRecipient := false
	for _, chat := range chats {
		if !chat.Daily {
			continue
		}
		hasRecipient = true
		post, err := s.store.FindTelegramPost(ctx, day.ID, chat.ChatID, "day")
		if errors.Is(err, pgx.ErrNoRows) {
			return false, nil
		}
		if err != nil {
			return false, err
		}
		if post.MessageID == 0 {
			return false, nil
		}
	}
	return hasRecipient, nil
}

// CloseBackfill atomically fills gaps and closes the selected past day.
func (s *Service) CloseBackfill(ctx context.Context, user model.AuthUser, dateStr string, pomodoros *int, categoryKeys []string) error {
	date, err := s.backfillDate(user, dateStr)
	if err != nil {
		return err
	}
	if pomodoros != nil && (*pomodoros < 0 || *pomodoros > 2147483647) {
		return apperr.BadRequest("Введите целое число помидорок от 0 до 2147483647")
	}
	switch err := s.store.CloseBackfillDay(ctx, user.ID, date, pomodoros, categoryKeys); {
	case errors.Is(err, store.ErrBackfillClosed):
		return apperr.Conflict("День уже закрыт")
	case errors.Is(err, store.ErrBackfillPomodorosRecorded):
		return apperr.Conflict("Количество помидорок уже записано")
	case errors.Is(err, store.ErrBackfillCategoryUnavailable):
		return apperr.BadRequest("Одна из выбранных сфер недоступна")
	default:
		return err
	}
}

// PostBackfillReport retries delivery independently of saving the day.
func (s *Service) PostBackfillReport(ctx context.Context, user model.AuthUser, dateStr string) (TelegramReport, error) {
	date, err := s.backfillDate(user, dateStr)
	if err != nil {
		return TelegramReport{}, err
	}
	day, err := s.store.FindDay(ctx, user.ID, date)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !day.EveningClosed) {
		return TelegramReport{}, apperr.Conflict("Сначала закройте день")
	}
	if err != nil {
		return TelegramReport{}, err
	}
	view, err := s.GetDay(ctx, user, dateStr)
	if err != nil {
		return TelegramReport{}, err
	}
	return s.deliverer.DeliverDay(ctx, user.ID, day.ID, view)
}
