package cutout

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/TeemoSun/wearledger/internal/media"
)

var ErrNoMask = errors.New("cutout service could not separate a foreground")

var manualClient = &http.Client{
	Timeout:       12 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

var autoClient = &http.Client{
	Timeout:       35 * time.Second,
	CheckRedirect: manualClient.CheckRedirect,
}

// Refine streams the stored original to the internal service. The caller closes the returned body.
func Refine(ctx context.Context, storage *media.Storage, endpoint, original string, points [][]float64, preview bool) (io.ReadCloser, error) {
	prompts, err := json.Marshal(points)
	if err != nil {
		return nil, err
	}
	return request(ctx, manualClient, storage, endpoint, original, "X-Cutout-Points", prompts, preview)
}

type Guide struct {
	Box    [4]float64   `json:"box"`
	Keep   [][2]float64 `json:"keep,omitempty"`
	Remove [][2]float64 `json:"remove,omitempty"`
}

func Auto(ctx context.Context, storage *media.Storage, endpoint, original string, guide Guide) (io.ReadCloser, error) {
	u, err := url.Parse(endpoint)
	if err != nil {
		return nil, err
	}
	u.Path, u.RawPath = strings.TrimRight(u.Path, "/")+"/auto", ""
	prompts, err := json.Marshal(guide)
	if err != nil {
		return nil, err
	}
	return request(ctx, autoClient, storage, u.String(), original, "X-Cutout-Guide", prompts, false)
}

func request(ctx context.Context, client *http.Client, storage *media.Storage, endpoint, original, header string, prompts []byte, preview bool) (io.ReadCloser, error) {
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
	req.Header.Set(header, string(prompts))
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
