package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *PGStore) CloseBackfillDay(ctx context.Context, userID int64, date time.Time, pomodoros *int, categoryKeys []string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO "Day" ("userId", "date") VALUES ($1, $2)
			ON CONFLICT ("userId", "date") DO NOTHING`, userID, date); err != nil {
			return err
		}
		day, err := scanDay(tx.QueryRow(ctx, `SELECT `+dayCols+` FROM "Day"
			WHERE "userId" = $1 AND "date" = $2 FOR UPDATE`, userID, date))
		if err != nil {
			return err
		}
		if day.EveningClosed {
			return ErrBackfillClosed
		}
		if pomodoros != nil && day.Pomodoros != 0 {
			return ErrBackfillPomodorosRecorded
		}
		for _, key := range categoryKeys {
			var categoryID int64
			err := tx.QueryRow(ctx, `SELECT "id" FROM "Category"
				WHERE "userId" = $1 AND "key" = $2 AND NOT "archived" FOR SHARE`, userID, key).Scan(&categoryID)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrBackfillCategoryUnavailable
			}
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `INSERT INTO "DayCategoryStatus" ("dayId", "categoryId", "done")
				VALUES ($1, $2, true) ON CONFLICT ("dayId", "categoryId") DO UPDATE SET "done" = true`,
				day.ID, categoryID); err != nil {
				return err
			}
		}
		_, err = tx.Exec(ctx, `UPDATE "Day" SET "eveningClosed" = true, "pomodoros" = COALESCE($2, "pomodoros")
			WHERE "id" = $1`, day.ID, pomodoros)
		return err
	})
}
