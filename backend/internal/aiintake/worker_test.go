package aiintake

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/TeemoSun/wearledger/internal/cutout"
	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/media"
	"github.com/TeemoSun/wearledger/internal/testdb"
)

func TestJobRetryRepairsAndSavesExactlyOnce(t *testing.T) {
	ctx := context.Background()
	store, err := database.Open(ctx, testdb.NewSchema(t))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	const seed = "test-only-key-seed"
	if err := store.SyncAdmin(ctx, "test-admin", "Test-password-123", seed, time.Now().Unix()); err != nil {
		t.Fatal(err)
	}
	user, err := store.UserByName(ctx, "test-admin")
	if err != nil {
		t.Fatal(err)
	}
	storage, err := media.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}

	var categoryID int64
	categories, err := store.Categories(ctx)
	if err != nil || len(categories) == 0 {
		t.Fatalf("categories %v: %v", categories, err)
	}
	categoryID = categories[0].ID

	var masks atomic.Int32
	sidecar := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var guide cutout.Guide
		if r.URL.Path != "/cutout/auto" || json.Unmarshal([]byte(r.Header.Get("X-Cutout-Guide")), &guide) != nil {
			t.Error("invalid auto-cutout request")
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		masks.Add(1)
		bounds := image.Rect(18, 20, 55, 78)
		if len(guide.Keep) > 2 {
			bounds.Max.X = 74
		}
		mask := image.NewNRGBA(image.Rect(0, 0, 100, 100))
		draw.Draw(mask, bounds, image.NewUniform(color.NRGBA{58, 70, 94, 255}), image.Point{}, draw.Src)
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("X-Cutout-Model", "edgesam")
		_ = png.Encode(w, mask)
	}))
	defer sidecar.Close()

	var reviews atomic.Int32
	model := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request providerRequest
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
			t.Error(err)
			w.WriteHeader(400)
			return
		}
		prompt := request.Messages[0].Content[1].Text
		var result any
		switch {
		case strings.Contains(prompt, "录入一件主要衣物"):
			result = prediction{Status: "ok", Name: "灰蓝短袖", CategoryID: categoryID, Color: "灰蓝色", Seasons: []string{"summer"},
				Box: []int{180, 200, 750, 780}, Keep: [][]int{{330, 340}, {500, 600}}}
		case strings.Contains(prompt, "验收报告"):
			result = correction{Action: "local", Region: []int{520, 190, 800, 820}, Keep: [][]int{{650, 500}}}
		default:
			step := reviews.Add(1)
			result = map[string]bool{"missing": step == 2, "extra": false, "wrong_target": step == 1, "uncertain": false}
		}
		answer, _ := json.Marshal(result)
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []any{
			map[string]any{"finish_reason": "stop", "message": map[string]string{"content": string(answer)}},
		}})
	}))
	defer model.Close()

	worker, err := NewWorker(store, storage, cutout.NewClient(storage, sidecar.URL+"/cutout"), seed)
	if err != nil {
		t.Fatal(err)
	}
	// Route the fake HTTPS provider to the in-process HTTP server.
	worker.client = &Client{http: &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		target := model.URL
		r.URL.Scheme = "http"
		r.URL.Host = strings.TrimPrefix(target, "http://")
		return http.DefaultTransport.RoundTrip(r)
	})}}
	key, err := worker.secrets.Seal("mock-key", "https://model.example/v1")
	if err != nil {
		t.Fatal(err)
	}
	_, err = store.SaveAISettings(ctx, database.AISettings{BaseURL: "https://model.example/v1", Model: "glm", Effort: "high", EncryptedKey: key}, "")
	if err != nil {
		t.Fatal(err)
	}
	photo := image.NewRGBA(image.Rect(0, 0, 100, 100))
	draw.Draw(photo, photo.Bounds(), image.White, image.Point{}, draw.Src)
	var content bytes.Buffer
	if err := png.Encode(&content, photo); err != nil {
		t.Fatal(err)
	}
	original, thumb, err := storage.Save(&content)
	if err != nil {
		t.Fatal(err)
	}

	now := time.Now().Unix()
	job, created, err := store.CreateAIJob(ctx, user.ID, "request-testing-0001", original, thumb, now)
	if err != nil || !created {
		t.Fatalf("create job %v %v", created, err)
	}
	duplicate, created, err := store.CreateAIJob(ctx, user.ID, "request-testing-0001", "unused", "unused", now)
	if err != nil || created || duplicate.ID != job.ID {
		t.Fatalf("duplicate job %#v %t %v", duplicate, created, err)
	}
	run := func() {
		t.Helper()
		now := time.Now().Unix()
		claimed, err := store.ClaimAIJob(ctx, now, now+120)
		if err != nil {
			t.Fatal(err)
		}
		worker.runJob(ctx, claimed)
	}
	run()
	list, err := store.AIJobs(ctx, user.ID, 0)
	if err != nil || len(list) != 1 || list[0].Status != "failed" || list[0].OriginalPath != original {
		t.Fatalf("first attempt not preserved: %#v %v", list, err)
	}
	if _, count, err := store.Garments(ctx, database.GarmentFilter{Sort: "updated_desc"}); err != nil || count != 0 {
		t.Fatalf("failed job created wardrobe record: %d %v", count, err)
	}
	if _, err := store.RetryAIJob(ctx, user.ID, job.ID, time.Now().Unix()); err != nil {
		t.Fatal(err)
	}
	run()
	list, err = store.AIJobs(ctx, user.ID, 0)
	if err != nil || len(list) != 1 || list[0].Status != "done" || list[0].Attempts != 2 ||
		list[0].GarmentID == nil || list[0].OriginalPath != "" || masks.Load() != 3 || reviews.Load() != 3 {
		t.Fatalf("unexpected completed job or calls: %#v, masks=%d, reviews=%d, error=%v", list, masks.Load(), reviews.Load(), err)
	}
	garments, count, err := store.Garments(ctx, database.GarmentFilter{Sort: "purchase_date_desc"})
	if err != nil || count != 1 || garments[0].ID != *list[0].GarmentID || !garments[0].PriceUnknown ||
		garments[0].PurchaseDate != "" || garments[0].ImagePath != original || garments[0].CutoutPath == "" ||
		garments[0].ColorHex != "#3a465e" {
		t.Fatalf("unexpected recorded garments: %#v %v", garments, err)
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
