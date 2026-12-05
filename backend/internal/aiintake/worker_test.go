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

	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/media"
	"github.com/TeemoSun/wearledger/internal/testdb"
)

func TestJobRetrySavesExactlyOnce(t *testing.T) {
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

	// 第一次识别故意返回 wrong shape（no_garment），第二次返回完整资料，
	// 以验证失败任务重试后只创建一条衣物记录。
	var recognizes atomic.Int32
	model := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request providerRequest
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
			t.Error(err)
			w.WriteHeader(400)
			return
		}
		var result any
		if step := recognizes.Add(1); step == 1 {
			result = prediction{Status: "no_garment"}
		} else {
			result = prediction{Status: "ok", Name: "灰蓝短袖", CategoryID: categoryID, Color: "灰蓝色",
				ColorHex: "#3a465e", Seasons: []string{"summer"}}
		}
		answer, _ := json.Marshal(result)
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []any{
			map[string]any{"finish_reason": "stop", "message": map[string]string{"content": string(answer)}},
		}})
	}))
	defer model.Close()

	worker, err := NewWorker(store, storage, seed)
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
	if _, err := store.SaveAISettings(ctx, database.AISettings{BaseURL: "https://model.example/v1", Model: "glm", Effort: "high", EncryptedKey: key}, ""); err != nil {
		t.Fatal(err)
	}
	photo := image.NewRGBA(image.Rect(0, 0, 100, 100))
	draw.Draw(photo, photo.Bounds(), image.White, image.Point{}, draw.Src)
	// 中央画一块蓝灰色布料，供主色提取采样。
	draw.Draw(photo, image.Rect(18, 20, 82, 80), image.NewUniform(color.NRGBA{58, 70, 94, 255}), image.Point{}, draw.Src)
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
		list[0].GarmentID == nil || list[0].OriginalPath != "" {
		t.Fatalf("unexpected completed job: %#v, error=%v", list, err)
	}
	garments, count, err := store.Garments(ctx, database.GarmentFilter{Sort: "purchase_date_desc"})
	if err != nil || count != 1 || garments[0].ID != *list[0].GarmentID || !garments[0].PriceUnknown ||
		garments[0].PurchaseDate != "" || garments[0].ImagePath != original ||
		garments[0].ColorHex != "#3A465E" || garments[0].Color != "灰蓝色" || garments[0].Name != "灰蓝短袖" {
		t.Fatalf("unexpected recorded garments: %#v %v", garments, err)
	}
}

func TestNormalizeColorHex(t *testing.T) {
	cases := map[string]string{
		"#3a465e": "#3A465E",
		" #b89 ":  "#BB8899",
		"#B8A888": "#B8A888",
		"#F00":    "#FF0000",
		"":        "",
		"f0f":     "",
		"#12345":  "",
		"red":     "",
	}
	for input, want := range cases {
		got, err := normalizeColorHex(input)
		if err != nil && want != "" {
			t.Fatalf("normalizeColorHex(%q) unexpected error: %v", input, err)
		}
		if got != want {
			t.Fatalf("normalizeColorHex(%q) = %q, want %q", input, got, want)
		}
	}
	if _, err := normalizeColorHex("#12345"); err == nil {
		t.Fatal("invalid hex must be rejected")
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
