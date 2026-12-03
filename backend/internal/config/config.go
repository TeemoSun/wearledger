package config

import (
	"errors"
	"fmt"
	"net"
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
	Port            string
	DataDir         string
	DatabaseURL     string
	UploadsDir      string
	StaticDir       string
	TZ              string
	AuthUsername    string
	AuthPassword    string
	JWTSecret       string
	TrustProxy      bool
	TrustedProxies  []netip.Prefix
	CookieSecure    string
	CutoutURL       string
	AIEncryptionKey string
}

func Port() (string, error) {
	if err := validateEnv("PORT"); err != nil {
		return "", err
	}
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
	if err := validateEnv("DATA_DIR", "UPLOADS_DIR", "STATIC_DIR", "TZ", "AUTH_USERNAME", "AUTH_PASSWORD",
		"JWT_SECRET", "TRUST_PROXY", "TRUSTED_PROXIES", "COOKIE_SECURE", "DATABASE_URL", "AI_ENCRYPTION_KEY"); err != nil {
		return Config{}, err
	}
	databaseURL, err := loadDatabaseURL()
	if err != nil {
		return Config{}, err
	}
	dataDir := env("DATA_DIR", "./data")
	staticDir, set := os.LookupEnv("STATIC_DIR")
	if !set {
		staticDir = "../frontend/dist"
	}
	cfg := Config{
		Port:            port,
		DataDir:         dataDir,
		DatabaseURL:     databaseURL,
		UploadsDir:      filepath.Clean(env("UPLOADS_DIR", filepath.Join(dataDir, "uploads"))),
		StaticDir:       strings.TrimSpace(staticDir),
		TZ:              env("TZ", "Asia/Shanghai"),
		AuthUsername:    strings.TrimSpace(os.Getenv("AUTH_USERNAME")),
		AuthPassword:    os.Getenv("AUTH_PASSWORD"),
		JWTSecret:       os.Getenv("JWT_SECRET"),
		CookieSecure:    strings.ToLower(env("COOKIE_SECURE", "false")),
		CutoutURL:       env("CUTOUT_URL", ""),
		AIEncryptionKey: os.Getenv("AI_ENCRYPTION_KEY"),
	}
	if cfg.AIEncryptionKey != "" && len(cfg.AIEncryptionKey) < 32 {
		return Config{}, fmt.Errorf("AI_ENCRYPTION_KEY 至少需要 32 字节")
	}
	if cfg.CutoutURL != "" {
		endpoint, err := url.Parse(cfg.CutoutURL)
		if err != nil || (endpoint.Scheme != "http" && endpoint.Scheme != "https") || endpoint.Hostname() == "" ||
			endpoint.User != nil || endpoint.RawQuery != "" || endpoint.Fragment != "" {
			return Config{}, fmt.Errorf("CUTOUT_URL 必须为抠图服务的 HTTP 或 HTTPS 地址")
		}
	}
	if err := cfg.validateCredentials(); err != nil {
		return Config{}, err
	}
	if err := validateDirectories(cfg.UploadsDir, cfg.StaticDir); err != nil {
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

func loadDatabaseURL() (string, error) {
	if value := env("DATABASE_URL", ""); value != "" {
		if !validDatabaseURL(value) {
			return "", fmt.Errorf("DATABASE_URL 必须是包含主机名的 PostgreSQL URL（postgres:// 或 postgresql://）")
		}
		return value, nil
	}

	if err := validateEnv("PGHOST", "PGPORT", "PGUSER", "PGPASSWORD", "PGDATABASE", "PGSSLMODE"); err != nil {
		return "", err
	}
	host, user, database := env("PGHOST", ""), os.Getenv("PGUSER"), os.Getenv("PGDATABASE")
	if host == "" || user == "" || database == "" {
		return "", fmt.Errorf("请设置 DATABASE_URL 或 PGHOST、PGUSER 和 PGDATABASE")
	}
	// JoinHostPort supplies brackets for IPv6 literals.
	if strings.HasPrefix(host, "[") && strings.HasSuffix(host, "]") {
		host = host[1 : len(host)-1]
	}
	if strings.ContainsAny(host, ":[]") {
		if _, err := netip.ParseAddr(host); err != nil || !strings.Contains(host, ":") {
			return "", fmt.Errorf("PGHOST 必须是主机名或 IP 地址")
		}
	}
	port, err := strconv.ParseUint(env("PGPORT", "5432"), 10, 16)
	if err != nil || port == 0 {
		return "", fmt.Errorf("PGPORT 必须在 1 到 65535 之间")
	}
	query := url.Values{"sslmode": {env("PGSSLMODE", "disable")}}
	dsn := url.URL{
		Scheme:   "postgres",
		User:     url.UserPassword(user, os.Getenv("PGPASSWORD")),
		Host:     net.JoinHostPort(host, strconv.FormatUint(port, 10)),
		Path:     "/" + database,
		RawPath:  "/" + url.PathEscape(database),
		RawQuery: query.Encode(),
	}
	value := dsn.String()
	if !validDatabaseURL(value) {
		return "", fmt.Errorf("PGHOST 或 PGSSLMODE 无效")
	}
	return value, nil
}

func validDatabaseURL(value string) bool {
	if !strings.HasPrefix(value, "postgres://") && !strings.HasPrefix(value, "postgresql://") {
		return false
	}
	parsed, err := url.Parse(value)
	if err != nil || parsed.Hostname() == "" || parsed.Fragment != "" {
		return false
	}
	password, _ := parsed.User.Password()
	query, err := url.ParseQuery(parsed.RawQuery)
	if err != nil || !validText(parsed.Path) || !validText(parsed.Host) ||
		!validText(parsed.User.Username()) || !validText(password) {
		return false
	}
	for key, values := range query {
		if !validText(key) {
			return false
		}
		for _, value := range values {
			if !validText(value) {
				return false
			}
		}
	}
	_, err = pgconn.ParseConfig(value)
	return err == nil
}

func validText(value string) bool {
	return utf8.ValidString(value) && strings.IndexByte(value, 0) < 0
}

func validateEnv(keys ...string) error {
	for _, key := range keys {
		if !validText(os.Getenv(key)) {
			return fmt.Errorf("%s 包含无效字符", key)
		}
	}
	return nil
}

func validateDirectories(uploads, static string) error {
	if static == "" {
		return nil
	}
	uploadsPath, uploadsErr := filepath.Abs(uploads)
	staticPath, staticErr := filepath.Abs(static)
	if uploadsErr != nil || staticErr != nil {
		return fmt.Errorf("无法解析 UPLOADS_DIR 或 STATIC_DIR")
	}
	realUploads, uploadsErr := resolveDirectory(uploadsPath)
	realStatic, staticErr := resolveDirectory(staticPath)
	if uploadsErr != nil || staticErr != nil {
		return fmt.Errorf("无法解析 UPLOADS_DIR 或 STATIC_DIR")
	}
	within := func(parent, child string) bool {
		rel, err := filepath.Rel(parent, child)
		return err == nil && filepath.IsLocal(rel)
	}
	if within(uploadsPath, staticPath) || within(staticPath, uploadsPath) ||
		within(realUploads, realStatic) || within(realStatic, realUploads) {
		return fmt.Errorf("UPLOADS_DIR 与 STATIC_DIR 不能重叠")
	}
	return nil
}

// Resolve existing ancestors even when the configured directory has yet to be created.
func resolveDirectory(path string) (string, error) {
	resolved, err := filepath.EvalSymlinks(path)
	if !errors.Is(err, os.ErrNotExist) {
		return resolved, err
	}
	if _, statErr := os.Lstat(path); !errors.Is(statErr, os.ErrNotExist) {
		return "", err
	}
	parent := filepath.Dir(path)
	if parent == path {
		return "", err
	}
	resolved, err = resolveDirectory(parent)
	return filepath.Join(resolved, filepath.Base(path)), err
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

func (c Config) AIKeySeed() string {
	if c.AIEncryptionKey != "" {
		return c.AIEncryptionKey
	}
	return c.JWTSecret
}
