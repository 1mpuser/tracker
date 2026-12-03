package integration

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/1mpuser/tracker/backend-go/internal/categories"
	"github.com/1mpuser/tracker/backend-go/internal/store"
	"github.com/jackc/pgx/v5"
)

func TestBackfillPreservesRecordedPomodorosAndRollsBackInvalidSpheres(t *testing.T) {
	st := store.NewPGStore(setupPool(t))
	ctx := context.Background()
	user := newUser(t, st)
	cat, err := categories.NewService(st).Create(ctx, user.ID, categories.CreateDTO{Key: "reading", Label: "Чтение"})
	if err != nil {
		t.Fatal(err)
	}
	date := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	count := 5

	err = st.CloseBackfillDay(ctx, user.ID, date, &count, []string{cat.Key, "missing"})
	if !errors.Is(err, store.ErrBackfillCategoryUnavailable) {
		t.Fatalf("bad category must reject the entire update, got %v", err)
	}
	if _, err := st.FindDay(ctx, user.ID, date); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("failed transaction created a day: %v", err)
	}

	if _, err := st.CreateDay(ctx, user.ID, date); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateDayPomodoros(ctx, user.ID, date, 3); err != nil {
		t.Fatal(err)
	}
	err = st.CloseBackfillDay(ctx, user.ID, date, &count, []string{cat.Key})
	if !errors.Is(err, store.ErrBackfillPomodorosRecorded) {
		t.Fatalf("past count must be protected, got %v", err)
	}
	if err := st.CloseBackfillDay(ctx, user.ID, date, nil, []string{cat.Key}); err != nil {
		t.Fatal(err)
	}
	if err := st.CloseBackfillDay(ctx, user.ID, date, nil, nil); !errors.Is(err, store.ErrBackfillClosed) {
		t.Fatalf("closed day must stay locked, got %v", err)
	}
	day, err := st.FindDay(ctx, user.ID, date)
	if err != nil || day.Pomodoros != 3 || !day.EveningClosed {
		t.Fatalf("saved day: %+v, %v", day, err)
	}
	spheres, err := st.ListCategoryStatuses(ctx, day.ID)
	if err != nil || len(spheres) != 1 || spheres[0].CategoryID != cat.ID || !spheres[0].Done {
		t.Fatalf("saved spheres: %+v, %v", spheres, err)
	}
}

func TestBackfillConcurrentCloseCommitsOnce(t *testing.T) {
	st := store.NewPGStore(setupPool(t))
	ctx := context.Background()
	user := newUser(t, st)
	date := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	start := make(chan struct{})
	results := make(chan error, 2)
	for _, count := range []int{4, 5} {
		go func(count int) {
			<-start
			results <- st.CloseBackfillDay(ctx, user.ID, date, &count, nil)
		}(count)
	}
	close(start)
	first, second := <-results, <-results
	if first == nil {
		first, second = second, first
	}
	if !errors.Is(first, store.ErrBackfillClosed) || second != nil {
		t.Fatalf("exactly one close must succeed, got %v and %v", first, second)
	}
	day, err := st.FindDay(ctx, user.ID, date)
	if err != nil || !day.EveningClosed || (day.Pomodoros != 4 && day.Pomodoros != 5) {
		t.Fatalf("saved day: %+v, %v", day, err)
	}
}
