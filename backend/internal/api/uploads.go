package api

import (
	"errors"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"

	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/media"
	"github.com/go-chi/chi/v5"
)

const multipartOverhead = 64 << 10

func (s *server) putImage(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	// Limit both multipart spooling and full-image decoding.
	select {
	case s.uploadSlot <- struct{}{}:
		defer func() { <-s.uploadSlot }()
	default:
		w.Header().Set("Retry-After", "1")
		problem(w, http.StatusServiceUnavailable, "图片处理繁忙，请稍后再试")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, media.MaxBytes+multipartOverhead)
	if err := r.ParseMultipartForm(128 << 10); err != nil {
		var size *http.MaxBytesError
		if errors.As(err, &size) {
			problem(w, http.StatusRequestEntityTooLarge, "单张图片不能超过 10 MB")
		} else {
			problem(w, http.StatusBadRequest, "请通过 file 字段上传图片")
		}
		return
	}
	defer r.MultipartForm.RemoveAll()
	files := r.MultipartForm.File["file"]
	if len(files) != 1 || len(r.MultipartForm.File) != 1 {
		problem(w, http.StatusBadRequest, "请通过 file 字段上传一张图片")
		return
	}
	file, err := files[0].Open()
	if err != nil {
		internalError(w, err)
		return
	}
	defer file.Close()

	original, thumb, err := s.media.Save(file)
	switch {
	case errors.Is(err, media.ErrTooLarge):
		problem(w, http.StatusRequestEntityTooLarge, "单张图片不能超过 10 MB")
		return
	case errors.Is(err, media.ErrDimensions):
		problem(w, http.StatusBadRequest, "图片的宽高不能超过 8000 像素，总像素数不能超过 2500 万")
		return
	case errors.Is(err, media.ErrFormat):
		problem(w, http.StatusBadRequest, "请上传有效的 JPEG、PNG、WebP 或 GIF 图片")
		return
	case err != nil:
		internalError(w, err)
		return
	}

	images := database.Images{ImagePath: original, ThumbPath: thumb}
	if s.cfg.CutoutURL != "" {
		images.CutoutStatus = database.CutoutPending
	}
	now := s.now()
	garment, old, err := s.db.SetImages(r.Context(), id, images, now.Unix())
	if err != nil {
		s.removeImages(images)
		dataError(w, err)
		return
	}
	s.removeImages(old)
	writeGarment(w, http.StatusOK, garment, now, nil)
}

func (s *server) deleteImage(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	now := s.now()
	garment, old, err := s.db.SetImages(r.Context(), id, database.Images{}, now.Unix())
	if err != nil {
		dataError(w, err)
		return
	}
	s.removeImages(old)
	writeGarment(w, http.StatusOK, garment, now, nil)
}

func (s *server) removeImages(images database.Images) {
	for _, filename := range []string{images.ImagePath, images.ThumbPath, images.CutoutPath, images.CutoutThumbPath} {
		if err := s.media.Remove(filename); err != nil {
			slog.Warn("remove stored image", "filename", filename, "error", err)
		}
	}
}

var uploadTypes = map[string]string{
	".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
}

func (s *server) getUpload(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Security-Policy", "default-src 'none'")
	filename := chi.URLParam(r, "filename")
	file, info, err := s.media.Open(filename)
	if err != nil {
		if errors.Is(err, media.ErrFilename) || errors.Is(err, os.ErrNotExist) {
			problem(w, http.StatusNotFound, "图片不存在")
		} else {
			internalError(w, err)
		}
		return
	}
	defer file.Close()
	w.Header().Set("Content-Type", uploadTypes[filepath.Ext(filename)])
	http.ServeContent(uploadResponseWriter{w}, r, filename, info.ModTime(), file)
}

// ServeContent clears Cache-Control on range and other conditional request errors.
type uploadResponseWriter struct {
	http.ResponseWriter
}

func (w uploadResponseWriter) WriteHeader(status int) {
	w.Header().Set("Cache-Control", "no-store")
	w.ResponseWriter.WriteHeader(status)
}

func (s *server) retryCutout(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if s.cfg.CutoutURL == "" {
		problem(w, http.StatusServiceUnavailable, "自动抠图服务未启用")
		return
	}
	garment, err := s.db.RetryCutout(r.Context(), id)
	if errors.Is(err, database.ErrNotFound) {
		problem(w, http.StatusConflict, "当前图片无需重试抠图")
		return
	}
	if err != nil {
		dataError(w, err)
		return
	}
	writeGarment(w, http.StatusAccepted, garment, s.now(), nil)
}
