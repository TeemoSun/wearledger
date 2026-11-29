package api

import (
	"errors"
	"net/http"
	"strings"

	"github.com/TeemoSun/wearledger/internal/database"
)

func (s *server) listCategories(w http.ResponseWriter, r *http.Request) {
	categories, err := s.db.Categories(r.Context())
	if err != nil {
		internalError(w, err)
		return
	}
	jsonResponse(w, http.StatusOK, categories)
}

func decodeCategory(w http.ResponseWriter, r *http.Request) (database.CategoryInput, bool) {
	var input database.CategoryInput
	if !decodeJSON(w, r, &input, false) {
		return input, false
	}
	input.Name = strings.TrimSpace(input.Name)
	input.GroupName = strings.TrimSpace(input.GroupName)
	input.Icon = strings.TrimSpace(input.Icon)
	if input.Name == "" {
		problem(w, http.StatusBadRequest, "请填写品类名称")
		return input, false
	}
	if input.GroupName == "" {
		input.GroupName = "上装"
	}
	if input.Icon == "" {
		input.Icon = "shirt"
	}
	switch input.GroupName {
	case "上装", "内搭", "外套", "下装", "连身", "运动", "鞋履", "配饰":
		return input, true
	default:
		problem(w, http.StatusBadRequest, "品类分组无效")
		return input, false
	}
}

func (s *server) createCategory(w http.ResponseWriter, r *http.Request) {
	input, ok := decodeCategory(w, r)
	if !ok {
		return
	}
	category, err := s.db.CreateCategory(r.Context(), input, s.now().Unix())
	if err != nil {
		categoryWriteError(w, err)
		return
	}
	jsonResponse(w, http.StatusCreated, category)
}

func (s *server) updateCategory(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	input, ok := decodeCategory(w, r)
	if !ok {
		return
	}
	category, err := s.db.UpdateCategory(r.Context(), id, input, s.now().Unix())
	if err != nil {
		categoryWriteError(w, err)
		return
	}
	jsonResponse(w, http.StatusOK, category)
}

func categoryWriteError(w http.ResponseWriter, err error) {
	if errors.Is(err, database.ErrConflict) {
		problem(w, http.StatusConflict, "该品类名称已存在")
		return
	}
	dataError(w, err)
}

func (s *server) deleteCategory(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	err := s.db.DeleteCategory(r.Context(), id)
	if errors.Is(err, database.ErrConflict) {
		problem(w, http.StatusConflict, "该品类仍有关联衣物，请先迁移衣物品类")
		return
	}
	if err != nil {
		dataError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) getPreferences(w http.ResponseWriter, r *http.Request) {
	prefs, err := s.db.Preferences(r.Context())
	if err != nil {
		internalError(w, err)
		return
	}
	s.respondPreferences(w, prefs)
}

func (s *server) putPreferences(w http.ResponseWriter, r *http.Request) {
	var input database.Preferences
	if !decodeJSON(w, r, &input, false) {
		return
	}
	if input.DefaultView != "gallery" && input.DefaultView != "table" {
		problem(w, http.StatusBadRequest, "默认视图无效")
		return
	}
	input.CurrencySymbol = strings.TrimSpace(input.CurrencySymbol)
	if input.CurrencySymbol == "" || input.IdleWarnDays <= 0 {
		problem(w, http.StatusBadRequest, "请填写货币符号与大于零的闲置提醒天数")
		return
	}
	if input.IdleWarnDays > 36500 {
		problem(w, http.StatusBadRequest, "闲置提醒天数不能超过 36500")
		return
	}
	prefs, err := s.db.UpdatePreferences(r.Context(), input, s.now().Unix())
	if err != nil {
		internalError(w, err)
		return
	}
	s.respondPreferences(w, prefs)
}

func (s *server) respondPreferences(w http.ResponseWriter, prefs database.Preferences) {
	jsonResponse(w, http.StatusOK, struct {
		database.Preferences
		TimeZone string `json:"time_zone"`
		Today    string `json:"today"`
	}{prefs, s.location.String(), s.now().Format(database.DateLayout)})
}
