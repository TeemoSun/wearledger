package service

import (
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/TeemoSun/wearledger/internal/database"
)

var seasons = [...]string{"spring", "summer", "autumn", "winter"}
var statuses = [...]string{"active", "stored", "idle", "sold", "donated", "discarded"}

func IsSeason(value string) bool {
	for _, season := range seasons {
		if season == value {
			return true
		}
	}
	return false
}

func IsStatus(value string) bool {
	for _, status := range statuses {
		if status == value {
			return true
		}
	}
	return false
}

func ValidDate(value string) bool {
	date, err := time.Parse(database.DateLayout, value)
	return err == nil && date.Year() >= 1 && date.Format(database.DateLayout) == value
}

func ValidateGarment(input *database.GarmentInput, today string) error {
	return validateGarment(input, today, false)
}

func ValidateGarmentEdit(input *database.GarmentInput, today string) error {
	return validateGarment(input, today, true)
}

func validateGarment(input *database.GarmentInput, today string, allowIncomplete bool) error {
	input.Name = strings.TrimSpace(input.Name)
	if input.Name == "" || input.CategoryID <= 0 {
		return fmt.Errorf("请填写衣物名称并选择品类")
	}
	if !allowIncomplete && len(input.Seasons) == 0 {
		return fmt.Errorf("请至少选择一个季节")
	}
	for _, season := range input.Seasons {
		if !IsSeason(season) {
			return fmt.Errorf("季节无效")
		}
	}
	if (!allowIncomplete || input.PurchaseDate != "") && !ValidDate(input.PurchaseDate) {
		return fmt.Errorf("购入日期必须为有效的 YYYY-MM-DD 日期")
	}
	if input.PriceUnknown {
		if !allowIncomplete {
			return fmt.Errorf("请输入购入金额")
		}
		input.PurchasePrice = 0
	}
	if input.PurchasePrice < 0 {
		return fmt.Errorf("购入金额不能为负数")
	}
	if input.PurchasePrice > 1e9 {
		return fmt.Errorf("购入金额不能超过 1000000000")
	}
	if input.WearCount != nil && *input.WearCount < 0 {
		return fmt.Errorf("穿着次数不能为负数")
	}
	if input.WearCount != nil && *input.WearCount > database.MaxWearCount {
		return fmt.Errorf("穿着次数不能超过 1000000")
	}
	if input.Status == "" {
		input.Status = "active"
	}
	if err := ValidateSale(input.Status, &input.SoldDate, &input.SoldPrice); err != nil {
		return err
	}
	if input.Status == "sold" && input.SoldDate == nil {
		input.SoldDate = &today
	}
	return nil
}

func ValidateSale(status string, date **string, price **float64) error {
	if !IsStatus(status) {
		return fmt.Errorf("衣物状态无效")
	}
	if *price != nil && **price > 1e9 {
		return fmt.Errorf("售出金额不能超过 1000000000")
	}
	if status != "sold" {
		*date = nil
		*price = nil
		return nil
	}
	if *date != nil && **date == "" {
		*date = nil
	}
	if *date != nil && !ValidDate(**date) {
		return fmt.Errorf("售出日期必须为有效的 YYYY-MM-DD 日期")
	}
	if *price != nil && **price < 0 {
		return fmt.Errorf("售出金额不能为负数")
	}
	return nil
}

type Metrics struct {
	NetCost           float64  `json:"net_cost"`
	CPW               *float64 `json:"cpw"`
	HoldingDays       int      `json:"holding_days"`
	DailyCost         float64  `json:"daily_cost"`
	DaysSinceLastWorn int      `json:"days_since_last_worn"`
}

type Garment struct {
	database.Garment
	Metrics
	ImageURL       string `json:"image_url"`
	ThumbURL       string `json:"thumb_url"`
	CutoutURL      string `json:"cutout_url,omitempty"`
	CutoutThumbURL string `json:"cutout_thumb_url,omitempty"`
}

func WithMetrics(g database.Garment, today string) Garment {
	net := g.PurchasePrice
	end := today
	if g.Status == "sold" {
		if g.SoldPrice != nil {
			net = max(0, net-*g.SoldPrice)
		}
		if g.SoldDate != nil {
			end = *g.SoldDate
		}
	}
	var cpw *float64
	if g.WearCount > 0 && !g.PriceUnknown {
		value := round2(net / float64(g.WearCount))
		cpw = &value
	}
	holding := 0
	daily := 0.0
	if g.PurchaseDate != "" {
		holding = max(1, daysBetween(g.PurchaseDate, end))
		if !g.PriceUnknown {
			daily = round2(net / float64(holding))
		}
	}
	last := g.PurchaseDate
	if g.LastWornAt != nil {
		last = *g.LastWornAt
	}
	result := Garment{Garment: g, Metrics: Metrics{
		NetCost: net, CPW: cpw, HoldingDays: holding, DailyCost: daily,
		DaysSinceLastWorn: daysBetween(last, today),
	}}
	if g.ImagePath != "" {
		result.ImageURL = "/api/uploads/" + g.ImagePath
	}
	if g.ThumbPath != "" {
		result.ThumbURL = "/api/uploads/" + g.ThumbPath
	}
	if g.CutoutPath != "" {
		result.CutoutURL = "/api/uploads/" + g.CutoutPath
		result.CutoutThumbURL = "/api/uploads/" + g.CutoutThumbPath
	}
	return result
}

func WithMetricsAll(garments []database.Garment, today string) []Garment {
	result := make([]Garment, 0, len(garments))
	for _, g := range garments {
		result = append(result, WithMetrics(g, today))
	}
	return result
}

func daysBetween(start, end string) int {
	// Parse civil dates at a fixed offset so DST cannot alter the day count.
	a, aErr := time.Parse(database.DateLayout, start)
	b, bErr := time.Parse(database.DateLayout, end)
	if aErr != nil || bErr != nil {
		return 0
	}
	return int((b.Unix() - a.Unix()) / 86400)
}

func round2(value float64) float64 {
	if math.Abs(value) >= 1e14 {
		return value
	}
	return math.Round(value*100) / 100
}
