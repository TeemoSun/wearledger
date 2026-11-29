package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
)

const testDatabaseURL = "postgres://test-admin@localhost:5432/wearledger_test?sslmode=disable"

func validEnv(t *testing.T) {
	t.Helper()
	for _, name := range []string{"PORT", "DATA_DIR", "UPLOADS_DIR", "STATIC_DIR", "TZ", "TRUST_PROXY", "TRUSTED_PROXIES", "COOKIE_SECURE",
		"PGHOST", "PGPORT", "PGUSER", "PGPASSWORD", "PGDATABASE", "PGSSLMODE"} {
		t.Setenv(name, "")
	}
	t.Setenv("AUTH_USERNAME", "test-admin")
	t.Setenv("AUTH_PASSWORD", "test-only!pass")
	t.Setenv("JWT_SECRET", "test-only-signing-key")
	t.Setenv("DATABASE_URL", testDatabaseURL)
}

func TestDefaultsAndOverrides(t *testing.T) {
	validEnv(t)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != "8080" || cfg.TZ != "Asia/Shanghai" || cfg.TrustProxy || cfg.CookieSecure != "false" || len(cfg.TrustedProxies) != 5 {
		t.Fatalf("wrong defaults: port=%s zone=%s proxy=%t secure=%s", cfg.Port, cfg.TZ, cfg.TrustProxy, cfg.CookieSecure)
	}
	dir := t.TempDir()
	t.Setenv("DATA_DIR", dir)
	cfg, err = Load()
	if err != nil || cfg.DatabaseURL != testDatabaseURL || cfg.UploadsDir != filepath.Join(dir, "uploads") {
		t.Fatalf("database URL or uploads default was not loaded: %v", err)
	}

	overrideURL := "postgresql://test-admin@db.example/wardrobe?sslmode=require"
	t.Setenv("DATABASE_URL", overrideURL)
	t.Setenv("UPLOADS_DIR", filepath.Join(dir, "images"))
	t.Setenv("STATIC_DIR", filepath.Join(dir, "web"))
	t.Setenv("PORT", "9090")
	t.Setenv("TZ", "America/New_York")
	t.Setenv("TRUST_PROXY", "true")
	t.Setenv("TRUSTED_PROXIES", "203.0.113.13, ::ffff:192.0.2.0/120")
	t.Setenv("COOKIE_SECURE", "auto")
	cfg, err = Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != "9090" || cfg.TZ != "America/New_York" || !cfg.TrustProxy || cfg.CookieSecure != "auto" ||
		cfg.DatabaseURL != overrideURL || cfg.UploadsDir != filepath.Join(dir, "images") ||
		cfg.StaticDir != filepath.Join(dir, "web") || len(cfg.TrustedProxies) != 2 ||
		cfg.TrustedProxies[1].String() != "192.0.2.0/24" {
		t.Fatal("environment overrides failed")
	}
}

func TestDatabaseURLValidation(t *testing.T) {
	validEnv(t)
	const missing = "请设置 DATABASE_URL 或 PGHOST、PGUSER 和 PGDATABASE"
	const invalid = "DATABASE_URL 必须是包含主机名的 PostgreSQL URL（postgres:// 或 postgresql://）"
	for _, tc := range []struct{ name, value, wantError string }{
		{"empty", "", missing},
		{"whitespace", " \t ", missing},
		{"postgres", testDatabaseURL, ""},
		{"postgresql and escaped credentials", "postgresql://test-admin:test%40pw@db.example/wardrobe", ""},
		{"IPv6 host", "postgres://test-admin@[::1]:5432/db", ""},
		{"surrounding whitespace", "  " + testDatabaseURL + "  ", ""},
		{"wrong scheme", "http://localhost/db", invalid},
		{"keyword DSN", "host=localhost dbname=db", invalid},
		{"bare host", "localhost:5432/db", invalid},
		{"opaque URL", "postgres:localhost/db", invalid},
		{"missing host", "postgres:///db", invalid},
		{"user and port without host", "postgres://test-admin@:5432/db", invalid},
		{"socket without URL host", "postgres:///db?host=%2Ftmp", invalid},
		{"malformed IPv6", "postgres://[::1/db", invalid},
		{"invalid port", "postgres://localhost:abc/db", invalid},
		{"out of range port", "postgres://localhost:65536/db", invalid},
		{"invalid escaping", "postgres://test-admin:test%GGpw@localhost/db", invalid},
		{"NUL in password", "postgres://test-admin:pw%00bad@localhost/db", invalid},
		{"invalid UTF-8 in password", "postgres://test-admin:pw%FFbad@localhost/db", invalid},
		{"NUL in query value", "postgres://localhost/db?application_name=%00", invalid},
		{"invalid UTF-8 in database", "postgres://localhost/db%FF", invalid},
		{"invalid query escaping", "postgres://localhost/db?application_name=%GG", invalid},
		{"invalid SSL mode", "postgres://localhost/db?sslmode=invalid", invalid},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("DATABASE_URL", tc.value)
			cfg, err := Load()
			if tc.wantError != "" {
				if err == nil || err.Error() != tc.wantError {
					t.Fatalf("expected %q, got %v", tc.wantError, err)
				}
				return
			}
			if err != nil || cfg.DatabaseURL != strings.TrimSpace(tc.value) {
				t.Fatalf("valid DATABASE_URL was not loaded: %v", err)
			}
		})
	}
}

func TestStructuredDatabaseURL(t *testing.T) {
	validEnv(t)
	const user, password, database = "test@user", " %test%40@#?:/+ 密码 ", "wear/ledger?#%"
	t.Setenv("PGHOST", "::1")
	t.Setenv("PGUSER", user)
	t.Setenv("PGPASSWORD", password)
	t.Setenv("PGDATABASE", database)
	cfg, err := Load()
	if err != nil || cfg.DatabaseURL != testDatabaseURL {
		t.Fatalf("DATABASE_URL did not override PG settings: %v", err)
	}

	t.Setenv("DATABASE_URL", "")
	for _, tc := range []struct {
		name, port, sslMode string
		wantPort            uint16
	}{
		{"defaults", "", "", 5432},
		{"overrides", "55432", "require", 55432},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("PGPORT", tc.port)
			t.Setenv("PGSSLMODE", tc.sslMode)
			cfg, err := Load()
			if err != nil {
				t.Fatal(err)
			}
			parsed, err := pgconn.ParseConfig(cfg.DatabaseURL)
			if err != nil {
				t.Fatal("generated DSN did not parse")
			}
			if parsed.User != user || parsed.Password != password || parsed.Database != database ||
				parsed.Host != "::1" || parsed.Port != tc.wantPort || (parsed.TLSConfig == nil) != (tc.sslMode == "") {
				t.Fatal("generated DSN changed the connection settings")
			}
		})
	}
	t.Setenv("PGPASSWORD", "invalid\xff")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "PGPASSWORD") {
		t.Fatalf("expected invalid password characters to be rejected: %v", err)
	}
	t.Setenv("PGPASSWORD", password)
	t.Setenv("PGPORT", "65536")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "PGPORT") {
		t.Fatalf("expected PGPORT validation error: %v", err)
	}
}

func TestUploadAndStaticDirectoryOverlap(t *testing.T) {
	validEnv(t)
	base := t.TempDir()
	uploads := filepath.Join(base, "uploads")
	if err := os.Mkdir(uploads, 0700); err != nil {
		t.Fatal(err)
	}
	alias := filepath.Join(base, "alias")
	if err := os.Symlink(uploads, alias); err != nil {
		t.Fatal(err)
	}
	t.Setenv("UPLOADS_DIR", uploads)
	for _, tc := range []struct {
		name, path string
		overlap    bool
	}{
		{"equal", uploads, true},
		{"static contains uploads", base, true},
		{"uploads contains static", filepath.Join(uploads, "web"), true},
		{"symlink ancestor", filepath.Join(alias, "web"), true},
		{"similar sibling", filepath.Join(base, "uploads-web"), false},
		{"disabled", "", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("STATIC_DIR", tc.path)
			cfg, err := Load()
			if tc.overlap {
				if err == nil || !strings.Contains(err.Error(), "不能重叠") {
					t.Fatalf("expected an overlap error, got %v", err)
				}
			} else if err != nil || cfg.StaticDir != tc.path {
				t.Fatalf("unexpected static directory %q: %v", cfg.StaticDir, err)
			}
		})
	}
}

func TestInvalidConfigCharacters(t *testing.T) {
	validEnv(t)
	for _, name := range []string{"AUTH_USERNAME", "AUTH_PASSWORD", "JWT_SECRET", "TZ", "UPLOADS_DIR", "STATIC_DIR", "PORT"} {
		t.Run(name, func(t *testing.T) {
			t.Setenv(name, "bad\xfftext")
			if _, err := Load(); err == nil || !strings.Contains(err.Error(), name) {
				t.Fatalf("expected %s validation error, got %v", name, err)
			}
		})
	}
	if validText("embedded\x00NUL") {
		t.Fatal("accepted NUL in a config string")
	}
}

func TestRejectsInvalidEnvironment(t *testing.T) {
	for _, tc := range []struct{ key, value string }{
		{"AUTH_USERNAME", "  "}, {"AUTH_PASSWORD", "short"}, {"AUTH_PASSWORD", "123456789"},
		{"AUTH_PASSWORD", strings.Repeat("衣物", 13)}, {"AUTH_PASSWORD", " Password "},
		{"AUTH_PASSWORD", "12345678"}, {"AUTH_PASSWORD", "wearledger"}, {"AUTH_PASSWORD", "change-me"},
		{"AUTH_PASSWORD", "adminadmin"}, {"AUTH_PASSWORD", "secretsecret"},
		{"JWT_SECRET", "short"}, {"JWT_SECRET", "changemechangeme"}, {"JWT_SECRET", "passwordpassword"},
		{"JWT_SECRET", "1234567812345678"}, {"JWT_SECRET", "wearledgerwearledger"},
		{"PORT", "0"}, {"PORT", "65536"}, {"PORT", "http"},
		{"TRUST_PROXY", "yes"}, {"TRUSTED_PROXIES", "bad/24"}, {"COOKIE_SECURE", "maybe"},
	} {
		t.Run(tc.key+"/"+tc.value, func(t *testing.T) {
			validEnv(t)
			t.Setenv(tc.key, tc.value)
			_, err := Load()
			if err == nil || !strings.Contains(err.Error(), tc.key) {
				t.Fatalf("expected %s validation error, got %v", tc.key, err)
			}
		})
	}
}

func TestCredentialByteBoundaries(t *testing.T) {
	validEnv(t)
	for _, password := range []string{"衣物AB", strings.Repeat("衣物", 12)} {
		t.Setenv("AUTH_PASSWORD", password)
		t.Setenv("JWT_SECRET", "aBcd12+efgHi34!Z")
		if _, err := Load(); err != nil {
			t.Fatal(err)
		}
	}
}
