package tests

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/TeemoSun/wearledger/internal/service"
)

func TestManualCutoutPreviewSaveAndReplacement(t *testing.T) {
	t.Parallel()

	var output bytes.Buffer
	img := image.NewNRGBA(image.Rect(0, 0, 800, 400))
	img.SetNRGBA(450, 200, color.NRGBA{R: 255, A: 255})
	if err := png.Encode(&output, img); err != nil {
		t.Fatal(err)
	}
	var calls, previews atomic.Int32
	var failNext atomic.Bool
	sidecar := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.Header.Get("X-Cutout-Preview") == "1" {
			previews.Add(1)
		}
		data, err := io.ReadAll(r.Body)
		if err != nil || !bytes.Equal(data, output.Bytes()) || r.Header.Get("X-Cutout-Points") != "[[0.56,0.5,1],[0.13,0.23,0]]" {
			t.Errorf("unexpected original or prompts: %v, %q", err, r.Header.Get("X-Cutout-Points"))
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if failNext.Swap(false) {
			w.WriteHeader(http.StatusUnprocessableEntity)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("X-Cutout-Model", "edgesam")
		_, _ = w.Write(output.Bytes())
	}))
	defer sidecar.Close()

	f := setupWithCutout(t, false, sidecar.URL)
	auth := login(t, f)
	g := createGarment(t, f, auth, garmentInput(categories(t, f, auth)[0].ID, "抠图测试"))
	path := garmentPath(g.ID)
	cutoutPath := path + "/image/cutout"
	file := upload(t, "file", "garment.png", output.Bytes())
	original := decode[service.Garment](t, check(t, send(t, f, auth, "POST", path+"/image", file, nil), 200))
	if original.CutoutStatus != "" || original.CutoutURL != "" || calls.Load() != 0 {
		t.Fatalf("upload triggered segmentation: %+v", original)
	}

	input := map[string]any{
		"image_path": original.ImagePath, "cutout_path": "",
		"points": [][]float64{{0.56, 0.5, 1}, {0.13, 0.23, 0}},
	}
	check(t, send(t, f, session{}, "POST", cutoutPath+"/preview", input, nil), 401)
	check(t, send(t, f, auth, "POST", cutoutPath+"/preview", map[string]any{
		"image_path": original.ImagePath, "points": [][]float64{{0.2, 0.3, 0}},
	}, nil), 400)

	failNext.Store(true)
	check(t, send(t, f, auth, "POST", cutoutPath+"/preview", input, nil), 422)
	preview := check(t, send(t, f, auth, "POST", cutoutPath+"/preview", input, nil), 200)
	if preview.header.Get("Content-Type") != "image/png" || !bytes.Equal(preview.body, output.Bytes()) {
		t.Fatalf("invalid cutout preview")
	}
	detail := decode[service.Garment](t, check(t, send(t, f, auth, "GET", path, nil, nil), 200))
	if detail.CutoutURL != "" || previews.Load() != 2 {
		t.Fatalf("preview persisted a cutout: %+v", detail)
	}

	ready := decode[service.Garment](t, check(t, send(t, f, auth, "PUT", cutoutPath, input, nil), 200))
	if ready.ImageURL != original.ImageURL || ready.Version != original.Version || ready.CutoutStatus != "ready" || ready.CutoutURL == "" {
		t.Fatalf("invalid saved cutout: %+v", ready)
	}
	check(t, send(t, f, auth, "PUT", cutoutPath, input, nil), 409)
	check(t, send(t, f, session{}, "GET", ready.CutoutURL, nil, nil), 401)
	thumbResponse := check(t, send(t, f, auth, "GET", ready.CutoutThumbURL, nil, nil), 200)
	thumb, err := png.Decode(bytes.NewReader(thumbResponse.body))
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, a := thumb.At(0, 0).RGBA(); a != 0 || thumb.Bounds().Dx() != 640 {
		t.Fatalf("thumbnail lost transparency or scale: alpha=%d bounds=%v", a, thumb.Bounds())
	}

	input["cutout_path"] = ready.CutoutPath
	resaved := decode[service.Garment](t, check(t, send(t, f, auth, "PUT", cutoutPath, input, nil), 200))
	for _, url := range []string{ready.CutoutURL, ready.CutoutThumbURL} {
		check(t, send(t, f, auth, "GET", url, nil, nil), 404)
	}
	input["cutout_path"] = resaved.CutoutPath
	check(t, send(t, f, auth, "POST", path+"/image", file, nil), 200)
	check(t, send(t, f, auth, "PUT", cutoutPath, input, nil), 409)
	for _, url := range []string{resaved.CutoutURL, resaved.CutoutThumbURL, original.ImageURL, original.ThumbURL} {
		check(t, send(t, f, auth, "GET", url, nil, nil), 404)
	}
	if calls.Load() != 4 {
		t.Fatalf("invalid or outdated prompts reached the model: %d requests", calls.Load())
	}
}
