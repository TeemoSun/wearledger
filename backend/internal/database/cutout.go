package database

import (
	"context"
	"time"
)

const CutoutPending = "pending"

type CutoutJob struct {
	GarmentID int64
	Original  string
	Claim     int64
}

func (s *Store) ClaimCutout(ctx context.Context, now time.Time) (CutoutJob, error) {
	var job CutoutJob
	err := s.db.QueryRowContext(ctx, `UPDATE garments SET cutout_claim_until = $2
		WHERE id = (SELECT id FROM garments WHERE cutout_status = 'pending' AND cutout_claim_until <= $1
			ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
		RETURNING id, image_path, cutout_claim_until`, now.UnixMilli(), now.Add(time.Minute).UnixMilli()).
		Scan(&job.GarmentID, &job.Original, &job.Claim)
	return job, recordError(err)
}

func (s *Store) FinishCutout(ctx context.Context, job CutoutJob, image, thumb string) (bool, error) {
	status := "ready"
	if image == "" {
		status = "failed"
	}
	result, err := s.db.ExecContext(ctx, `UPDATE garments SET
		cutout_status = $1, cutout_path = $2, cutout_thumb_path = $3, cutout_claim_until = 0
		WHERE id = $4 AND image_path = $5 AND cutout_claim_until = $6 AND cutout_status = 'pending'`,
		status, image, thumb, job.GarmentID, job.Original, job.Claim)
	if err != nil {
		return false, err
	}
	count, err := result.RowsAffected()
	return count == 1, err
}

func (s *Store) RetryCutout(ctx context.Context, id int64) (Garment, error) {
	return scanGarment(s.db.QueryRowContext(ctx, `UPDATE garments SET cutout_status = 'pending'
		WHERE id = $1 AND cutout_status = 'failed' AND image_path <> '' RETURNING `+garmentColumns, id))
}
