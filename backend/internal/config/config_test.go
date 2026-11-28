package config

import (
	"path/filepath"
	"strings"
	"testing"
)

func validEnv(t *testing.T) {
	t.Helper()
	for _, name := range []string{"PORT", "DATA_DIR", "DB_PATH", "UPLOADS_DIR", "STATIC_DIR", "TZ", "TRUST_PROXY", "TRUSTED_PROXIES", "COOKIE_SECURE"} {
		t.Setenv(name, "")
	}
	t.Setenv("AUTH_USERNAME", "test-admin")
	t.Setenv("AUTH_PASSWORD", "test-only!pass")
	t.Setenv("JWT_SECRET", "test-only-signing-key")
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
	if err != nil || cfg.DBPath != filepath.Join(dir, "wearledger.db") || cfg.UploadsDir != filepath.Join(dir, "uploads") {
		t.Fatalf("data paths: db=%q uploads=%q err=%v", cfg.DBPath, cfg.UploadsDir, err)
	}

	t.Setenv("DB_PATH", filepath.Join(dir, "custom.db"))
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
		cfg.DBPath != filepath.Join(dir, "custom.db") || cfg.UploadsDir != filepath.Join(dir, "images") ||
		cfg.StaticDir != filepath.Join(dir, "web") || len(cfg.TrustedProxies) != 2 ||
		cfg.TrustedProxies[1].String() != "192.0.2.0/24" {
		t.Fatal("environment overrides failed")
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
