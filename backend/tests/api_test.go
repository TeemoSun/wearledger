package tests

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/http/httptrace"
	"net/netip"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/TeemoSun/wearledger/internal/api"
	"github.com/TeemoSun/wearledger/internal/config"
	"github.com/TeemoSun/wearledger/internal/cutout"
	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/media"
	"github.com/TeemoSun/wearledger/internal/service"
	"github.com/TeemoSun/wearledger/internal/testdb"
)

const (
	username = "test-admin"
	password = "test-only!password"
	secret   = "test-only-JWT-signing-secret"
)

type fixture struct {
	*httptest.Server
	store *database.Store
	cfg   config.Config
	loc   *time.Location
}

func setup(t *testing.T, behindProxy bool) *fixture {
	t.Helper()
	return setupWithCutout(t, behindProxy, "")
}

func setupWithCutout(t *testing.T, behindProxy bool, endpoint string) *fixture {
	t.Helper()
	dir := t.TempDir()
	cfg := config.Config{
		DatabaseURL: testdb.NewSchema(t), UploadsDir: filepath.Join(dir, "uploads"),
		StaticDir: filepath.Join(dir, "static"), TZ: "Pacific/Kiritimati",
		AuthUsername: username, AuthPassword: password, JWTSecret: secret, CookieSecure: "false", CutoutURL: endpoint,
	}
	if behindProxy {
		cfg.TrustProxy = true
		cfg.TrustedProxies = []netip.Prefix{netip.MustParsePrefix("127.0.0.1/32")}
		cfg.CookieSecure = "auto"
	}
	loc, err := time.LoadLocation(cfg.TZ)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(cfg.StaticDir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(cfg.StaticDir, "index.html"), []byte("<html>SPA</html>"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(cfg.StaticDir, "app.js"), []byte("console.log('asset')"), 0600); err != nil {
		t.Fatal(err)
	}

	store, err := database.Open(context.Background(), cfg.DatabaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	if err := store.SyncAdmin(context.Background(), cfg.AuthUsername, cfg.AuthPassword, cfg.JWTSecret, time.Now().Unix()); err != nil {
		t.Fatal(err)
	}
	uploads, err := media.New(cfg.UploadsDir)
	if err != nil {
		t.Fatal(err)
	}
	handler, err := api.New(cfg, store, uploads, loc, cutout.NewClient(uploads, endpoint))
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	return &fixture{Server: server, store: store, cfg: cfg, loc: loc}
}

type response struct {
	status  int
	header  http.Header
	cookies []*http.Cookie
	body    []byte
}

type session struct {
	Access  *http.Cookie
	Refresh *http.Cookie
	CSRF    string
}

type authBody struct {
	User struct {
		ID       int64  `json:"id"`
		Username string `json:"username"`
	} `json:"user"`
	CSRF  string `json:"csrfToken"`
	Today string `json:"today"`
}

type rawJSON string

func send(t *testing.T, f *fixture, auth session, method, path string, body any, headers map[string]string) response {
	t.Helper()
	var reader io.Reader
	contentType := "application/json"
	switch value := body.(type) {
	case nil:
	case rawJSON:
		reader = strings.NewReader(string(value))
	case multipartImage:
		reader, contentType = bytes.NewReader(value.body), value.contentType
	default:
		data, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		reader = bytes.NewReader(data)
	}
	req, err := http.NewRequest(method, f.URL+path, reader)
	if err != nil {
		t.Fatal(err)
	}
	if method == http.MethodPost && strings.HasPrefix(path, "/api/auth/") {
		req.Header.Set("Origin", f.URL)
	}
	if reader != nil {
		req.Header.Set("Content-Type", contentType)
	}
	if auth.Access != nil {
		req.AddCookie(auth.Access)
	}
	if auth.Refresh != nil && strings.HasPrefix(path, "/api/auth/") {
		req.AddCookie(auth.Refresh)
	}
	if auth.CSRF != "" {
		req.Header.Set("X-CSRF-Token", auth.CSRF)
	}
	for key, value := range headers {
		if value == "" {
			req.Header.Del(key)
		} else {
			req.Header.Set(key, value)
		}
	}
	res, err := f.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	data, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	if strings.HasPrefix(path, "/api") && res.Header.Get("Cache-Control") != "no-store" {
		t.Errorf("%s %s sent Cache-Control %q", method, path, res.Header.Get("Cache-Control"))
	}
	return response{res.StatusCode, res.Header, res.Cookies(), data}
}

func check(t *testing.T, res response, want int) response {
	t.Helper()
	if res.status != want {
		t.Fatalf("HTTP %d, want %d, body %s", res.status, want, res.body)
	}
	return res
}

func decode[T any](t *testing.T, res response) T {
	t.Helper()
	var value T
	if err := json.Unmarshal(res.body, &value); err != nil {
		t.Fatalf("decode %q: %v", res.body, err)
	}
	return value
}

func credentials(user, pass string) map[string]string {
	return map[string]string{"username": user, "password": pass}
}

func authSession(t *testing.T, res response, user string, secure bool) session {
	t.Helper()
	body := decode[authBody](t, check(t, res, 200))
	if body.User.ID <= 0 || body.User.Username != user || body.CSRF == "" {
		t.Fatalf("invalid auth response: %+v", body)
	}
	s := session{CSRF: body.CSRF}
	for _, cookie := range res.cookies {
		if !cookie.HttpOnly || cookie.Secure != secure || cookie.SameSite != http.SameSiteLaxMode || cookie.Value == "" {
			t.Errorf("incorrect cookie attributes for %s", cookie.Name)
		}
		switch cookie.Name {
		case "wearledger_access":
			if cookie.Path != "/" || cookie.MaxAge != 30*60 {
				t.Error("incorrect access cookie path or lifetime")
			}
			s.Access = cookie
		case "wearledger_refresh":
			if cookie.Path != "/api/auth" || cookie.MaxAge != 30*24*3600 {
				t.Error("incorrect refresh cookie path or lifetime")
			}
			s.Refresh = cookie
		}
	}
	if s.Access == nil || s.Refresh == nil {
		t.Fatal("missing auth cookies")
	}
	return s
}

func login(t *testing.T, f *fixture) session {
	t.Helper()
	return authSession(t, send(t, f, session{}, "POST", "/api/auth/login", credentials(username, password), nil), username, false)
}

func TestHealthAndSPA(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	health := check(t, send(t, f, session{}, "GET", "/api/health", nil, nil), 200)
	if got := decode[map[string]string](t, health)["status"]; got != "ok" {
		t.Fatal("unexpected health status", got)
	}
	for _, fragment := range []string{"script-src 'self'", "img-src 'self' data: blob:", "frame-ancestors 'none'"} {
		if !strings.Contains(health.header.Get("Content-Security-Policy"), fragment) {
			t.Errorf("missing CSP directive %q", fragment)
		}
	}
	if health.header.Get("X-Content-Type-Options") != "nosniff" || health.header.Get("X-Frame-Options") != "DENY" ||
		health.header.Get("Referrer-Policy") != "no-referrer" {
		t.Error("missing hardening headers")
	}
	for _, path := range []string{"/", "/wardrobe", "/settings", "/wardrobe/details"} {
		if got := check(t, send(t, f, session{}, "GET", path, nil, nil), 200); string(got.body) != "<html>SPA</html>" {
			t.Errorf("SPA fallback at %s = %s", path, got.body)
		}
	}
	if got := check(t, send(t, f, session{}, "GET", "/app.js", nil, nil), 200); !bytes.Contains(got.body, []byte("asset")) {
		t.Error("JavaScript asset was not served")
	}
	check(t, send(t, f, session{}, "GET", "/assets/missing.js", nil, nil), 404)
	check(t, send(t, f, session{}, "GET", "/api/missing", nil, nil), 404)
	check(t, send(t, f, session{}, "POST", "/api/health", nil, nil), 405)
	if err := os.Remove(f.cfg.UploadsDir); err != nil {
		t.Fatal(err)
	}
	check(t, send(t, f, session{}, "GET", "/api/health", nil, nil), 503)
}

func TestAuthCSRFRefreshLogoutAndCredentialChange(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	check(t, send(t, f, session{}, "GET", "/api/auth/me", nil, nil), 401)
	for _, origin := range []string{"", "null", "https://unrelated.test", f.URL + "/login"} {
		check(t, send(t, f, session{}, "POST", "/api/auth/login", credentials(username, password),
			map[string]string{"Origin": origin, "X-Forwarded-Host": "unrelated.test", "X-Forwarded-Proto": "https"}), 403)
	}
	first := authSession(t, send(t, f, session{}, "POST", "/api/auth/login", credentials(username, password),
		map[string]string{"Origin": "", "Referer": f.URL + "/login"}), username, false)
	me := decode[authBody](t, check(t, send(t, f, first, "GET", "/api/auth/me", nil, nil), 200))
	if me.CSRF != first.CSRF || me.User.Username != username {
		t.Fatal("me did not return the active identity and CSRF token")
	}
	prefs := database.Preferences{DefaultView: "table", CurrencySymbol: "€", IdleWarnDays: 30}
	check(t, send(t, f, session{Access: first.Access}, "PUT", "/api/preferences", prefs, nil), 403)
	check(t, send(t, f, first, "PUT", "/api/preferences", prefs, map[string]string{"X-CSRF-Token": "invalid"}), 403)
	check(t, send(t, f, first, "PUT", "/api/preferences", prefs, nil), 200)
	check(t, send(t, f, first, "POST", "/api/auth/refresh", nil, map[string]string{"Origin": "http://other.test"}), 403)

	rotated := authSession(t, send(t, f, session{Refresh: first.Refresh}, "POST", "/api/auth/refresh", nil, nil), username, false)
	if rotated.Refresh.Value == first.Refresh.Value || rotated.CSRF != first.CSRF {
		t.Fatal("refresh did not rotate or unexpectedly changed CSRF")
	}
	check(t, send(t, f, session{Refresh: first.Refresh}, "POST", "/api/auth/refresh", nil, nil), 401)
	check(t, send(t, f, session{Refresh: rotated.Refresh}, "POST", "/api/auth/logout", nil, nil), 403)
	check(t, send(t, f, rotated, "POST", "/api/auth/logout", nil, map[string]string{"Origin": "http://other.test"}), 403)
	cleared := check(t, send(t, f, session{Refresh: rotated.Refresh, CSRF: rotated.CSRF}, "POST", "/api/auth/logout", nil, nil), 204)
	if len(cleared.cookies) != 2 || cleared.cookies[0].MaxAge >= 0 || cleared.cookies[1].MaxAge >= 0 {
		t.Fatal("logout did not expire both cookies")
	}
	check(t, send(t, f, rotated, "GET", "/api/auth/me", nil, nil), 401)
	check(t, send(t, f, rotated, "POST", "/api/auth/refresh", nil, nil), 401)

	old := login(t, f)
	if err := f.store.SyncAdmin(context.Background(), username, password, secret, time.Now().Unix()); err != nil {
		t.Fatal(err)
	}
	check(t, send(t, f, old, "GET", "/api/auth/me", nil, nil), 200)
	if err := f.store.SyncAdmin(context.Background(), "new-admin", "replacement!password", secret, time.Now().Unix()); err != nil {
		t.Fatal(err)
	}
	check(t, send(t, f, old, "GET", "/api/auth/me", nil, nil), 401)
	check(t, send(t, f, old, "POST", "/api/auth/refresh", nil, nil), 401)
	check(t, send(t, f, session{}, "POST", "/api/auth/login", credentials(username, password), nil), 401)
	updated := authSession(t, send(t, f, session{}, "POST", "/api/auth/login", credentials("new-admin", "replacement!password"), nil), "new-admin", false)
	if updated.CSRF == old.CSRF {
		t.Fatal("credential change left the old CSRF token valid")
	}
	check(t, send(t, f, updated, "PUT", "/api/preferences", prefs, map[string]string{"X-CSRF-Token": old.CSRF}), 403)

	if err := f.store.SyncAdmin(context.Background(), "new-admin", "replacement!password", "rotated-test-only-signing-key", time.Now().Unix()); err != nil {
		t.Fatal(err)
	}
	check(t, send(t, f, updated, "GET", "/api/auth/me", nil, nil), 401)
	check(t, send(t, f, updated, "POST", "/api/auth/refresh", nil, nil), 401)
}

func TestRateLimitAndSecureCookieThroughTrustedProxy(t *testing.T) {
	t.Parallel()
	f := setup(t, true)
	headers := map[string]string{
		"Origin": "https://ledger.test", "X-Forwarded-Proto": "https",
		"X-Forwarded-Host": "ledger.test", "X-Forwarded-For": "198.51.100.3",
	}
	for i := 0; i < 5; i++ {
		// An injected left-hand address cannot evade the closest untrusted address.
		headers["X-Forwarded-For"] = fmt.Sprintf("192.0.2.%d, 198.51.100.3", i+1)
		check(t, send(t, f, session{}, "POST", "/api/auth/login", credentials("unknown", password), headers), 401)
	}
	blocked := check(t, send(t, f, session{}, "POST", "/api/auth/login", credentials(username, password), headers), 429)
	if blocked.header.Get("Retry-After") != "300" {
		t.Fatal("missing login retry interval")
	}
	headers["X-Forwarded-For"] = "198.51.100.4"
	authSession(t, send(t, f, session{}, "POST", "/api/auth/login", credentials(username, password), headers), username, true)
}

func categories(t *testing.T, f *fixture, auth session) []database.Category {
	t.Helper()
	return decode[[]database.Category](t, check(t, send(t, f, auth, "GET", "/api/categories", nil, nil), 200))
}

func garmentInput(id int64, name string) database.GarmentInput {
	return database.GarmentInput{GarmentFields: database.GarmentFields{
		Name: name, CategoryID: id, Seasons: []string{"autumn", "winter"}, PurchaseDate: "2024-01-01",
		PurchasePrice: 250, Status: "active", Brand: "Wear Lab", Color: "蓝", StorageLocation: "上层", Notes: "羊毛混纺",
	}}
}

func createGarment(t *testing.T, f *fixture, auth session, input database.GarmentInput) service.Garment {
	t.Helper()
	return decode[service.Garment](t, check(t, send(t, f, auth, "POST", "/api/garments", input, nil), 201))
}

func garmentPath(id int64) string {
	return fmt.Sprintf("/api/garments/%d", id)
}

func TestCategorySeedAndCRUD(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	auth := login(t, f)
	items := categories(t, f, auth)
	want := strings.Fields("卫衣 秋衣/保暖内衣 冲锋衣 羽绒服 T恤 衬衫 针织衫/毛衣 夹克/风衣 大衣 牛仔裤 休闲裤/运动裤 连衣裙/半身裙 运动装 鞋履 包袋/配饰")
	if len(items) != len(want) {
		t.Fatalf("categories = %d, want %d", len(items), len(want))
	}
	byName := make(map[string]database.Category)
	for _, item := range items {
		byName[item.Name] = item
		if !item.IsBuiltin || item.GroupName == "" || item.Count != 0 {
			t.Errorf("invalid seeded category: %+v", item)
		}
	}
	for _, name := range want {
		if _, ok := byName[name]; !ok {
			t.Errorf("missing built-in category %q", name)
		}
	}
	input := database.CategoryInput{Name: "围巾", GroupName: "配饰", Icon: "tag", SortOrder: 22}
	custom := decode[database.Category](t, check(t, send(t, f, auth, "POST", "/api/categories", input, nil), 201))
	if custom.IsBuiltin || custom.Name != input.Name || custom.SortOrder != 22 {
		t.Fatalf("invalid custom category: %+v", custom)
	}
	check(t, send(t, f, auth, "POST", "/api/categories", input, nil), 409)
	input.Name, input.SortOrder = "围巾/帽子", 1
	url := fmt.Sprintf("/api/categories/%d", custom.ID)
	g := createGarment(t, f, auth, garmentInput(custom.ID, "羊绒围巾"))
	edited := decode[database.Category](t, check(t, send(t, f, auth, "PUT", url, input, nil), 200))
	if edited.CategoryInput != input || edited.Count != 1 || edited.TotalPrice != 250 {
		t.Fatalf("edit or category totals failed: %+v", edited)
	}
	check(t, send(t, f, auth, "DELETE", url, nil, nil), 409)
	check(t, send(t, f, auth, "DELETE", garmentPath(g.ID), nil, nil), 204)
	check(t, send(t, f, auth, "DELETE", url, nil, nil), 204)
	check(t, send(t, f, auth, "DELETE", url, nil, nil), 404)
}

type garmentPage struct {
	Items    []service.Garment `json:"items"`
	Total    int               `json:"total"`
	Page     int               `json:"page"`
	PageSize int               `json:"page_size"`
}

func garments(t *testing.T, f *fixture, auth session, query string) garmentPage {
	t.Helper()
	return decode[garmentPage](t, check(t, send(t, f, auth, "GET", "/api/garments"+query, nil, nil), 200))
}

func TestGarmentCRUDFilteringBatchAndSale(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	auth := login(t, f)
	cats := categories(t, f, auth)
	input := garmentInput(cats[0].ID, "秋冬毛衣")
	count := 5
	input.WearCount = &count
	winter := createGarment(t, f, auth, input)
	if winter.Status != "active" || winter.CPW == nil || *winter.CPW != 50 || winter.NetCost != 250 {
		t.Fatalf("created garment: %+v", winter)
	}

	summerInput := garmentInput(cats[1].ID, "夏装")
	summerInput.Seasons = []string{"summer"}
	summerInput.Brand, summerInput.Notes = "Other", ""
	summerInput.PurchaseDate, summerInput.PurchasePrice = "2025-03-12", 100
	summer := createGarment(t, f, auth, summerInput)
	if summer.CPW != nil {
		t.Fatal("unworn garment had CPW")
	}
	query := "?q=wear+lab&season=spring&season=winter&category_id=" + strconv.FormatInt(cats[0].ID, 10) + "&status=active"
	if page := garments(t, f, auth, query); page.Total != 1 || len(page.Items) != 1 || page.Items[0].ID != winter.ID {
		t.Fatalf("combined filters: %+v", page)
	}
	if page := garments(t, f, auth, "?q=%E4%B8%8A%E5%B1%82&season=summer"); page.Total != 1 || page.Items[0].ID != summer.ID {
		t.Fatalf("location search: %+v", page)
	}
	if page := garments(t, f, auth, "?q=%25"); page.Total != 0 {
		t.Fatalf("search treated an encoded percent sign as a wildcard: %+v", page)
	}
	if page := garments(t, f, auth, "?sort=price_desc&page=2&page_size=1"); page.Total != 2 ||
		page.Page != 2 || page.PageSize != 1 || len(page.Items) != 1 || page.Items[0].ID != summer.ID {
		t.Fatalf("pagination: %+v", page)
	}
	for _, sort := range []string{"purchase_date_asc", "price_desc", "wear_desc", "cpw_asc"} {
		if page := garments(t, f, auth, "?sort="+sort); len(page.Items) != 2 || page.Items[0].ID != winter.ID {
			t.Fatalf("sort %s: %+v", sort, page)
		}
	}
	for _, sort := range []string{"purchase_date_desc", "price_asc", "updated_desc"} {
		if page := garments(t, f, auth, "?sort="+sort); len(page.Items) != 2 || page.Items[0].ID != summer.ID {
			t.Fatalf("sort %s: %+v", sort, page)
		}
	}
	for _, query := range []string{"?sort=invalid", "?status=invalid", "?season=invalid", "?page=0", "?category_id=no"} {
		check(t, send(t, f, auth, "GET", "/api/garments"+query, nil, nil), 400)
	}
	bad := input
	bad.Seasons = nil
	check(t, send(t, f, auth, "POST", "/api/garments", bad, nil), 400)
	bad.Seasons = []string{"monsoon"}
	check(t, send(t, f, auth, "POST", "/api/garments", bad, nil), 400)
	bad = input
	bad.CategoryID = 9999
	check(t, send(t, f, auth, "POST", "/api/garments", bad, nil), 400)

	idPath := garmentPath(winter.ID)
	soldPrice, soldDate := 150.0, "2024-01-11"
	input.Name, input.Status, input.SoldPrice, input.SoldDate = "已售毛衣", "sold", &soldPrice, &soldDate
	input.WearCount = nil
	sold := decode[service.Garment](t, check(t, send(t, f, auth, "PUT", idPath, input, nil), 200))
	if sold.Name != input.Name || sold.WearCount != 5 || sold.NetCost != 100 || sold.CPW == nil ||
		*sold.CPW != 20 || sold.HoldingDays != 10 || sold.DailyCost != 10 {
		t.Fatalf("sale metrics or edit failed: %+v", sold)
	}

	batch := database.BatchStatus{IDs: []int64{winter.ID, 9999}, Status: "stored"}
	check(t, send(t, f, auth, "PATCH", "/api/garments/batch-status", batch, nil), 404)
	if page := garments(t, f, auth, "?status=sold"); page.Total != 1 || page.Items[0].ID != winter.ID {
		t.Fatal("batch with missing garment partially applied")
	}
	batch.IDs = []int64{winter.ID, summer.ID, winter.ID}
	batch.ExpectedSales = []database.BatchSaleSnapshot{}
	conflict := check(t, send(t, f, auth, "PATCH", "/api/garments/batch-status", batch, nil), 409)
	if string(conflict.body) != "{\"error\":\"所选衣物的售出信息已变化，请刷新后重新确认\"}\n" {
		t.Fatalf("unexpected batch conflict response: %s", conflict.body)
	}
	if page := garments(t, f, auth, "?status=stored"); page.Total != 0 {
		t.Fatal("an unconfirmed sale partially applied the batch")
	}
	stalePrice := soldPrice - 1
	batch.ExpectedSales = []database.BatchSaleSnapshot{{ID: winter.ID, SoldDate: &soldDate, SoldPrice: &stalePrice}}
	check(t, send(t, f, auth, "PATCH", "/api/garments/batch-status", batch, nil), 409)
	batch.IDs = []int64{winter.ID, 9999}
	missing := check(t, send(t, f, auth, "PATCH", "/api/garments/batch-status", batch, nil), 404)
	if string(missing.body) != "{\"error\":\"记录不存在\"}\n" {
		t.Fatalf("unexpected batch not found response: %s", missing.body)
	}
	batch.IDs = []int64{winter.ID, summer.ID, winter.ID}
	batch.ExpectedSales[0].SoldPrice = &soldPrice
	result := decode[map[string]int](t, check(t, send(t, f, auth, "PATCH", "/api/garments/batch-status", batch, nil), 200))
	if result["updated"] != 2 {
		t.Fatal("did not update two distinct garments")
	}
	if page := garments(t, f, auth, "?status=stored"); page.Total != 2 {
		t.Fatal("batch changes not discoverable")
	}
	stored := decode[service.Garment](t, check(t, send(t, f, auth, "GET", idPath, nil, nil), 200))
	if stored.SoldDate != nil || stored.SoldPrice != nil || stored.NetCost != 250 {
		t.Fatalf("previous sale remained on stored garment: %+v", stored)
	}
	batch.IDs, batch.Status = []int64{winter.ID}, "sold"
	batch.ExpectedSales = nil
	before := time.Now().In(f.loc).Format(database.DateLayout)
	check(t, send(t, f, auth, "PATCH", "/api/garments/batch-status", batch, nil), 200)
	after := time.Now().In(f.loc).Format(database.DateLayout)
	sold = decode[service.Garment](t, check(t, send(t, f, auth, "GET", idPath, nil, nil), 200))
	if sold.SoldDate == nil || (*sold.SoldDate != before && *sold.SoldDate != after) {
		t.Fatalf("batch sale date did not default to today: %v", sold.SoldDate)
	}
	batch.ExpectedSales = []database.BatchSaleSnapshot{{ID: winter.ID, SoldDate: sold.SoldDate, SoldPrice: &stalePrice}}
	check(t, send(t, f, auth, "PATCH", "/api/garments/batch-status", batch, nil), 409)
	batch.ExpectedSales[0].SoldPrice = nil
	check(t, send(t, f, auth, "PATCH", "/api/garments/batch-status", batch, nil), 200)
	if updated := decode[service.Garment](t, check(t, send(t, f, auth, "GET", idPath, nil, nil), 200)); updated.Version != sold.Version+1 {
		t.Fatalf("sold-to-sold batch version = %d, want %d", updated.Version, sold.Version+1)
	}
	batch.Status = "active"
	batch.ExpectedSales = []database.BatchSaleSnapshot{{ID: winter.ID, SoldDate: sold.SoldDate}}
	result = decode[map[string]int](t, check(t, send(t, f, auth, "PATCH", "/api/garments/batch-status", batch, nil), 200))
	if result["updated"] != 1 {
		t.Fatal("matching null sale price did not confirm the status change")
	}
	check(t, send(t, f, auth, "DELETE", idPath, nil, nil), 204)
	check(t, send(t, f, auth, "GET", idPath, nil, nil), 404)
}

func TestGarmentVersionsAndWearCountInvariant(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	auth := login(t, f)
	input := garmentInput(categories(t, f, auth)[0].ID, "版本测试")
	original := createGarment(t, f, auth, input)
	if original.Version != 1 {
		t.Fatalf("initial version = %d, want 1", original.Version)
	}
	path := garmentPath(original.ID)
	input.Version = &original.Version
	input.Name = "先保存"
	current := decode[service.Garment](t, check(t, send(t, f, auth, "PUT", path, input, nil), 200))
	if current.Version != original.Version+1 {
		t.Fatalf("edited version = %d, want %d", current.Version, original.Version+1)
	}
	input.Name = "过期修改"
	rejected := check(t, send(t, f, auth, "PUT", path, input, nil), 409)
	if string(rejected.body) != "{\"error\":\"衣物资料已被其他页面修改，请刷新后重试\"}\n" {
		t.Fatalf("unexpected edit conflict: %s", rejected.body)
	}
	type wearResult struct {
		service.Garment
		Log database.WearLog `json:"wear_log"`
	}
	worn := decode[wearResult](t, check(t, send(t, f, auth, "POST", path+"/wear", nil, nil), 201))
	if worn.Version != current.Version+1 || worn.Name != current.Name {
		t.Fatalf("check-in version or name incorrect: %+v", worn.Garment)
	}
	zero := 0
	input.Version, input.WearCount = &worn.Version, &zero
	rejected = check(t, send(t, f, auth, "PUT", path, input, nil), 400)
	if string(rejected.body) != "{\"error\":\"穿着次数不能少于已记录的打卡次数\"}\n" {
		t.Fatalf("unexpected wear count error: %s", rejected.body)
	}
	undo := decode[service.Garment](t, check(t, send(t, f, auth, "DELETE", fmt.Sprintf("%s/wear/%d", path, worn.Log.ID), nil, nil), 200))
	if undo.Version != worn.Version+1 || undo.WearCount != 0 || undo.Name != current.Name {
		t.Fatalf("undo version or garment state incorrect: %+v", undo)
	}
	input.Version = &undo.Version
	input.CategoryID = 9999
	check(t, send(t, f, auth, "PUT", path, input, nil), 400)
}

func TestInputRejectsInvalidCharactersAndBounds(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	auth := login(t, f)
	input := garmentInput(categories(t, f, auth)[0].ID, "输入测试")
	original := createGarment(t, f, auth, input)
	path := garmentPath(original.ID)
	input.Notes = "before\x00after"
	for _, tc := range []struct {
		name, method, path string
		body               any
	}{
		{"garment field", "PUT", path, input},
		{"category field", "POST", "/api/categories", map[string]string{"name": "name\x00"}},
		{"valid UTF-8 before raw NUL", "POST", "/api/categories", rawJSON("{\"name\":\"衣\x00物\"}")},
		{"raw invalid UTF-8", "POST", "/api/categories", rawJSON("{\"name\":\"bad\xff\"}")},
		{"unpaired UTF-16 escape", "POST", "/api/categories", rawJSON(`{"name":"\ud800"}`)},
		{"wear note", "POST", path + "/wear", map[string]string{"note": "note\x00"}},
		{"login password", "POST", "/api/auth/login", credentials(username, "pass\x00")},
		{"preference symbol", "PUT", "/api/preferences", database.Preferences{DefaultView: "table", CurrencySymbol: "\x00", IdleWarnDays: 90}},
		{"batch sale snapshot", "PATCH", "/api/garments/batch-status", rawJSON(`{"expected_sales":[{"sold_date":"\u0000"}]}`)},
		{"search NUL", "GET", "/api/garments?q=%00", nil},
		{"search invalid UTF-8", "GET", "/api/garments?q=%ff", nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			res := check(t, send(t, f, auth, tc.method, tc.path, tc.body, nil), 400)
			if string(res.body) != "{\"error\":\"输入包含无效字符\"}\n" {
				t.Fatalf("unexpected error: %s", res.body)
			}
		})
	}
	res := check(t, send(t, f, auth, "POST", "/api/categories", rawJSON(`{"name":"literal \\u0000 \ud83d\udc55 �"}`), nil), 201)
	if category := decode[database.Category](t, res); category.Name != "literal \\u0000 👕 �" {
		t.Fatalf("valid Unicode or literal escape changed: %q", category.Name)
	}

	input.Notes = ""
	input.PurchasePrice = 1e9 + 1
	check(t, send(t, f, auth, "POST", "/api/garments", input, nil), 400)
	input.PurchasePrice = 1e9
	sale, count := 1e9+1, 1_000_001
	input.Status, input.SoldPrice = "sold", &sale
	check(t, send(t, f, auth, "POST", "/api/garments", input, nil), 400)
	sale = 1e9
	input.WearCount = &count
	check(t, send(t, f, auth, "POST", "/api/garments", input, nil), 400)
	count = 1_000_000
	atLimit := createGarment(t, f, auth, input)
	if atLimit.WearCount != count || atLimit.PurchasePrice != 1e9 || atLimit.SoldPrice == nil || *atLimit.SoldPrice != 1e9 {
		t.Fatalf("inclusive garment limits rejected: %+v", atLimit)
	}
	check(t, send(t, f, auth, "POST", garmentPath(atLimit.ID)+"/wear", nil, nil), 400)
	prefs := database.Preferences{DefaultView: "table", CurrencySymbol: "¥", IdleWarnDays: 36501}
	check(t, send(t, f, auth, "PUT", "/api/preferences", prefs, nil), 400)
	prefs.IdleWarnDays--
	check(t, send(t, f, auth, "PUT", "/api/preferences", prefs, nil), 200)
	check(t, send(t, f, auth, "GET", "/api/garments?page_size=201", nil, nil), 400)
	if page := garments(t, f, auth, "?page_size=200"); page.PageSize != 200 {
		t.Fatalf("expected page size 200, got %d", page.PageSize)
	}
	if page := garments(t, f, auth, "?page_size=0"); page.PageSize != 0 || len(page.Items) != page.Total {
		t.Fatalf("zero page size did not return all garments: %+v", page)
	}
}

func TestWearAddListUndoAndCascade(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	auth := login(t, f)
	input := garmentInput(categories(t, f, auth)[0].ID, "打卡毛衣")
	initial := 7
	input.WearCount = &initial
	g := createGarment(t, f, auth, input)
	url := garmentPath(g.ID) + "/wear"
	type wearResult struct {
		service.Garment
		Log database.WearLog `json:"wear_log"`
	}
	before := time.Now().In(f.loc).Format(database.DateLayout)
	first := decode[wearResult](t, check(t, send(t, f, auth, "POST", url, nil, nil), 201))
	after := time.Now().In(f.loc).Format(database.DateLayout)
	if first.WearCount != 8 || first.Log.ID <= 0 || first.LastWornAt == nil || *first.LastWornAt != first.Log.WornDate ||
		(first.Log.WornDate != before && first.Log.WornDate != after) {
		t.Fatalf("default wear record: %+v", first)
	}
	second := decode[wearResult](t, check(t, send(t, f, auth, "POST", url, map[string]string{
		"worn_date": "2024-12-01", "note": "通勤",
	}, nil), 201))
	if second.WearCount != 9 || second.LastWornAt == nil || *second.LastWornAt != first.Log.WornDate || second.Log.Note != "通勤" {
		t.Fatalf("backdated wear record: %+v", second)
	}
	check(t, send(t, f, auth, "POST", url, map[string]string{"worn_date": "2025-02-29"}, nil), 400)
	logs := decode[[]database.WearLog](t, check(t, send(t, f, auth, "GET", url, nil, nil), 200))
	if len(logs) != 2 || logs[0].ID != first.Log.ID || logs[1].ID != second.Log.ID {
		t.Fatalf("unexpected log ordering: %+v", logs)
	}
	detail := decode[struct {
		WearLogs []database.WearLog `json:"wear_logs"`
	}](t, check(t, send(t, f, auth, "GET", garmentPath(g.ID), nil, nil), 200))
	if len(detail.WearLogs) != 2 {
		t.Fatal("garment detail did not include wear logs")
	}
	undo := fmt.Sprintf("%s/%d", url, first.Log.ID)
	g = decode[service.Garment](t, check(t, send(t, f, auth, "DELETE", undo, nil, nil), 200))
	if g.WearCount != 8 || g.LastWornAt == nil || *g.LastWornAt != "2024-12-01" {
		t.Fatalf("undo did not restore the next latest date: %+v", g)
	}
	check(t, send(t, f, auth, "DELETE", undo, nil, nil), 404)
	undo = fmt.Sprintf("%s/%d", url, second.Log.ID)
	g = decode[service.Garment](t, check(t, send(t, f, auth, "DELETE", undo, nil, nil), 200))
	if g.WearCount != initial || g.LastWornAt != nil {
		t.Fatalf("undo removed manually added wears: %+v", g)
	}
	check(t, send(t, f, auth, "POST", url, nil, nil), 201)
	check(t, send(t, f, auth, "DELETE", garmentPath(g.ID), nil, nil), 204)
	check(t, send(t, f, auth, "GET", url, nil, nil), 404)
	export := decode[struct {
		WearLogs []database.WearLog `json:"wear_logs"`
	}](t, check(t, send(t, f, auth, "GET", "/api/export/json", nil, nil), 200))
	if len(export.WearLogs) != 0 {
		t.Fatal("garment deletion left wear logs")
	}
}

type multipartImage struct {
	body        []byte
	contentType string
}

func upload(t *testing.T, field, filename string, data []byte) multipartImage {
	t.Helper()
	var buffer bytes.Buffer
	writer := multipart.NewWriter(&buffer)
	part, err := writer.CreateFormFile(field, filename)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(data); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return multipartImage{buffer.Bytes(), writer.FormDataContentType()}
}

func TestImageValidationAuthorizationAndCleanup(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	auth := login(t, f)
	g := createGarment(t, f, auth, garmentInput(categories(t, f, auth)[0].ID, "图片毛衣"))
	url := garmentPath(g.ID) + "/image"
	var pngData bytes.Buffer
	if err := png.Encode(&pngData, image.NewRGBA(image.Rect(0, 0, 800, 400))); err != nil {
		t.Fatal(err)
	}
	file := upload(t, "file", "misleading-filename.svg", pngData.Bytes())
	check(t, send(t, f, auth, "POST", url, upload(t, "wrong", "image.png", pngData.Bytes()), nil), 400)
	check(t, send(t, f, auth, "POST", url, upload(t, "file", "vector.png", []byte("<svg xmlns='http://www.w3.org/2000/svg'/>")), nil), 400)
	check(t, send(t, f, auth, "POST", url, upload(t, "file", "large.png", make([]byte, media.MaxBytes+1)), nil), 413)
	check(t, send(t, f, auth, "POST", url, upload(t, "file", "large.png", make([]byte, media.MaxBytes+128<<10)), nil), 413)
	check(t, send(t, f, auth, "POST", garmentPath(9999)+"/image", file, nil), 404)
	if files, err := os.ReadDir(f.cfg.UploadsDir); err != nil || len(files) != 0 {
		t.Fatalf("failed uploads left files: %d, %v", len(files), err)
	}
	first := decode[service.Garment](t, check(t, send(t, f, auth, "POST", url, file, nil), 200))
	if !strings.HasSuffix(first.ImagePath, ".png") || first.ImageURL != "/api/uploads/"+first.ImagePath ||
		!strings.HasSuffix(first.ThumbPath, "_thumb.jpg") || first.ThumbURL != "/api/uploads/"+first.ThumbPath ||
		first.Version != g.Version+1 {
		t.Fatalf("invalid image paths or version: %+v", first)
	}
	check(t, send(t, f, session{}, "GET", first.ImageURL, nil, nil), 401)
	served := check(t, send(t, f, auth, "GET", first.ImageURL, nil, nil), 200)
	if !bytes.Equal(served.body, pngData.Bytes()) || served.header.Get("Content-Type") != "image/png" ||
		served.header.Get("X-Content-Type-Options") != "nosniff" || served.header.Get("Content-Security-Policy") != "default-src 'none'" {
		t.Fatal("original image or headers were incorrect")
	}
	thumb := check(t, send(t, f, auth, "HEAD", first.ThumbURL, nil, nil), 200)
	if thumb.header.Get("Content-Type") != "image/jpeg" || len(thumb.body) != 0 {
		t.Fatal("incorrect thumbnail HEAD response")
	}
	check(t, send(t, f, auth, "GET", first.ImageURL, nil, map[string]string{"Range": "bytes=99999999-"}), 416)
	check(t, send(t, f, auth, "GET", "/api/uploads/%2e%2e%2fapp.js", nil, nil), 404)

	second := decode[service.Garment](t, check(t, send(t, f, auth, "POST", url, file, nil), 200))
	if second.ImagePath == first.ImagePath {
		t.Fatal("replacement reused the original filename")
	}
	for _, path := range []string{first.ImageURL, first.ThumbURL} {
		check(t, send(t, f, auth, "GET", path, nil, nil), 404)
	}
	deleted := decode[service.Garment](t, check(t, send(t, f, auth, "DELETE", url, nil, nil), 200))
	if deleted.ImagePath != "" || deleted.ThumbPath != "" || deleted.ImageURL != "" || deleted.ThumbURL != "" ||
		deleted.Version != second.Version+1 {
		t.Fatalf("invalid image state after removal: %+v", deleted)
	}
	for _, path := range []string{second.ImageURL, second.ThumbURL} {
		check(t, send(t, f, auth, "GET", path, nil, nil), 404)
	}
	third := decode[service.Garment](t, check(t, send(t, f, auth, "POST", url, file, nil), 200))
	check(t, send(t, f, auth, "DELETE", garmentPath(g.ID), nil, nil), 204)
	for _, path := range []string{third.ImageURL, third.ThumbURL} {
		check(t, send(t, f, auth, "GET", path, nil, nil), 404)
	}
	if files, err := os.ReadDir(f.cfg.UploadsDir); err != nil || len(files) != 0 {
		t.Fatalf("image cleanup left files: %d, %v", len(files), err)
	}
}

func TestUploadSlotsAcquiredBeforeMultipartParsing(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	auth := login(t, f)
	g := createGarment(t, f, auth, garmentInput(categories(t, f, auth)[0].ID, "上传测试"))
	path := garmentPath(g.ID) + "/image"
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	for range 2 {
		body, writer := io.Pipe()
		defer writer.Close()
		reading := make(chan struct{})
		trace := &httptrace.ClientTrace{Got100Continue: func() { close(reading) }}
		req, err := http.NewRequestWithContext(httptrace.WithClientTrace(ctx, trace), "POST", f.URL+path, body)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Expect", "100-continue")
		req.Header.Set("Content-Type", "multipart/form-data; boundary=test")
		req.Header.Set("X-CSRF-Token", auth.CSRF)
		req.AddCookie(auth.Access)
		finished := make(chan error, 1)
		go func() {
			res, err := f.Client().Do(req)
			if err == nil {
				res.Body.Close()
			}
			finished <- err
		}()
		select {
		case <-reading:
			// The handler has attempted to read the body, which remains blocked.
		case err := <-finished:
			t.Fatalf("upload completed before the handler started reading: %v", err)
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		}
	}
	res := check(t, send(t, f, auth, "POST", path, rawJSON("invalid multipart"), nil), 503)
	if res.header.Get("Retry-After") != "1" {
		t.Fatalf("unexpected upload retry header: %q", res.header.Get("Retry-After"))
	}
}

func TestServerTodayInAuthAndPreferences(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	checkToday := func(today, before string) {
		t.Helper()
		after := time.Now().In(f.loc).Format(database.DateLayout)
		if today != before && today != after {
			t.Fatalf("today = %q, want %s or %s in %s", today, before, after, f.loc)
		}
	}
	before := time.Now().In(f.loc).Format(database.DateLayout)
	res := check(t, send(t, f, session{}, "POST", "/api/auth/login", credentials(username, password), nil), 200)
	checkToday(decode[authBody](t, res).Today, before)
	auth := authSession(t, res, username, false)
	for _, route := range []struct{ method, path string }{
		{"GET", "/api/auth/me"}, {"POST", "/api/auth/refresh"},
	} {
		before := time.Now().In(f.loc).Format(database.DateLayout)
		res := check(t, send(t, f, auth, route.method, route.path, nil, nil), 200)
		checkToday(decode[authBody](t, res).Today, before)
		if route.method == "POST" {
			auth = authSession(t, res, username, false)
		}
	}

	prefs := database.Preferences{DefaultView: "table", CurrencySymbol: "¥", IdleWarnDays: 45}
	for _, method := range []string{"GET", "PUT"} {
		var body any
		if method == "PUT" {
			body = prefs
		}
		before := time.Now().In(f.loc).Format(database.DateLayout)
		res := check(t, send(t, f, auth, method, "/api/preferences", body, nil), 200)
		got := decode[struct {
			database.Preferences
			Today    string `json:"today"`
			TimeZone string `json:"time_zone"`
		}](t, res)
		checkToday(got.Today, before)
		if got.TimeZone != f.loc.String() || method == "PUT" &&
			(got.DefaultView != prefs.DefaultView || got.CurrencySymbol != prefs.CurrencySymbol || got.IdleWarnDays != prefs.IdleWarnDays) {
			t.Fatalf("unexpected preferences: %+v", got)
		}
	}
}

func TestPreferencesOverviewAndExports(t *testing.T) {
	t.Parallel()
	f := setup(t, false)
	payload := session{}
	for _, path := range []string{"/api/preferences", "/api/garments", "/api/categories", "/api/stats/overview", "/api/export/csv", "/api/export/json"} {
		check(t, send(t, f, payload, "GET", path, nil, nil), 401)
	}
	auth := login(t, f)
	res := check(t, send(t, f, auth, "GET", "/api/preferences", nil, nil), 200)
	prefs := decode[database.Preferences](t, res)
	if prefs.DefaultView != "gallery" || prefs.CurrencySymbol != "¥" || prefs.IdleWarnDays != 90 {
		t.Fatalf("unexpected defaults: %+v", prefs)
	}
	prefs.DefaultView, prefs.CurrencySymbol, prefs.IdleWarnDays = "table", "元", 30
	check(t, send(t, f, auth, "PUT", "/api/preferences", prefs, nil), 200)
	invalid := prefs
	invalid.IdleWarnDays = 0
	check(t, send(t, f, auth, "PUT", "/api/preferences", invalid, nil), 400)

	res = check(t, send(t, f, auth, "GET", "/api/stats/overview", nil, nil), 200)
	empty := decode[service.Overview](t, res)
	if empty.Summary.TotalCount != 0 || empty.Summary.AverageCPW != nil ||
		len(empty.MonthlySpend) != 12 || len(empty.Seasons) != 4 || len(empty.Statuses) != 6 {
		t.Fatalf("invalid empty overview: %+v", empty.Summary)
	}

	cats := categories(t, f, auth)
	current := time.Now().In(f.loc)
	purchase := time.Date(current.Year(), current.Month(), 1, 12, 0, 0, 0, f.loc)
	prior := purchase.AddDate(-2, 0, 0)
	activeInput := garmentInput(cats[0].ID, "面料, 外套")
	wearCount := 2
	activeInput.PurchaseDate, activeInput.WearCount, activeInput.Notes = purchase.Format(database.DateLayout), &wearCount, "=1+1"
	active := createGarment(t, f, auth, activeInput)
	check(t, send(t, f, auth, "POST", garmentPath(active.ID)+"/wear", map[string]string{"note": "通勤"}, nil), 201)

	soldInput := garmentInput(cats[1].ID, "已出售")
	soldPrice, soldCount := 50.0, 5
	soldInput.Status, soldInput.SoldPrice, soldInput.WearCount = "sold", &soldPrice, &soldCount
	soldInput.PurchaseDate, soldInput.PurchasePrice, soldInput.Seasons = prior.Format(database.DateLayout), 100, []string{"summer"}
	sold := createGarment(t, f, auth, soldInput)
	storedInput := garmentInput(cats[1].ID, "闲置夹克")
	storedInput.Status, storedInput.PurchaseDate, storedInput.PurchasePrice = "stored", prior.Format(database.DateLayout), 50
	stored := createGarment(t, f, auth, storedInput)

	out := decode[service.Overview](t, check(t, send(t, f, auth, "GET", "/api/stats/overview", nil, nil), 200))
	if out.Summary.TotalCount != 3 || out.Summary.ActiveCount != 1 || out.Summary.TotalNetCost != 350 ||
		out.Summary.TotalPrice != 400 || out.Summary.TotalWearCount != 8 || out.Summary.AverageCPW == nil ||
		*out.Summary.AverageCPW != 43.75 {
		t.Fatalf("summary: %+v", out.Summary)
	}
	if len(out.Seasons) != 4 || out.Seasons[1].Count != 1 || out.Seasons[2].TotalPrice != 300 ||
		out.Seasons[3].Count != 2 || len(out.Statuses) != 6 || out.Statuses[1].Count != 1 || out.Statuses[3].TotalPrice != 100 {
		t.Fatalf("season or status breakdown: %+v %+v", out.Seasons, out.Statuses)
	}
	if out.Categories[1].CategoryID != cats[1].ID || out.Categories[1].Count != 2 || out.Categories[1].AveragePrice != 75 {
		t.Fatalf("category breakdown: %+v", out.Categories)
	}
	months := make(map[string]service.MonthlySpend)
	for _, month := range out.MonthlySpend {
		months[month.Month] = month
	}
	if len(months) != 12 || months[purchase.Format("2006-01")].TotalPrice != 250 || len(out.YearlySpend) != 2 ||
		out.YearlySpend[0].Year != prior.Year() || out.YearlySpend[0].TotalPrice != 150 ||
		out.YearlySpend[1].Year != purchase.Year() || out.YearlySpend[1].TotalPrice != 250 {
		t.Fatalf("spend: %+v %+v", out.MonthlySpend, out.YearlySpend)
	}
	if len(out.BestCPWGarments) != 2 || out.BestCPWGarments[0].ID != sold.ID || len(out.MostWornGarments) != 2 ||
		out.MostWornGarments[0].ID != sold.ID || len(out.IdleAlerts) != 1 || out.IdleAlerts[0].ID != stored.ID {
		t.Fatalf("rankings or idle alerts: %+v", out.IdleAlerts)
	}

	res = check(t, send(t, f, auth, "GET", "/api/export/csv", nil, nil), 200)
	if !bytes.HasPrefix(res.body, []byte{0xef, 0xbb, 0xbf}) ||
		res.header.Get("Content-Disposition") != `attachment; filename="wearledger.csv"` ||
		res.header.Get("Content-Type") != "text/csv; charset=utf-8" {
		t.Fatal("CSV missing BOM or export headers")
	}
	rows, err := csv.NewReader(bytes.NewReader(res.body[3:])).ReadAll()
	if err != nil || len(rows) != 4 {
		t.Fatalf("CSV rows=%d, err=%v", len(rows), err)
	}
	activeRow := make(map[string]string)
	for i, key := range rows[0] {
		activeRow[key] = rows[1][i]
	}
	if activeRow["name"] != activeInput.Name || activeRow["id"] != strconv.FormatInt(active.ID, 10) ||
		activeRow["wear_count"] != "3" || activeRow["notes"] != "'=1+1" {
		t.Fatalf("CSV values: %+v", activeRow)
	}
	res = check(t, send(t, f, auth, "GET", "/api/export/json", nil, nil), 200)
	jsonData := decode[struct {
		Categories  []database.Category  `json:"categories"`
		Garments    []database.Garment   `json:"garments"`
		WearLogs    []database.WearLog   `json:"wear_logs"`
		Preferences database.Preferences `json:"preferences"`
	}](t, res)
	if res.header.Get("Content-Disposition") != `attachment; filename="wearledger.json"` ||
		len(jsonData.Categories) != 15 || len(jsonData.Garments) != 3 || jsonData.Garments[0].Notes != "=1+1" ||
		len(jsonData.WearLogs) != 1 || jsonData.WearLogs[0].Note != "通勤" ||
		jsonData.Preferences.DefaultView != "table" || jsonData.Preferences.IdleWarnDays != 30 ||
		bytes.Contains(res.body, []byte("password_hash")) || bytes.Contains(res.body, []byte("refresh_tokens")) {
		t.Fatal("JSON export contents were incorrect")
	}
}
