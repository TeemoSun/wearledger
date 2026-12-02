package cutout

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/TeemoSun/wearledger/internal/media"
)

var ErrNoMask = errors.New("cutout service could not separate a foreground")

var client = &http.Client{
	Timeout:       12 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

// Refine streams the stored original to the internal service. The caller closes the returned body.
func Refine(ctx context.Context, storage *media.Storage, endpoint, original string, points [][]float64, preview bool) (io.ReadCloser, error) {
	prompts, err := json.Marshal(points)
	if err != nil {
		return nil, err
	}
	file, info, err := storage.Open(original)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, file)
	if err != nil {
		return nil, err
	}
	req.ContentLength = info.Size()
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("X-Cutout-Points", string(prompts))
	if preview {
		req.Header.Set("X-Cutout-Preview", "1")
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode == http.StatusOK && res.Header.Get("Content-Type") == "image/png" &&
		res.Header.Get("X-Cutout-Model") == "edgesam" {
		return res.Body, nil
	}
	res.Body.Close()
	if res.StatusCode == http.StatusUnprocessableEntity {
		return nil, ErrNoMask
	}
	return nil, fmt.Errorf("cutout service returned %s", res.Status)
}
