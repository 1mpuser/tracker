package store

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

type BrowserReminder struct {
	Kind      string `json:"kind"`
	Pomodoros int    `json:"pomodoros"`
}

func (s *PGStore) ClaimBrowserReminders(ctx context.Context, userID int64, date time.Time, kinds []string, pomodoroMin int) ([]BrowserReminder, error) {
	// Decide eligibility from one database snapshot, then let the unique key
	// give each eligible reminder to only one browser, even on concurrent requests.
	rows, err := s.pool.Query(ctx, `
		WITH eligible AS (
			SELECT kind, COALESCE(d."pomodoros", 0) AS pomodoros
			FROM "Settings" AS s
			LEFT JOIN "Day" AS d ON d."userId" = s."userId" AND d."date" = $2
			CROSS JOIN unnest($3::text[]) AS requested(kind)
			WHERE s."userId" = $1 AND s."notificationsEnabled"
			AND CASE kind
				WHEN 'plan' THEN NOT EXISTS (
					SELECT 1 FROM "GtdItem" WHERE `+gtdForDate+`
				)
				WHEN 'close-day' THEN NOT COALESCE(d."eveningClosed", false)
				WHEN 'pomodoros' THEN COALESCE(d."pomodoros", 0) < $4
				WHEN 'weekly-review' THEN true
				ELSE false
			END
		), claimed AS (
			INSERT INTO "BrowserReminder" ("userId", "date", "kind")
			SELECT $1, $2::date, kind FROM eligible ORDER BY kind
			ON CONFLICT DO NOTHING
			RETURNING "kind"
		)
		SELECT e.kind, e.pomodoros FROM eligible AS e JOIN claimed AS c ON c.kind = e.kind ORDER BY e.kind
	`, userID, date, kinds, pomodoroMin)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByName[BrowserReminder])
}
