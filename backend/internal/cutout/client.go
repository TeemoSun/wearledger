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

var (
	ErrNoMask       = errors.New("cutout service could not separate a foreground")
	ErrBusy         = errors.New("cutout service is busy")
	ErrInvalidImage = errors.New("could not read cutout result")
)

type Client struct {
	storage  *media.Storage
	endpoint string
	slot     chan struct{}
}

func NewClient(storage *media.Storage, endpoint string) *Client {
	return &Client{storage: storage, endpoint: endpoint, slot: make(chan struct{}, 1)}
}

func (c *Client) Enabled() bool {
	return c.endpoint != ""
}

var httpClient = &http.Client{
	Timeout:       35 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

// Refine fails fast if another inference is in progress.
func (c *Client) Refine(ctx context.Context, original string, points [][]float64, preview bool) ([]byte, error) {
	prompts, err := json.Marshal(points)
	if err != nil {
		return nil, err
	}
	select {
	case c.slot <- struct{}{}:
		defer func() { <-c.slot }()
	default:
		return nil, ErrBusy
	}
	return c.request(ctx, c.endpoint, original, "X-Cutout-Points", prompts, preview)
}

type Guide struct {
	Box    [4]float64   `json:"box"`
	Keep   [][2]float64 `json:"keep,omitempty"`
	Remove [][2]float64 `json:"remove,omitempty"`
}

// Auto waits for the shared inference slot while its job is active.
func (c *Client) Auto(ctx context.Context, original string, guide Guide) ([]byte, error) {
	u, err := url.Parse(c.endpoint)
	if err != nil {
		return nil, err
	}
	u.Path, u.RawPath = strings.TrimRight(u.Path, "/")+"/auto", ""
	prompts, err := json.Marshal(guide)
	if err != nil {
		return nil, err
	}
	select {
	case c.slot <- struct{}{}:
		defer func() { <-c.slot }()
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	return c.request(ctx, u.String(), original, "X-Cutout-Guide", prompts, false)
}

func (c *Client) request(ctx context.Context, endpoint, original, header string, prompts []byte, preview bool) ([]byte, error) {
	file, info, err := c.storage.Open(original)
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
	res, err := httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusOK && res.Header.Get("Content-Type") == "image/png" &&
		res.Header.Get("X-Cutout-Model") == "edgesam" {
		data, err := io.ReadAll(io.LimitReader(res.Body, media.MaxBytes+1))
		if err != nil || len(data) > media.MaxBytes {
			return nil, ErrInvalidImage
		}
		return data, nil
	}
	if res.StatusCode == http.StatusUnprocessableEntity {
		return nil, ErrNoMask
	}
	return nil, fmt.Errorf("cutout service returned %s", res.Status)
}
