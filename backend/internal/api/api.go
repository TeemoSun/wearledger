package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/TeemoSun/wearledger/internal/aiintake"
	"github.com/TeemoSun/wearledger/internal/config"
	"github.com/TeemoSun/wearledger/internal/cutout"
	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/media"
	"github.com/TeemoSun/wearledger/internal/security"
	"github.com/go-chi/chi/v5"
	"golang.org/x/crypto/bcrypt"
)

const contentPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'"

const invalidCharacters = "输入包含无效字符"

type server struct {
	cfg        config.Config
	db         *database.Store
	media      *media.Storage
	location   *time.Location
	tokens     security.Tokens
	network    security.Network
	limiter    *security.LoginLimiter
	bcryptSlot chan struct{}
	uploadSlot chan struct{}
	cutout     *cutout.Client
	dummyHash  []byte
	aiClient   *aiintake.Client
	aiSecrets  *aiintake.Secrets
}

func New(cfg config.Config, db *database.Store, storage *media.Storage, loc *time.Location, cutoutClient *cutout.Client) (http.Handler, error) {
	dummyHash, err := bcrypt.GenerateFromPassword([]byte("dummy-user-password"), bcrypt.DefaultCost)
	if err != nil {
		return nil, err
	}
	secrets, err := aiintake.NewSecrets(cfg.AIKeySeed())
	if err != nil {
		return nil, err
	}
	s := &server{
		cfg: cfg, db: db, media: storage, location: loc, aiClient: aiintake.NewClient(), aiSecrets: secrets,
		tokens: security.NewTokens(cfg.JWTSecret), limiter: security.NewLoginLimiter(),
		network:    security.Network{TrustProxy: cfg.TrustProxy, TrustedProxies: cfg.TrustedProxies},
		bcryptSlot: make(chan struct{}, 4), uploadSlot: make(chan struct{}, 2), cutout: cutoutClient, dummyHash: dummyHash,
	}
	return s.routes(), nil
}

func (s *server) routes() http.Handler {
	router := chi.NewRouter()
	router.Use(securityHeaders)
	router.Route("/api", func(r chi.Router) {
		r.Use(noStore)
		r.Use(requestTimeout)
		r.NotFound(func(w http.ResponseWriter, r *http.Request) { problem(w, http.StatusNotFound, "接口不存在") })
		r.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
			problem(w, http.StatusMethodNotAllowed, "请求方法不受支持")
		})
		r.Get("/health", s.health)
		r.Route("/auth", func(r chi.Router) {
			r.With(s.requireSameOrigin).Post("/login", s.login)
			r.With(s.requireSameOrigin).Post("/refresh", s.refresh)
			r.With(s.requireSameOrigin).Post("/logout", s.logout)
			r.With(s.requireAuth).Get("/me", s.me)
		})
		r.Group(func(r chi.Router) {
			r.Use(s.requireAuth)
			r.Get("/ai/settings", s.getAISettings)
			r.Put("/ai/settings", s.putAISettings)
			r.Post("/ai/settings/test", s.testAISettings)
			r.Get("/ai/jobs", s.listAIJobs)
			r.Post("/ai/jobs", s.createAIJob)
			r.Post("/ai/jobs/{id}/retry", s.retryAIJob)
			r.Delete("/ai/jobs/{id}", s.deleteAIJob)
			r.Get("/preferences", s.getPreferences)
			r.Put("/preferences", s.putPreferences)
			r.Get("/categories", s.listCategories)
			r.Post("/categories", s.createCategory)
			r.Put("/categories/{id}", s.updateCategory)
			r.Delete("/categories/{id}", s.deleteCategory)
			r.Get("/garments", s.listGarments)
			r.Post("/garments", s.createGarment)
			r.Patch("/garments/batch-status", s.batchStatus)
			r.Route("/garments/{id}", func(r chi.Router) {
				r.Get("/", s.getGarment)
				r.Put("/", s.updateGarment)
				r.Delete("/", s.deleteGarment)
				r.Get("/wear", s.listWear)
				r.Post("/wear", s.addWear)
				r.Delete("/wear/{logId}", s.deleteWear)
				r.Post("/image", s.putImage)
				r.Post("/image/cutout/preview", s.refineCutout)
				r.Put("/image/cutout", s.refineCutout)
				r.Delete("/image", s.deleteImage)
			})
			r.Get("/uploads/{filename}", s.getUpload)
			r.Head("/uploads/{filename}", s.getUpload)
			r.Get("/stats/overview", s.overview)
			r.Get("/export/csv", s.exportCSV)
			r.Get("/export/json", s.exportJSON)
		})
	})
	router.NotFound(s.static)
	return router
}

func requestTimeout(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		timeout := 15 * time.Second
		switch {
		case r.URL.Path == "/api/health":
			timeout = 2 * time.Second
		case r.URL.Path == "/api/ai/settings/test":
			timeout = 45 * time.Second
		case strings.HasPrefix(r.URL.Path, "/api/garments/") &&
			(r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/image/cutout/preview") ||
				r.Method == http.MethodPut && strings.HasSuffix(r.URL.Path, "/image/cutout")):
			timeout = 40 * time.Second
		case strings.HasPrefix(r.URL.Path, "/api/export/"):
			timeout = 60 * time.Second
		}
		ctx, cancel := context.WithTimeout(r.Context(), timeout)
		defer cancel()
		if r.Body != nil && r.Body != http.NoBody {
			// Context cancellation alone cannot interrupt a blocked request body read.
			deadline, _ := ctx.Deadline()
			_ = http.NewResponseController(w).SetReadDeadline(deadline)
		}
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", contentPolicy)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func jsonResponse(w http.ResponseWriter, status int, body any) {
	data, err := json.Marshal(body)
	if err != nil {
		slog.Error("encode API response", "error", err)
		http.Error(w, "服务器内部错误", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	w.Write(append(data, '\n'))
}

func problem(w http.ResponseWriter, status int, message string) {
	jsonResponse(w, status, struct {
		Error string `json:"error"`
	}{message})
}

func internalError(w http.ResponseWriter, err error) {
	slog.Error("API operation failed", "error", database.SafeError(err))
	if errors.Is(err, context.DeadlineExceeded) {
		problem(w, http.StatusGatewayTimeout, "请求处理超时")
		return
	}
	problem(w, http.StatusInternalServerError, "服务器内部错误")
}

func dataError(w http.ResponseWriter, err error) {
	if errors.Is(err, database.ErrNotFound) {
		problem(w, http.StatusNotFound, "记录不存在")
		return
	}
	internalError(w, err)
}

func decodeJSON(w http.ResponseWriter, r *http.Request, target any, optional bool) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	data, err := io.ReadAll(r.Body)
	var size *http.MaxBytesError
	switch {
	case errors.As(err, &size):
		problem(w, http.StatusRequestEntityTooLarge, "请求内容过大")
	case err != nil:
		problem(w, http.StatusBadRequest, "无效的 JSON 请求")
	case !validJSONCharacters(data):
		problem(w, http.StatusBadRequest, invalidCharacters)
	case optional && len(bytes.Trim(data, " \t\r\n")) == 0:
		return true
	case json.Unmarshal(data, target) != nil:
		problem(w, http.StatusBadRequest, "无效的 JSON 请求")
	default:
		return true
	}
	return false
}

func validText(value string) bool {
	return utf8.ValidString(value) && strings.IndexByte(value, 0) < 0
}

// encoding/json silently replaces malformed UTF-8 and unpaired UTF-16 escapes.
func validJSONCharacters(data []byte) bool {
	if !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
		return false
	}
	for {
		i := bytes.IndexByte(data, '\\')
		if i < 0 || i+1 == len(data) {
			return true
		}
		data = data[i+1:]
		if data[0] != 'u' || len(data) < 5 {
			data = data[1:]
			continue
		}
		code, err := strconv.ParseUint(string(data[1:5]), 16, 16)
		if err != nil {
			// Let the JSON decoder report malformed escape syntax.
			return true
		}
		data = data[5:]
		switch {
		case code == 0 || code >= 0xdc00 && code <= 0xdfff:
			return false
		case code >= 0xd800 && code <= 0xdbff:
			if len(data) < 6 || data[0] != '\\' || data[1] != 'u' {
				return false
			}
			low, err := strconv.ParseUint(string(data[2:6]), 16, 16)
			if err != nil || low < 0xdc00 || low > 0xdfff {
				return false
			}
			data = data[6:]
		}
	}
}

func pathID(w http.ResponseWriter, r *http.Request, key string) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, key), 10, 64)
	if err != nil || id <= 0 {
		problem(w, http.StatusBadRequest, "记录 ID 无效")
		return 0, false
	}
	return id, true
}

func (s *server) now() time.Time {
	return time.Now().In(s.location)
}

func (s *server) health(w http.ResponseWriter, r *http.Request) {
	if err := s.db.Check(r.Context()); err != nil {
		slog.Warn("database health check failed", "error", database.SafeError(err))
		problem(w, http.StatusServiceUnavailable, "数据库不可用")
		return
	}
	if err := s.media.Check(); err != nil {
		slog.Warn("upload health check failed", "error", err)
		problem(w, http.StatusServiceUnavailable, "图片存储不可用")
		return
	}
	jsonResponse(w, http.StatusOK, struct {
		Status string `json:"status"`
	}{"ok"})
}
