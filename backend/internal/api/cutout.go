package api

import (
	"errors"
	"io"
	"log/slog"
	"net/http"

	"github.com/TeemoSun/wearledger/internal/cutout"
	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/media"
)

type cutoutInput struct {
	ImagePath  string       `json:"image_path"`
	CutoutPath string       `json:"cutout_path"`
	Points     [][]*float64 `json:"points"`
}

func (s *server) refineCutout(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if s.cfg.CutoutURL == "" {
		problem(w, http.StatusServiceUnavailable, "涂抹抠图服务未启用")
		return
	}
	var input cutoutInput
	if !decodeJSON(w, r, &input, false) {
		return
	}
	points, ok := cutoutPoints(input.Points)
	if !ok {
		problem(w, http.StatusBadRequest, "请在衣物上标记要保留的区域（最多 64 个提示点）")
		return
	}

	select {
	case s.cutoutSlot <- struct{}{}:
		defer func() { <-s.cutoutSlot }()
	default:
		w.Header().Set("Retry-After", "1")
		problem(w, http.StatusServiceUnavailable, "抠图服务正在处理另一张图，请重试")
		return
	}
	source, err := s.db.CutoutSource(r.Context(), id)
	if err != nil {
		dataError(w, err)
		return
	}
	if source.ImagePath == "" || source.ImagePath != input.ImagePath || source.CutoutPath != input.CutoutPath {
		problem(w, http.StatusConflict, "图片已变更，请重新打开抠图")
		return
	}

	preview := r.Method == http.MethodPost
	body, err := cutout.Refine(r.Context(), s.media, s.cfg.CutoutURL, source.ImagePath, points, preview)
	if err != nil {
		if errors.Is(err, cutout.ErrNoMask) {
			problem(w, http.StatusUnprocessableEntity, "未能识别衣物边界，请调整笔画后重试")
		} else {
			slog.Warn("cutout service request failed", "garment_id", id, "error", err)
			problem(w, http.StatusBadGateway, "抠图服务暂时不可用，请重试")
		}
		return
	}
	defer body.Close()
	if preview {
		png, err := io.ReadAll(io.LimitReader(body, media.MaxBytes+1))
		if err != nil || len(png) > media.MaxBytes {
			problem(w, http.StatusBadGateway, "生成抠图预览失败，请重试")
			return
		}
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(png)
		return
	}

	full, thumb, err := s.media.SaveCutout(body)
	if err != nil {
		internalError(w, err)
		return
	}
	garment, err := s.db.SetCutout(r.Context(), id, source, full, thumb)
	switch {
	case errors.Is(err, database.ErrNotFound):
		s.removeImages(database.Images{CutoutPath: full, CutoutThumbPath: thumb})
		problem(w, http.StatusConflict, "图片已变更，请重新打开抠图")
	case err != nil:
		// A lost connection may hide a successful update. Keep its files readable.
		internalError(w, err)
	default:
		s.removeImages(database.Images{CutoutPath: source.CutoutPath, CutoutThumbPath: source.CutoutThumbPath})
		writeGarment(w, http.StatusOK, garment, s.now(), nil)
	}
}

func cutoutPoints(input [][]*float64) ([][]float64, bool) {
	if len(input) == 0 || len(input) > 64 {
		return nil, false
	}
	points := make([][]float64, 0, len(input))
	hasForeground := false
	for _, point := range input {
		if len(point) != 3 || point[0] == nil || point[1] == nil || point[2] == nil {
			return nil, false
		}
		x, y, label := *point[0], *point[1], *point[2]
		if x < 0 || x >= 1 || y < 0 || y >= 1 || (label != 0 && label != 1) {
			return nil, false
		}
		points = append(points, []float64{x, y, label})
		hasForeground = hasForeground || label == 1
	}
	return points, hasForeground
}
