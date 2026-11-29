package config

import (
	"path/filepath"
	"strings"
	"testing"
)

const testDatabaseURL = "postgres://test-admin@localhost:5432/wearledger_test?sslmode=disable"

func validEnv(t *testing.T) {
	t.Helper()
	for _, name := range []string{"PORT", "DATA_DIR", "UPLOADS_DIR", "STATIC_DIR", "TZ", "TRUST_PROXY", "TRUSTED_PROXIES", "COOKIE_SECURE"} {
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
	const missing = "DATABASE_URL 不能为空"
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
