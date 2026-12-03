package api

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestRequestTimeouts(t *testing.T) {
	for _, tc := range []struct {
		method string
		path   string
		want   time.Duration
	}{
		{http.MethodGet, "/api/garments", 15 * time.Second},
		{http.MethodGet, "/api/export/csv", 60 * time.Second},
		{http.MethodGet, "/api/export/json", 60 * time.Second},
		{http.MethodGet, "/api/health", 2 * time.Second},
		{http.MethodPost, "/api/garments/1/image/cutout/preview", 40 * time.Second},
		{http.MethodPut, "/api/garments/1/image/cutout", 40 * time.Second},
	} {
		t.Run(tc.path, func(t *testing.T) {
			req := httptest.NewRequestWithContext(t.Context(), tc.method, tc.path, nil)
			before := time.Now()
			var ctx context.Context
			requestTimeout(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
				ctx = r.Context()
			})).ServeHTTP(httptest.NewRecorder(), req)
			deadline, ok := ctx.Deadline()
			if !ok || deadline.Before(before.Add(tc.want)) || deadline.After(time.Now().Add(tc.want)) {
				t.Fatalf("request deadline = %v, want %s after start", deadline, tc.want)
			}
			if ctx.Err() != context.Canceled {
				t.Fatalf("request context after handler return: %v", ctx.Err())
			}
		})
	}
}
