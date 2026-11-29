package cutout

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/media"
)

func Run(ctx context.Context, db *database.Store, storage *media.Storage, endpoint string) {
	client := &http.Client{
		Timeout:       20 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	for ctx.Err() == nil {
		claimCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
		job, err := db.ClaimCutout(claimCtx, time.Now())
		cancel()
		if err == nil {
			full, thumb, err := process(ctx, client, storage, endpoint, job.Original)
			if err != nil && ctx.Err() == nil {
				slog.Warn("garment cutout failed", "garment_id", job.GarmentID, "error", err)
			}
			// A canceled job remains pending and can be reclaimed after its lease expires.
			if ctx.Err() == nil {
				writeCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
				applied, err := db.FinishCutout(writeCtx, job, full, thumb)
				cancel()
				if err != nil {
					// The update may have committed before a connection error.
					// Keep the files so a committed result remains readable.
					slog.Warn("save cutout result", "garment_id", job.GarmentID, "error", err)
				} else if !applied {
					removeUnused(storage, job.GarmentID, full, thumb)
				}
				continue
			}
			removeUnused(storage, job.GarmentID, full, thumb)
		} else if !errors.Is(err, database.ErrNotFound) && ctx.Err() == nil {
			slog.Warn("claim cutout", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(500 * time.Millisecond):
		}
	}
}

func removeUnused(storage *media.Storage, garmentID int64, full, thumb string) {
	if err := errors.Join(storage.Remove(full), storage.Remove(thumb)); err != nil {
		slog.Warn("remove unused cutout", "garment_id", garmentID, "error", err)
	}
}

func process(ctx context.Context, client *http.Client, storage *media.Storage, endpoint, original string) (string, string, error) {
	file, info, err := storage.Open(original)
	if err != nil {
		return "", "", err
	}
	defer file.Close()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, file)
	if err != nil {
		return "", "", err
	}
	req.ContentLength = info.Size()
	req.Header.Set("Content-Type", "application/octet-stream")
	res, err := client.Do(req)
	if err != nil {
		return "", "", err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK || res.Header.Get("Content-Type") != "image/png" {
		return "", "", fmt.Errorf("cutout service returned %s", res.Status)
	}
	return storage.SaveCutout(res.Body)
}
