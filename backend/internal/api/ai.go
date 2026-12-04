package api

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/TeemoSun/wearledger/internal/aiintake"
	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/service"
)

type aiSettingsInput struct {
	BaseURL string `json:"base_url"`
	Model   string `json:"model"`
	Effort  string `json:"effort"`
	APIKey  string `json:"api_key"`
}

type aiSettingsView struct {
	BaseURL    string `json:"base_url"`
	Model      string `json:"model"`
	Effort     string `json:"effort"`
	HasKey     bool   `json:"has_key"`
	Configured bool   `json:"configured"`
	Available  bool   `json:"available"`
	MaxTokens  int    `json:"max_tokens"`
}

func (s *server) aiSettingsView(settings database.AISettings) aiSettingsView {
	_, err := s.aiSecrets.Open(settings.EncryptedKey, settings.BaseURL)
	return aiSettingsView{BaseURL: settings.BaseURL, Model: settings.Model, Effort: settings.Effort,
		HasKey: settings.EncryptedKey != "", Configured: err == nil, Available: s.cfg.CutoutURL != "", MaxTokens: aiintake.MaxTokens}
}

func (s *server) getAISettings(w http.ResponseWriter, r *http.Request) {
	settings, err := s.db.AISettings(r.Context())
	if err != nil {
		internalError(w, err)
		return
	}
	jsonResponse(w, http.StatusOK, s.aiSettingsView(settings))
}

func (s *server) readAIProvider(w http.ResponseWriter, r *http.Request) (aiintake.Provider, database.AISettings, bool) {
	var input aiSettingsInput
	if !decodeJSON(w, r, &input, false) {
		return aiintake.Provider{}, database.AISettings{}, false
	}
	saved, err := s.db.AISettings(r.Context())
	if err != nil {
		internalError(w, err)
		return aiintake.Provider{}, saved, false
	}
	provider := aiintake.Provider{BaseURL: strings.TrimRight(strings.TrimSpace(input.BaseURL), "/"), Model: input.Model, Effort: input.Effort, Key: input.APIKey}
	var encrypted string
	if strings.TrimSpace(input.APIKey) == "" {
		if saved.BaseURL != provider.BaseURL || saved.EncryptedKey == "" {
			problem(w, http.StatusBadRequest, "请为当前 API 地址填写 API Key")
			return provider, saved, false
		}
		key, err := s.aiSecrets.Open(saved.EncryptedKey, saved.BaseURL)
		if err != nil {
			problem(w, http.StatusBadRequest, err.Error())
			return provider, saved, false
		}
		provider.Key = key
	}
	if err := provider.Validate(); err != nil {
		problem(w, http.StatusBadRequest, err.Error())
		return provider, saved, false
	}
	if strings.TrimSpace(input.APIKey) != "" {
		encrypted, err = s.aiSecrets.Seal(provider.Key, provider.BaseURL)
		if err != nil {
			internalError(w, err)
			return provider, saved, false
		}
	}
	return provider, database.AISettings{BaseURL: provider.BaseURL, Model: provider.Model, Effort: provider.Effort, EncryptedKey: encrypted}, true
}

func (s *server) putAISettings(w http.ResponseWriter, r *http.Request) {
	provider, settings, ok := s.readAIProvider(w, r)
	if !ok {
		return
	}
	result, err := s.db.SaveAISettings(r.Context(), settings, provider.BaseURL)
	if errors.Is(err, database.ErrNotFound) {
		problem(w, http.StatusConflict, "模型配置已变更，请重新加载后保存")
		return
	}
	if err != nil {
		internalError(w, err)
		return
	}
	jsonResponse(w, http.StatusOK, s.aiSettingsView(result))
}

func (s *server) testAISettings(w http.ResponseWriter, r *http.Request) {
	provider, _, ok := s.readAIProvider(w, r)
	if !ok {
		return
	}
	if err := s.aiClient.Probe(r.Context(), provider); err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			problem(w, http.StatusGatewayTimeout, "测试连接超时，请稍后重试")
		} else {
			problem(w, http.StatusBadGateway, err.Error())
		}
		return
	}
	jsonResponse(w, http.StatusOK, map[string]bool{"ok": true})
}

type aiJobView struct {
	database.AIJob
	ThumbURL string           `json:"thumb_url,omitempty"`
	Garment  *service.Garment `json:"garment,omitempty"`
}

func viewAIJob(job database.AIJob) aiJobView {
	view := aiJobView{AIJob: job}
	if job.ThumbPath != "" {
		view.ThumbURL = "/api/uploads/" + job.ThumbPath
	}
	return view
}

func (s *server) listAIJobs(w http.ResponseWriter, r *http.Request) {
	user := r.Context().Value(sessionKey{}).(session).user
	now := s.now()
	settings, err := s.db.AISettings(r.Context())
	if err != nil {
		internalError(w, err)
		return
	}
	raw, err := s.db.AIJobs(r.Context(), user.ID, now.Add(-15*time.Minute).Unix())
	if err != nil {
		internalError(w, err)
		return
	}
	var ids []int64
	for _, job := range raw {
		if job.GarmentID != nil {
			ids = append(ids, *job.GarmentID)
		}
	}
	garments, err := s.db.GarmentsByID(r.Context(), ids)
	if err != nil {
		internalError(w, err)
		return
	}
	resolved := make(map[int64]*service.Garment, len(garments))
	for _, g := range garments {
		item := service.WithMetrics(g, now.Format(database.DateLayout))
		resolved[g.ID] = &item
	}
	jobs := make([]aiJobView, 0, len(raw))
	for _, job := range raw {
		item := viewAIJob(job)
		if job.GarmentID != nil {
			item.Garment = resolved[*job.GarmentID]
			if item.Garment == nil {
				continue
			}
		}
		jobs = append(jobs, item)
	}
	view := s.aiSettingsView(settings)
	jsonResponse(w, http.StatusOK, struct {
		Configured bool        `json:"configured"`
		Available  bool        `json:"available"`
		Jobs       []aiJobView `json:"jobs"`
	}{view.Configured, view.Available, jobs})
}

var validRequestKey = regexp.MustCompile(`^[A-Za-z0-9_-]{16,96}$`)

func (s *server) createAIJob(w http.ResponseWriter, r *http.Request) {
	key := r.Header.Get("Idempotency-Key")
	if !validRequestKey.MatchString(key) {
		problem(w, http.StatusBadRequest, "任务请求标识无效，请重新上传")
		return
	}
	user := r.Context().Value(sessionKey{}).(session).user
	existing, err := s.db.AIJobByRequest(r.Context(), user.ID, key)
	if err == nil {
		jsonResponse(w, http.StatusAccepted, viewAIJob(existing))
		return
	}
	if !errors.Is(err, database.ErrNotFound) {
		internalError(w, err)
		return
	}
	if !s.requireAIReady(w, r) {
		return
	}
	images, ok := s.saveUpload(w, r)
	if !ok {
		return
	}
	job, created, err := s.db.CreateAIJob(r.Context(), user.ID, key, images.ImagePath, images.ThumbPath, s.now().Unix())
	if err != nil {
		// A canceled response may hide a committed insert. Confirm ownership before deleting files;
		// if the check itself fails, keep the files (an orphan is recoverable, a lost photo is not).
		check, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		ours, queryErr := s.db.AIJobByRequest(check, user.ID, key)
		switch {
		case errors.Is(queryErr, database.ErrNotFound), queryErr == nil && ours.OriginalPath != "" && ours.OriginalPath != images.ImagePath:
			s.removeImages(images)
		case queryErr != nil:
			slog.Warn("verify AI intake job after create failure", "key", key, "image", images.ImagePath, "error", database.SafeError(queryErr))
		}
		internalError(w, err)
		return
	}
	if !created {
		s.removeImages(images)
	}
	jsonResponse(w, http.StatusAccepted, viewAIJob(job))
}

func (s *server) retryAIJob(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok || !s.requireAIReady(w, r) {
		return
	}
	user := r.Context().Value(sessionKey{}).(session).user
	job, err := s.db.RetryAIJob(r.Context(), user.ID, id, s.now().Unix())
	if errors.Is(err, database.ErrNotFound) {
		problem(w, http.StatusConflict, "仅失败的任务可以重试")
		return
	}
	if err != nil {
		internalError(w, err)
		return
	}
	jsonResponse(w, http.StatusAccepted, viewAIJob(job))
}

func (s *server) requireAIReady(w http.ResponseWriter, r *http.Request) bool {
	settings, err := s.db.AISettings(r.Context())
	if err != nil {
		internalError(w, err)
		return false
	}
	view := s.aiSettingsView(settings)
	switch {
	case !view.Available:
		problem(w, http.StatusServiceUnavailable, "本地抠图服务未启用")
	case !view.Configured:
		problem(w, http.StatusServiceUnavailable, "请先在设置中配置视觉模型")
	default:
		return true
	}
	return false
}

func (s *server) deleteAIJob(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	user := r.Context().Value(sessionKey{}).(session).user
	// Complete file cleanup even when the browser disconnects during deletion.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 5*time.Second)
	defer cancel()
	job, err := s.db.DeleteFailedAIJob(ctx, user.ID, id)
	if errors.Is(err, database.ErrNotFound) {
		problem(w, http.StatusConflict, "仅失败的任务可以移除")
		return
	}
	if err != nil {
		internalError(w, err)
		return
	}
	s.removeImages(database.Images{ImagePath: job.OriginalPath, ThumbPath: job.ThumbPath})
	w.WriteHeader(http.StatusNoContent)
}
