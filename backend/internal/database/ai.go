package database

import (
	"context"
	"database/sql"
	"errors"
)

type AISettings struct {
	BaseURL      string
	Model        string
	Effort       string
	EncryptedKey string
}

func (s *Store) AISettings(ctx context.Context) (AISettings, error) {
	var settings AISettings
	err := s.db.QueryRowContext(ctx, "SELECT base_url, model, effort, encrypted_key FROM ai_settings WHERE id = 1").
		Scan(&settings.BaseURL, &settings.Model, &settings.Effort, &settings.EncryptedKey)
	if errors.Is(err, sql.ErrNoRows) {
		return AISettings{Effort: "high"}, nil
	}
	return settings, err
}

func (s *Store) SaveAISettings(ctx context.Context, settings AISettings, previousURL string) (AISettings, error) {
	// An empty key preserves the key only at the same endpoint. This also protects a concurrent endpoint change.
	if settings.EncryptedKey == "" {
		err := s.db.QueryRowContext(ctx, `UPDATE ai_settings SET model = $1, effort = $2 WHERE id = 1 AND base_url = $3
			RETURNING encrypted_key`, settings.Model, settings.Effort, previousURL).Scan(&settings.EncryptedKey)
		return settings, recordError(err)
	}
	_, err := s.db.ExecContext(ctx, `INSERT INTO ai_settings (id, base_url, model, effort, encrypted_key) VALUES (1,$1,$2,$3,$4)
		ON CONFLICT (id) DO UPDATE SET base_url = EXCLUDED.base_url, model = EXCLUDED.model,
		effort = EXCLUDED.effort, encrypted_key = EXCLUDED.encrypted_key`, settings.BaseURL, settings.Model, settings.Effort, settings.EncryptedKey)
	return settings, err
}

type AIJob struct {
	ID           int64  `json:"id"`
	OriginalPath string `json:"-"`
	ThumbPath    string `json:"-"`
	Status       string `json:"status"`
	Stage        string `json:"stage"`
	Progress     int    `json:"progress"`
	Attempts     int    `json:"attempts"`
	ErrorMessage string `json:"error,omitempty"`
	GarmentID    *int64 `json:"garment_id,omitempty"`
	CreatedAt    int64  `json:"created_at"`
	UpdatedAt    int64  `json:"updated_at"`
}

const aiJobColumns = "id, original_path, thumb_path, status, stage, progress, attempts, error_message, garment_id, created_at, updated_at"

func scanAIJob(row scanner) (AIJob, error) {
	var j AIJob
	err := row.Scan(&j.ID, &j.OriginalPath, &j.ThumbPath, &j.Status, &j.Stage, &j.Progress, &j.Attempts, &j.ErrorMessage, &j.GarmentID, &j.CreatedAt, &j.UpdatedAt)
	return j, recordError(err)
}

func (s *Store) AIJobByRequest(ctx context.Context, user int64, key string) (AIJob, error) {
	return scanAIJob(s.db.QueryRowContext(ctx, "SELECT "+aiJobColumns+" FROM ai_intake_jobs WHERE user_id = $1 AND request_key = $2", user, key))
}

func (s *Store) CreateAIJob(ctx context.Context, user int64, key, original, thumb string, now int64) (AIJob, bool, error) {
	job, err := scanAIJob(s.db.QueryRowContext(ctx, `INSERT INTO ai_intake_jobs (user_id, request_key, original_path, thumb_path, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$5) ON CONFLICT (user_id, request_key) DO NOTHING RETURNING `+aiJobColumns, user, key, original, thumb, now))
	if errors.Is(err, ErrNotFound) {
		job, err = s.AIJobByRequest(ctx, user, key)
		return job, false, err
	}
	return job, err == nil, err
}

func (s *Store) AIJobs(ctx context.Context, user, recent int64) ([]AIJob, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT `+aiJobColumns+` FROM ai_intake_jobs
		WHERE user_id = $1 AND (status <> 'done' OR (garment_id IS NOT NULL AND updated_at >= $2))
		ORDER BY id DESC`, user, recent)
	if err != nil {
		return nil, err
	}
	return collect(rows, scanAIJob)
}

func (s *Store) RetryAIJob(ctx context.Context, user, id, now int64) (AIJob, error) {
	return scanAIJob(s.db.QueryRowContext(ctx, `UPDATE ai_intake_jobs SET status='queued', stage='', error_message='', lease_until=0, updated_at=$3
		WHERE user_id=$1 AND id=$2 AND status='failed' RETURNING `+aiJobColumns, user, id, now))
}

func (s *Store) ClaimAIJob(ctx context.Context, now, lease int64) (AIJob, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return AIJob{}, err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "SELECT pg_advisory_xact_lock($1)", int64(0x7765617261696a6f)); err != nil {
		return AIJob{}, err
	}
	job, err := scanAIJob(tx.QueryRowContext(ctx, `UPDATE ai_intake_jobs SET status='running', stage='recognizing', progress=10, attempts=attempts+1, updated_at=$1, lease_until=$2
		WHERE id=(SELECT id FROM ai_intake_jobs WHERE (status='queued' OR (status='running' AND lease_until <= $1))
			AND NOT EXISTS (SELECT 1 FROM ai_intake_jobs WHERE status='running' AND lease_until > $1)
			ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING `+aiJobColumns, now, lease))
	if err != nil {
		return AIJob{}, err
	}
	return job, tx.Commit()
}

func (s *Store) GarmentsByID(ctx context.Context, ids []int64) ([]Garment, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	return listGarments(ctx, s.db, "SELECT "+garmentColumns+" FROM garments WHERE id = ANY($1::bigint[])", ids)
}

func (s *Store) MarkAIJobStage(ctx context.Context, job AIJob, stage string, now int64) error {
	var id int64
	err := s.db.QueryRowContext(ctx, `UPDATE ai_intake_jobs SET stage=$3, progress=$4, updated_at=$5
		WHERE id=$1 AND status='running' AND attempts=$2 AND lease_until>$5 RETURNING id`, job.ID, job.Attempts, stage, stageProgress(stage), now).Scan(&id)
	return recordError(err)
}

// stageProgress maps each pipeline stage to a coarse completion percentage so the UI can
// render progress without reinterpreting stage names.
func stageProgress(stage string) int {
	switch stage {
	case "recognizing":
		return 10
	case "segmenting":
		return 35
	case "reviewing":
		return 60
	case "repairing":
		return 75
	case "saving":
		return 90
	}
	return 0
}

func (s *Store) RenewAIJob(ctx context.Context, job AIJob, now, lease int64) error {
	var id int64
	err := s.db.QueryRowContext(ctx, `UPDATE ai_intake_jobs SET lease_until=$4
		WHERE id=$1 AND status='running' AND attempts=$2 AND lease_until>$3 RETURNING id`, job.ID, job.Attempts, now, lease).Scan(&id)
	return recordError(err)
}

func (s *Store) EndAIJob(ctx context.Context, job AIJob, message string, now int64) error {
	status := "failed"
	if message == "" {
		status = "queued"
	}
	var id int64
	err := s.db.QueryRowContext(ctx, `UPDATE ai_intake_jobs SET status=$3, stage='', progress=0, error_message=$4, lease_until=0, updated_at=$5
		WHERE id=$1 AND status='running' AND attempts=$2 RETURNING id`, job.ID, job.Attempts, status, message, now).Scan(&id)
	return recordError(err)
}

func (s *Store) FinishAIJob(ctx context.Context, job AIJob, fields GarmentInput, full, thumb string, now int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var original, originalThumb string
	err = tx.QueryRowContext(ctx, `SELECT original_path, thumb_path FROM ai_intake_jobs
		WHERE id=$1 AND status='running' AND attempts=$2 AND lease_until>$3 FOR UPDATE`, job.ID, job.Attempts, now).Scan(&original, &originalThumb)
	if err != nil {
		return recordError(err)
	}
	g, err := createGarment(ctx, tx, fields, Images{ImagePath: original, ThumbPath: originalThumb,
		CutoutPath: full, CutoutThumbPath: thumb, CutoutStatus: "ready"}, now)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `UPDATE ai_intake_jobs SET status='done', stage='', progress=100, original_path='', thumb_path='',
		garment_id=$2, lease_until=0, updated_at=$3 WHERE id=$1`, job.ID, g.ID, now)
	if err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) DeleteFailedAIJob(ctx context.Context, user, id int64) (AIJob, error) {
	return scanAIJob(s.db.QueryRowContext(ctx, `DELETE FROM ai_intake_jobs
  WHERE user_id=$1 AND id=$2 AND status='failed' RETURNING `+aiJobColumns, user, id))
}
