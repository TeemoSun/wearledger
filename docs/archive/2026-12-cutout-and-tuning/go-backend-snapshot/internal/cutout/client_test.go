package cutout

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/TeemoSun/wearledger/internal/media"
)

func TestCutoutSharesSlotUntilSidecarResponseIsRead(t *testing.T) {
	storage, err := media.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	var photo bytes.Buffer
	if err := png.Encode(&photo, image.NewRGBA(image.Rect(0, 0, 8, 8))); err != nil {
		t.Fatal(err)
	}
	original, _, err := storage.Save(bytes.NewReader(photo.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	started, release := make(chan struct{}), make(chan struct{})
	sidecar := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("X-Cutout-Model", "edgesam")
		if r.URL.Path == "/cutout/auto" {
			w.(http.Flusher).Flush()
			close(started)
			<-release
		}
		_, _ = w.Write(photo.Bytes())
	}))
	defer sidecar.Close()
	defer func() {
		select {
		case <-release:
		default:
			close(release)
		}
	}()
	client := NewClient(storage, sidecar.URL+"/cutout")
	client.queueWait = 50 * time.Millisecond
	result := make(chan error, 1)
	go func() {
		_, err := client.Auto(t.Context(), original, Guide{})
		result <- err
	}()
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("automatic cutout did not reach sidecar")
	}
	points := [][]float64{{.4, .5, 1}}
	began := time.Now()
	if _, err := client.Refine(t.Context(), original, points, true); !errors.Is(err, ErrBusy) {
		t.Fatalf("manual cutout while automatic response is still streaming: %v", err)
	}
	if elapsed := time.Since(began); elapsed < 40*time.Millisecond {
		t.Fatalf("manual cutout did not queue for the slot before reporting busy: %v", elapsed)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := client.Auto(ctx, original, Guide{}); !errors.Is(err, context.Canceled) {
		t.Fatalf("waiting automatic cutout: %v", err)
	}
	close(release)
	if err := <-result; err != nil {
		t.Fatal(err)
	}
	data, err := client.Refine(t.Context(), original, points, true)
	if err != nil || !bytes.Equal(data, photo.Bytes()) {
		t.Fatalf("manual cutout after automatic cutout: %v", err)
	}
}

// A background inference that finishes while the user is saving must not fail the
// interactive save: Refine queues for the slot instead of rejecting immediately.
func TestManualCutoutQueuesUntilBackgroundJobReleases(t *testing.T) {
	storage, err := media.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	var photo bytes.Buffer
	if err := png.Encode(&photo, image.NewRGBA(image.Rect(0, 0, 8, 8))); err != nil {
		t.Fatal(err)
	}
	original, _, err := storage.Save(bytes.NewReader(photo.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	started, release := make(chan struct{}), make(chan struct{})
	sidecar := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		if r.URL.Path == "/cutout/auto" {
			close(started)
			<-release
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("X-Cutout-Model", "edgesam")
		_, _ = w.Write(photo.Bytes())
	}))
	defer sidecar.Close()
	client := NewClient(storage, sidecar.URL+"/cutout")
	client.queueWait = 5 * time.Second
	go func() { _, _ = client.Auto(t.Context(), original, Guide{}) }()
	<-started
	done := make(chan error, 1)
	go func() {
		_, err := client.Refine(t.Context(), original, [][]float64{{.4, .5, 1}}, true)
		done <- err
	}()
	select {
	case err := <-done:
		t.Fatalf("manual cutout gave up while the slot was about to free up: %v", err)
	case <-time.After(100 * time.Millisecond):
	}
	close(release)
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("manual cutout never acquired the released slot")
	}
}
