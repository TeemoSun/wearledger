package config

import (
	"fmt"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgconn"
)

const defaultProxies = "127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"

type Config struct {
	Port           string
	DataDir        string
	DatabaseURL    string
	UploadsDir     string
	StaticDir      string
	TZ             string
	AuthUsername   string
	AuthPassword   string
	JWTSecret      string
	TrustProxy     bool
	TrustedProxies []netip.Prefix
	CookieSecure   string
}

func Port() (string, error) {
	value := env("PORT", "8080")
	port, err := strconv.Atoi(value)
	if err != nil || port < 1 || port > 65535 {
		return "", fmt.Errorf("PORT 必须在 1 到 65535 之间")
	}
	return strconv.Itoa(port), nil
}

func Load() (Config, error) {
	port, err := Port()
	if err != nil {
		return Config{}, err
	}
	databaseURL := env("DATABASE_URL", "")
	if databaseURL == "" {
		return Config{}, fmt.Errorf("DATABASE_URL 不能为空")
	}
	if !validDatabaseURL(databaseURL) {
		return Config{}, fmt.Errorf("DATABASE_URL 必须是包含主机名的 PostgreSQL URL（postgres:// 或 postgresql://）")
	}
	dataDir := env("DATA_DIR", "./data")
	cfg := Config{
		Port:         port,
		DataDir:      dataDir,
		DatabaseURL:  databaseURL,
		UploadsDir:   env("UPLOADS_DIR", filepath.Join(dataDir, "uploads")),
		StaticDir:    env("STATIC_DIR", "../frontend/dist"),
		TZ:           env("TZ", "Asia/Shanghai"),
		AuthUsername: strings.TrimSpace(os.Getenv("AUTH_USERNAME")),
		AuthPassword: os.Getenv("AUTH_PASSWORD"),
		JWTSecret:    os.Getenv("JWT_SECRET"),
		CookieSecure: strings.ToLower(env("COOKIE_SECURE", "false")),
	}
	if err := cfg.validateCredentials(); err != nil {
		return Config{}, err
	}

	cfg.TrustProxy, err = strconv.ParseBool(env("TRUST_PROXY", "false"))
	if err != nil {
		return Config{}, fmt.Errorf("TRUST_PROXY 必须为布尔值")
	}
	for _, value := range strings.Split(env("TRUSTED_PROXIES", defaultProxies), ",") {
		value = strings.TrimSpace(value)
		prefix, err := netip.ParsePrefix(value)
		if err != nil {
			addr, addrErr := netip.ParseAddr(value)
			if addrErr != nil || addr.Zone() != "" {
				return Config{}, fmt.Errorf("TRUSTED_PROXIES 必须为逗号分隔的 IP 地址或 CIDR")
			}
			prefix = netip.PrefixFrom(addr, addr.BitLen())
		}
		if prefix.Addr().Is4In6() && prefix.Bits() >= 96 {
			prefix = netip.PrefixFrom(prefix.Addr().Unmap(), prefix.Bits()-96)
		}
		cfg.TrustedProxies = append(cfg.TrustedProxies, prefix.Masked())
	}
	switch cfg.CookieSecure {
	case "false", "true", "auto":
	default:
		return Config{}, fmt.Errorf("COOKIE_SECURE 必须为 false、true 或 auto")
	}
	return cfg, nil
}

func validDatabaseURL(value string) bool {
	if !strings.HasPrefix(value, "postgres://") && !strings.HasPrefix(value, "postgresql://") {
		return false
	}
	parsed, err := url.Parse(value)
	if err != nil || parsed.Hostname() == "" {
		return false
	}
	if _, err := url.ParseQuery(parsed.RawQuery); err != nil {
		return false
	}
	_, err = pgconn.ParseConfig(value)
	return err == nil
}

func (cfg Config) validateCredentials() error {
	if cfg.AuthUsername == "" {
		return fmt.Errorf("AUTH_USERNAME 不能为空")
	}
	if len(cfg.AuthPassword) < 8 || len(cfg.AuthPassword) > 72 || weak(cfg.AuthPassword) {
		return fmt.Errorf("AUTH_PASSWORD 必须为 8 到 72 字节，且不能使用弱密码占位符")
	}
	if len(cfg.JWTSecret) < 16 || weak(cfg.JWTSecret) {
		return fmt.Errorf("JWT_SECRET 必须至少为 16 字节，且不能使用弱密钥占位符")
	}
	return nil
}

func weak(value string) bool {
	value = strings.ToLower(strings.TrimSpace(value))
	if value == "" {
		return true
	}
	// Reject exact placeholders and repetitions used to meet the minimum length.
	for _, placeholder := range []string{
		"admin", "password", "secret", "changeme", "change-me", "123456", "12345678",
		"wearledger", "your-secret", "your-jwt-secret", "replace-me", "password123",
		"admin123", "admin1234", "123456789", "1234567890",
	} {
		if len(value)%len(placeholder) == 0 &&
			value == strings.Repeat(placeholder, len(value)/len(placeholder)) {
			return true
		}
	}
	first, _ := utf8.DecodeRuneInString(value)
	return strings.Trim(value, string(first)) == ""
}

func env(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}
