package database

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

type WearLog struct {
	ID        int64  `json:"id"`
	GarmentID int64  `json:"garment_id"`
	WornDate  string `json:"worn_date"`
	Note      string `json:"note"`
	CreatedAt int64  `json:"created_at"`
}

func scanWearLog(row scanner) (WearLog, error) {
	var log WearLog
	err := row.Scan(&log.ID, &log.GarmentID, &log.WornDate, &log.Note, &log.CreatedAt)
	return log, recordError(err)
}

func listWearLogs(ctx context.Context, q querier, garmentID int64) ([]WearLog, error) {
	return queryWearLogs(ctx, q, garmentID, 0, 0)
}

func queryWearLogs(ctx context.Context, q querier, garmentID int64, limit, offset int) ([]WearLog, error) {
	query := "SELECT id, garment_id, worn_date, note, created_at FROM wear_logs"
	var args []any
	if garmentID > 0 {
		query += " WHERE garment_id = $1"
		args = append(args, garmentID)
	}
	query += " ORDER BY worn_date DESC, id DESC"
	if limit > 0 {
		query += fmt.Sprintf(" LIMIT $%d OFFSET $%d", len(args)+1, len(args)+2)
		args = append(args, limit, offset)
	}
	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	return collect(rows, scanWearLog)
}

func (s *Store) AddWear(ctx context.Context, id int64, date, note string, now int64) (Garment, WearLog, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return Garment{}, WearLog{}, err
	}
	defer tx.Rollback()

	g, err := scanGarment(tx.QueryRowContext(ctx, `UPDATE garments SET wear_count = wear_count + 1,
		last_worn_at = GREATEST(last_worn_at, $1), updated_at = $2, version = version + 1
		WHERE id = $3 AND wear_count < $4 RETURNING `+garmentColumns, date, now, id, MaxWearCount))
	if errors.Is(err, ErrNotFound) {
		if err := tx.QueryRowContext(ctx, "SELECT id FROM garments WHERE id = $1", id).Scan(&id); err != nil {
			return Garment{}, WearLog{}, recordError(err)
		}
		return Garment{}, WearLog{}, ErrWearCountLimit
	}
	if err != nil {
		return Garment{}, WearLog{}, err
	}
	log, err := scanWearLog(tx.QueryRowContext(ctx, `INSERT INTO wear_logs (garment_id, worn_date, note, created_at)
		VALUES ($1, $2, $3, $4) RETURNING id, garment_id, worn_date, note, created_at`, id, date, note, now))
	if err != nil {
		return Garment{}, WearLog{}, err
	}
	return g, log, tx.Commit()
}

func (s *Store) DeleteWear(ctx context.Context, id, logID int64, now int64) (Garment, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return Garment{}, err
	}
	defer tx.Rollback()

	// Lock the garment first, matching AddWear and garment deletion.
	err = tx.QueryRowContext(ctx, "SELECT id FROM garments WHERE id = $1 FOR NO KEY UPDATE", id).Scan(&id)
	if err != nil {
		return Garment{}, recordError(err)
	}
	err = tx.QueryRowContext(ctx, "DELETE FROM wear_logs WHERE id = $1 AND garment_id = $2 RETURNING id", logID, id).Scan(&logID)
	if err != nil {
		return Garment{}, recordError(err)
	}
	g, err := scanGarment(tx.QueryRowContext(ctx, `UPDATE garments SET wear_count = GREATEST(0, wear_count - 1),
		last_worn_at = (SELECT MAX(worn_date) FROM wear_logs WHERE garment_id = $1),
		updated_at = $2, version = version + 1 WHERE id = $1 RETURNING `+garmentColumns, id, now))
	if err != nil {
		return Garment{}, err
	}
	return g, tx.Commit()
}
