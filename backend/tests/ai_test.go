package tests

import (
	"bytes"
	"encoding/csv"
	"errors"
	"fmt"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/service"
)

func TestAISettingsAndJobRemoval(t *testing.T) {
	t.Parallel()
	f := setupWithCutout(t, false, "http://unused.invalid/cutout")
	auth := login(t, f)
	ctx := t.Context()
	admin, err := f.store.UserByName(ctx, username)
	if err != nil {
		t.Fatal(err)
	}

	const settings = "/api/ai/settings"
	const jobs = "/api/ai/jobs"
	type settingsView struct {
		HasKey     bool `json:"has_key"`
		Configured bool `json:"configured"`
	}
	check(t, send(t, f, session{}, "GET", settings, nil, nil), 401)
	if view := decode[settingsView](t, check(t, send(t, f, auth, "GET", settings, nil, nil), 200)); view.HasKey || view.Configured {
		t.Fatalf("new settings = %+v", view)
	}
	input := map[string]string{"base_url": "https://127.0.0.1/v1", "model": "test-vision", "effort": "max", "api_key": "test-provider-key"}
	res := check(t, send(t, f, auth, "PUT", settings, input, nil), 200)
	if view := decode[settingsView](t, res); !view.HasKey || !view.Configured || bytes.Contains(res.body, []byte(input["api_key"])) {
		t.Fatalf("saved settings = %s", res.body)
	}
	input["api_key"] = ""
	check(t, send(t, f, auth, "PUT", settings, input, nil), 200)
	res = check(t, send(t, f, auth, "POST", settings+"/test", input, nil), 502)
	if !strings.Contains(string(res.body), "视觉 API 地址不可访问") {
		t.Fatalf("unexpected connection failure: %s", res.body)
	}
	input["base_url"] = "https://other.invalid/v1"
	check(t, send(t, f, auth, "PUT", settings, input, nil), 400)

	var data bytes.Buffer
	if err := png.Encode(&data, image.NewRGBA(image.Rect(0, 0, 8, 8))); err != nil {
		t.Fatal(err)
	}
	photo := upload(t, "file", "garment.png", data.Bytes())
	headers := map[string]string{"Idempotency-Key": "intake-removal-regression"}
	job := decode[database.AIJob](t, check(t, send(t, f, auth, "POST", jobs, photo, headers), 202))
	duplicate := decode[database.AIJob](t, check(t, send(t, f, auth, "POST", jobs, photo, headers), 202))
	if job.ID != duplicate.ID || job.Status != "queued" {
		t.Fatalf("queued job=%+v duplicate=%+v", job, duplicate)
	}
	path := fmt.Sprintf("%s/%d", jobs, job.ID)
	check(t, send(t, f, session{}, "DELETE", path, nil, nil), 401)
	check(t, send(t, f, auth, "DELETE", path, nil, map[string]string{"X-CSRF-Token": ""}), 403)
	check(t, send(t, f, auth, "DELETE", path, nil, nil), 409)

	fail := func() database.AIJob {
		t.Helper()
		now := time.Now()
		claimed, err := f.store.ClaimAIJob(ctx, now.Unix(), now.Add(time.Minute).Unix())
		if err != nil || claimed.ID != job.ID {
			t.Fatalf("claim = %+v, %v", claimed, err)
		}
		if err := f.store.EndAIJob(ctx, claimed, "测试失败", now.Unix()); err != nil {
			t.Fatal(err)
		}
		return claimed
	}
	failed := fail()
	if _, err := f.store.DeleteFailedAIJob(ctx, admin.ID+1, job.ID); !errors.Is(err, database.ErrNotFound) {
		t.Fatalf("other user deleted job: %v", err)
	}
	for _, file := range []string{failed.OriginalPath, failed.ThumbPath} {
		check(t, send(t, f, auth, "GET", "/api/uploads/"+file, nil, nil), 200)
	}

	start := make(chan struct{})
	statuses := make(chan int, 2)
	var requests sync.WaitGroup
	for _, action := range []struct{ method, path string }{{"DELETE", path}, {"POST", path + "/retry"}} {
		requests.Go(func() {
			<-start
			statuses <- send(t, f, auth, action.method, action.path, nil, nil).status
		})
	}
	close(start)
	requests.Wait()
	close(statuses)
	var outcomes []int
	for status := range statuses {
		outcomes = append(outcomes, status)
	}
	slices.Sort(outcomes)
	switch {
	case slices.Equal(outcomes, []int{202, 409}):
		fail()
		check(t, send(t, f, auth, "DELETE", path, nil, nil), 204)
	case slices.Equal(outcomes, []int{204, 409}):
	default:
		t.Fatalf("delete/retry outcomes = %v", outcomes)
	}
	for _, file := range []string{failed.OriginalPath, failed.ThumbPath} {
		if _, err := os.Stat(filepath.Join(f.cfg.UploadsDir, file)); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("photo %q still present: %v", file, err)
		}
	}
	list := decode[struct{ Jobs []database.AIJob }](t, check(t, send(t, f, auth, "GET", jobs, nil, nil), 200))
	if len(list.Jobs) != 0 {
		t.Fatalf("deleted job still listed: %+v", list.Jobs)
	}
}

func TestIncompleteAIIntakeGarment(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	auth := login(t, f)
	ctx := t.Context()
	admin, err := f.store.UserByName(ctx, username)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	_, _, err = f.store.CreateAIJob(ctx, admin.ID, "incomplete-regression", "", "", now.Unix())
	if err != nil {
		t.Fatal(err)
	}
	job, err := f.store.ClaimAIJob(ctx, now.Unix(), now.Add(time.Minute).Unix())
	if err != nil {
		t.Fatal(err)
	}
	input := garmentInput(categories(t, f, auth)[0].ID, "待补充资料")
	input.PriceUnknown, input.PurchaseDate, input.Seasons, input.PurchasePrice = true, "", nil, 0
	if err := f.store.FinishAIJob(ctx, job, input, "", "", now.Unix()); err != nil {
		t.Fatal(err)
	}
	result := decode[struct {
		Jobs []struct{ Garment service.Garment }
	}](t, check(t, send(t, f, auth, "GET", "/api/ai/jobs", nil, nil), 200))
	if len(result.Jobs) != 1 {
		t.Fatalf("completed jobs = %+v", result.Jobs)
	}
	garment := result.Jobs[0].Garment
	if !garment.PriceUnknown || garment.PurchaseDate != "" || len(garment.Seasons) != 0 || garment.CPW != nil {
		t.Fatalf("completed garment = %+v", garment)
	}
	path := garmentPath(garment.ID)
	check(t, send(t, f, auth, "PUT", path, input, nil), 200)
	check(t, send(t, f, auth, "POST", path+"/wear", nil, nil), 201)
	stats := decode[service.Overview](t, check(t, send(t, f, auth, "GET", "/api/stats/overview", nil, nil), 200))
	if stats.Summary.TotalCount != 1 || stats.Summary.TotalPrice != 0 || stats.Summary.AverageCPW != nil || len(stats.YearlySpend) != 0 {
		t.Fatalf("stats = %+v, years = %+v", stats.Summary, stats.YearlySpend)
	}

	exported := check(t, send(t, f, auth, "GET", "/api/export/csv", nil, nil), 200)
	rows, err := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(exported.body, []byte{0xef, 0xbb, 0xbf}))).ReadAll()
	if err != nil || len(rows) != 2 {
		t.Fatalf("CSV rows=%v, err=%v", rows, err)
	}
	for _, column := range []string{"seasons", "purchase_date", "purchase_price", "cpw"} {
		if index := slices.Index(rows[0], column); index < 0 || rows[1][index] != "" {
			t.Errorf("CSV column %s should be present and empty", column)
		}
	}
	complete := garmentInput(input.CategoryID, input.Name)
	check(t, send(t, f, auth, "PUT", path, complete, nil), 200)
	check(t, send(t, f, auth, "PUT", path, input, nil), 400)
}
