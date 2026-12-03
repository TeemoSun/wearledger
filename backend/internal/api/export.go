package api

import (
	"encoding/csv"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/service"
)

func (s *server) overview(w http.ResponseWriter, r *http.Request) {
	snapshot, err := s.db.Snapshot(r.Context(), false)
	if err != nil {
		internalError(w, err)
		return
	}
	result := service.BuildOverview(snapshot, s.now())
	jsonResponse(w, http.StatusOK, result)
}

func (s *server) exportJSON(w http.ResponseWriter, r *http.Request) {
	snapshot, err := s.db.Snapshot(r.Context(), true)
	if err != nil {
		internalError(w, err)
		return
	}
	w.Header().Set("Content-Disposition", `attachment; filename="wearledger.json"`)
	jsonResponse(w, http.StatusOK, struct {
		Categories  []database.Category  `json:"categories"`
		Garments    []database.Garment   `json:"garments"`
		WearLogs    []database.WearLog   `json:"wear_logs"`
		Preferences database.Preferences `json:"preferences"`
	}{snapshot.Categories, snapshot.Garments, snapshot.WearLogs, snapshot.Preferences})
}

func (s *server) exportCSV(w http.ResponseWriter, r *http.Request) {
	snapshot, err := s.db.Snapshot(r.Context(), false)
	if err != nil {
		internalError(w, err)
		return
	}
	categories := make(map[int64]string, len(snapshot.Categories))
	for _, category := range snapshot.Categories {
		categories[category.ID] = category.Name
	}

	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="wearledger.csv"`)
	if _, err := w.Write([]byte{0xef, 0xbb, 0xbf}); err != nil {
		slog.Warn("write CSV export", "error", err)
		return
	}
	writer := csv.NewWriter(w)
	defer func() {
		writer.Flush()
		if err := writer.Error(); err != nil {
			slog.Warn("write CSV export", "error", err)
		}
	}()
	if err := writer.Write([]string{
		"id", "name", "category_id", "category_name", "seasons", "purchase_date", "purchase_price", "status",
		"sold_date", "sold_price", "wear_count", "last_worn_at", "net_cost", "cpw", "holding_days", "daily_cost",
		"days_since_last_worn", "brand", "size", "color", "color_hex", "material", "storage_location",
		"purchase_channel", "care_notes", "notes", "image_path", "thumb_path", "created_at", "updated_at",
	}); err != nil {
		return
	}
	today := s.now().Format(database.DateLayout)
	for _, garment := range snapshot.Garments {
		g := service.WithMetrics(garment, today)
		price, net, holding, daily, since := money(g.PurchasePrice), money(g.NetCost), strconv.Itoa(g.HoldingDays), money(g.DailyCost), strconv.Itoa(g.DaysSinceLastWorn)
		if g.PriceUnknown {
			price, net, daily = "", "", ""
		}
		if g.PurchaseDate == "" {
			holding, daily = "", ""
			if g.LastWornAt == nil {
				since = ""
			}
		}
		if err := writer.Write([]string{
			strconv.FormatInt(g.ID, 10), csvText(g.Name), strconv.FormatInt(g.CategoryID, 10),
			csvText(categories[g.CategoryID]), strings.Join(g.Seasons, ","), g.PurchaseDate,
			price, g.Status, optionalText(g.SoldDate), optionalMoney(g.SoldPrice),
			strconv.Itoa(g.WearCount), optionalText(g.LastWornAt), net, optionalMoney(g.CPW),
			holding, daily, since,
			csvText(g.Brand), csvText(g.Size), csvText(g.Color), csvText(g.ColorHex), csvText(g.Material),
			csvText(g.StorageLocation), csvText(g.PurchaseChannel), csvText(g.CareNotes), csvText(g.Notes),
			g.ImagePath, g.ThumbPath, strconv.FormatInt(g.CreatedAt, 10), strconv.FormatInt(g.UpdatedAt, 10),
		}); err != nil {
			return
		}
	}
}

func csvText(value string) string {
	trimmed := strings.TrimLeftFunc(value, unicode.IsSpace)
	first, _ := utf8.DecodeRuneInString(trimmed)
	if strings.HasPrefix(value, "\t") || strings.HasPrefix(value, "\r") || strings.HasPrefix(value, "\n") ||
		(trimmed != "" && strings.ContainsRune("=+-@＝＋－＠", first)) {
		return "'" + value
	}
	return value
}

func optionalText(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func money(value float64) string {
	return strconv.FormatFloat(value, 'f', -1, 64)
}

func optionalMoney(value *float64) string {
	if value == nil {
		return ""
	}
	return money(*value)
}
