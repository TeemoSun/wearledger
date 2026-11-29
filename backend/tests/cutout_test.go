package tests

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/TeemoSun/wearledger/internal/cutout"
	"github.com/TeemoSun/wearledger/internal/media"
	"github.com/TeemoSun/wearledger/internal/service"
)

func TestCutoutRetryReplacementAndTransparency(t *testing.T) {
	t.Parallel()
	var output bytes.Buffer
	img := image.NewNRGBA(image.Rect(0, 0, 800, 400))
	img.SetNRGBA(450, 200, color.NRGBA{R: 255, A: 255})
	if err := png.Encode(&output, img); err != nil {
		t.Fatal(err)
	}
	var calls atomic.Int32
	sidecar := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if calls.Add(1) == 1 {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Write(output.Bytes())
	}))
	defer sidecar.Close()

	f := setupWithCutout(t, false, sidecar.URL)
	auth := login(t, f)
	g := createGarment(t, f, auth, garmentInput(categories(t, f, auth)[0].ID, "抠图测试"))
	path := garmentPath(g.ID)
	file := upload(t, "file", "garment.png", output.Bytes())
	first := decode[service.Garment](t, check(t, send(t, f, auth, "POST", path+"/image", file, nil), 200))
	oldJob, err := f.store.ClaimCutout(t.Context(), time.Now())
	if err != nil || oldJob.Original != first.ImagePath {
		t.Fatalf("claim replaced image: %+v, %v", oldJob, err)
	}
	second := decode[service.Garment](t, check(t, send(t, f, auth, "POST", path+"/image", file, nil), 200))
	if applied, err := f.store.FinishCutout(t.Context(), oldJob, "old.png", "old_thumb.png"); applied || err != nil {
		t.Fatalf("obsolete result applied: %v, %v", applied, err)
	}

	storage, err := media.New(f.cfg.UploadsDir)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan struct{})
	go func() {
		defer close(done)
		cutout.Run(ctx, f.store, storage, sidecar.URL)
	}()
	defer func() {
		cancel()
		<-done
	}()

	waitFor := func(status string) service.Garment {
		t.Helper()
		deadline := time.Now().Add(8 * time.Second)
		for time.Now().Before(deadline) {
			detail := decode[service.Garment](t, check(t, send(t, f, auth, "GET", path, nil, nil), 200))
			if detail.CutoutStatus == status {
				return detail
			}
			time.Sleep(50 * time.Millisecond)
		}
		t.Fatalf("cutout never reached %q", status)
		return service.Garment{}
	}
	failed := waitFor("failed")
	check(t, send(t, f, auth, "GET", failed.ImageURL, nil, nil), 200)
	check(t, send(t, f, auth, "POST", path+"/image/cutout", nil, nil), 202)
	ready := waitFor("ready")
	if ready.ImageURL != second.ImageURL || ready.Version != second.Version || ready.CutoutURL == "" {
		t.Fatalf("cutout changed the original or edit version: %+v", ready)
	}
	check(t, send(t, f, session{}, "GET", ready.CutoutURL, nil, nil), 401)
	response := check(t, send(t, f, auth, "GET", ready.CutoutThumbURL, nil, nil), 200)
	thumb, err := png.Decode(bytes.NewReader(response.body))
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, a := thumb.At(0, 0).RGBA(); a != 0 || thumb.Bounds().Dx() != 640 {
		t.Fatalf("thumbnail lost transparency or scale: alpha=%d bounds=%v", a, thumb.Bounds())
	}
	check(t, send(t, f, auth, "DELETE", path+"/image", nil, nil), 200)
	for _, url := range []string{ready.CutoutURL, ready.CutoutThumbURL, ready.ImageURL, ready.ThumbURL} {
		check(t, send(t, f, auth, "GET", url, nil, nil), 404)
	}
}
