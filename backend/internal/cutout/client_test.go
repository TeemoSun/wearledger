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
	if _, err := client.Refine(t.Context(), original, points, true); !errors.Is(err, ErrBusy) {
		t.Fatalf("manual cutout while automatic response is still streaming: %v", err)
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
