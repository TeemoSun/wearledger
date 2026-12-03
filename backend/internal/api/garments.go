package api

import (
	"errors"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/service"
)

type garmentPage struct {
	Items    []service.Garment `json:"items"`
	Total    int               `json:"total"`
	Page     int               `json:"page"`
	PageSize int               `json:"page_size"`
}

func garmentFilter(w http.ResponseWriter, r *http.Request) (database.GarmentFilter, int, bool) {
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		problem(w, http.StatusBadRequest, "查询参数无效")
		return database.GarmentFilter{}, 0, false
	}
	for key, values := range q {
		if !validText(key) {
			problem(w, http.StatusBadRequest, invalidCharacters)
			return database.GarmentFilter{}, 0, false
		}
		for _, value := range values {
			if !validText(value) {
				problem(w, http.StatusBadRequest, invalidCharacters)
				return database.GarmentFilter{}, 0, false
			}
		}
	}
	filter := database.GarmentFilter{
		Query: strings.TrimSpace(q.Get("q")), Status: q.Get("status"), Sort: q.Get("sort"),
	}
	if filter.Status != "" && !service.IsStatus(filter.Status) {
		problem(w, http.StatusBadRequest, "衣物状态无效")
		return filter, 0, false
	}
	if filter.Sort == "" {
		filter.Sort = "purchase_date_desc"
	}
	if !database.IsGarmentSort(filter.Sort) {
		problem(w, http.StatusBadRequest, "排序方式无效")
		return filter, 0, false
	}
	for _, values := range q["season"] {
		for _, season := range strings.Split(values, ",") {
			if !service.IsSeason(season) {
				problem(w, http.StatusBadRequest, "季节无效")
				return filter, 0, false
			}
			filter.Seasons = append(filter.Seasons, season)
		}
	}
	if value := q.Get("category_id"); value != "" {
		id, err := strconv.ParseInt(value, 10, 64)
		if err != nil || id <= 0 {
			problem(w, http.StatusBadRequest, "品类 ID 无效")
			return filter, 0, false
		}
		filter.CategoryID = id
	}

	page := 1
	if value := q.Get("page"); value != "" {
		var err error
		page, err = strconv.Atoi(value)
		if err != nil || page <= 0 {
			problem(w, http.StatusBadRequest, "页码无效")
			return filter, 0, false
		}
		filter.Limit = 50
	}
	if value := q.Get("page_size"); value != "" {
		size, err := strconv.Atoi(value)
		if err != nil || size < 0 || size > 200 || (size == 0 && page != 1) {
			problem(w, http.StatusBadRequest, "每页件数无效")
			return filter, 0, false
		}
		filter.Limit = size
	}
	if filter.Limit > 0 && int64(page-1) > math.MaxInt64/int64(filter.Limit) {
		problem(w, http.StatusBadRequest, "分页范围无效")
		return filter, 0, false
	}
	filter.Offset = int64(page-1) * int64(filter.Limit)
	return filter, page, true
}

func (s *server) listGarments(w http.ResponseWriter, r *http.Request) {
	filter, page, ok := garmentFilter(w, r)
	if !ok {
		return
	}
	filter.TimeZone = s.location.String()
	garments, total, err := s.db.Garments(r.Context(), filter)
	if err != nil {
		internalError(w, err)
		return
	}
	jsonResponse(w, http.StatusOK, garmentPage{
		Items: service.WithMetricsAll(garments, s.now().Format(database.DateLayout)),
		Total: total, Page: page, PageSize: filter.Limit,
	})
}

type garmentDetail struct {
	service.Garment
	CutoutAvailable bool               `json:"cutout_available"`
	WearLogs        []database.WearLog `json:"wear_logs"`
	WearPage        int                `json:"wear_page,omitempty"`
	WearTotal       *int               `json:"wear_total,omitempty"`
}

func (s *server) getGarment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	page, limit := 1, 0
	if raw := r.URL.Query().Get("wear_page"); raw != "" {
		var err error
		page, err = strconv.Atoi(raw)
		if err != nil || page < 1 {
			problem(w, http.StatusBadRequest, "穿着记录页码无效")
			return
		}
		limit = 12
	}
	garment, logs, actualPage, total, err := s.db.GarmentDetailPage(r.Context(), id, page, limit)
	if err != nil {
		dataError(w, err)
		return
	}
	response := garmentDetail{Garment: service.WithMetrics(garment, s.now().Format(database.DateLayout)), WearLogs: logs, CutoutAvailable: s.cfg.CutoutURL != ""}
	if limit > 0 {
		response.WearPage = actualPage
		response.WearTotal = &total
	}
	jsonResponse(w, http.StatusOK, response)
}

func decodeGarment(w http.ResponseWriter, r *http.Request, now time.Time, editing bool) (database.GarmentInput, bool) {
	var input database.GarmentInput
	if !decodeJSON(w, r, &input, false) {
		return input, false
	}
	validate := service.ValidateGarment
	if editing {
		validate = service.ValidateGarmentEdit
	}
	if err := validate(&input, now.Format(database.DateLayout)); err != nil {
		problem(w, http.StatusBadRequest, err.Error())
		return input, false
	}
	return input, true
}

func (s *server) createGarment(w http.ResponseWriter, r *http.Request) {
	now := s.now()
	input, ok := decodeGarment(w, r, now, false)
	if !ok {
		return
	}
	garment, err := s.db.CreateGarment(r.Context(), input, now.Unix())
	writeGarment(w, http.StatusCreated, garment, now, err)
}

func (s *server) updateGarment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	now := s.now()
	input, ok := decodeGarment(w, r, now, true)
	if !ok {
		return
	}
	garment, err := s.db.UpdateGarment(r.Context(), id, input, now.Unix())
	switch {
	case errors.Is(err, database.ErrInvalidCategory):
		problem(w, http.StatusBadRequest, "选择的品类不存在")
		return
	case errors.Is(err, database.ErrConflict):
		problem(w, http.StatusConflict, "衣物资料已被其他页面修改，请刷新后重试")
		return
	case errors.Is(err, database.ErrIncompleteGarment):
		problem(w, http.StatusBadRequest, "请保留适穿季节、购入日期和金额")
		return
	case errors.Is(err, database.ErrWearCountBelowLogs):
		problem(w, http.StatusBadRequest, "穿着次数不能少于已记录的打卡次数")
		return
	}
	writeGarment(w, http.StatusOK, garment, now, err)
}

func writeGarment(w http.ResponseWriter, status int, garment database.Garment, now time.Time, err error) {
	if errors.Is(err, database.ErrConflict) {
		problem(w, http.StatusBadRequest, "选择的品类不存在")
		return
	}
	if err != nil {
		dataError(w, err)
		return
	}
	jsonResponse(w, status, service.WithMetrics(garment, now.Format(database.DateLayout)))
}

func (s *server) deleteGarment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	images, err := s.db.DeleteGarment(r.Context(), id)
	if err != nil {
		dataError(w, err)
		return
	}
	s.removeImages(images)
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) batchStatus(w http.ResponseWriter, r *http.Request) {
	var input database.BatchStatus
	if !decodeJSON(w, r, &input, false) {
		return
	}
	if len(input.IDs) == 0 {
		problem(w, http.StatusBadRequest, "请至少选择一件衣物")
		return
	}
	seen := make(map[int64]bool, len(input.IDs))
	ids := input.IDs[:0]
	for _, id := range input.IDs {
		if id <= 0 {
			problem(w, http.StatusBadRequest, "衣物 ID 无效")
			return
		}
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	input.IDs = ids
	if err := service.ValidateSale(input.Status, &input.SoldDate, &input.SoldPrice); err != nil {
		problem(w, http.StatusBadRequest, err.Error())
		return
	}
	now := s.now()
	count, err := s.db.SetBatchStatus(r.Context(), input, now.Format(database.DateLayout), now.Unix())
	if errors.Is(err, database.ErrConflict) {
		problem(w, http.StatusConflict, "所选衣物的售出信息已变化，请刷新后重新确认")
		return
	}
	if err != nil {
		dataError(w, err)
		return
	}
	jsonResponse(w, http.StatusOK, struct {
		Updated int64 `json:"updated"`
	}{count})
}

func (s *server) listWear(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	_, logs, err := s.db.GarmentDetail(r.Context(), id)
	if err != nil {
		dataError(w, err)
		return
	}
	jsonResponse(w, http.StatusOK, logs)
}

func (s *server) addWear(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input struct {
		WornDate string `json:"worn_date"`
		Note     string `json:"note"`
	}
	if !decodeJSON(w, r, &input, true) {
		return
	}
	now := s.now()
	today := now.Format(database.DateLayout)
	if input.WornDate == "" {
		input.WornDate = today
	}
	if !service.ValidDate(input.WornDate) {
		problem(w, http.StatusBadRequest, "穿着日期必须为有效的 YYYY-MM-DD 日期")
		return
	}
	garment, log, err := s.db.AddWear(r.Context(), id, input.WornDate, input.Note, now.Unix())
	if errors.Is(err, database.ErrWearCountLimit) {
		problem(w, http.StatusBadRequest, "穿着次数不能超过 1000000")
		return
	}
	if err != nil {
		dataError(w, err)
		return
	}
	jsonResponse(w, http.StatusCreated, struct {
		service.Garment
		WearLog database.WearLog `json:"wear_log"`
	}{service.WithMetrics(garment, today), log})
}

func (s *server) deleteWear(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	logID, ok := pathID(w, r, "logId")
	if !ok {
		return
	}
	now := s.now()
	garment, err := s.db.DeleteWear(r.Context(), id, logID, now.Unix())
	writeGarment(w, http.StatusOK, garment, now, err)
}
