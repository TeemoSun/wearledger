package service

import (
	"testing"
	"time"

	"github.com/TeemoSun/wearledger/internal/database"
)

func TestMetricsCivilDatesAndSale(t *testing.T) {
	loc, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	local := time.Date(2025, 3, 10, 3, 30, 0, 0, time.UTC).In(loc)
	today := local.Format(database.DateLayout)
	if today != "2025-03-09" {
		t.Fatalf("test date = %s", today)
	}
	g := database.Garment{
		GarmentFields: database.GarmentFields{
			PurchaseDate: "2025-03-08", PurchasePrice: 100.25, Status: "active",
		},
	}
	active := WithMetrics(g, today)
	if active.CPW != nil || active.HoldingDays != 1 || active.DaysSinceLastWorn != 1 || active.DailyCost != 100.25 {
		t.Fatalf("active metrics: %+v", active.Metrics)
	}
	soldPrice, soldDate, worn := 25.0, "2025-03-10", "2025-03-09"
	g.Status, g.WearCount, g.SoldPrice, g.SoldDate, g.LastWornAt = "sold", 3, &soldPrice, &soldDate, &worn
	sold := WithMetrics(g, "2025-03-12")
	if sold.NetCost != 75.25 || sold.CPW == nil || *sold.CPW != 25.08 || sold.HoldingDays != 2 ||
		sold.DailyCost != 37.63 || sold.DaysSinceLastWorn != 3 {
		t.Fatalf("sold metrics: %+v", sold.Metrics)
	}
	soldPrice = 200
	profit := WithMetrics(g, "2025-03-12")
	if profit.NetCost != 0 || *profit.CPW != 0 {
		t.Fatalf("profitable sale had cost: %+v", profit.Metrics)
	}
}

func TestGarmentValidation(t *testing.T) {
	badDate, negative := "2025-02-29", -2.0
	input := database.GarmentInput{GarmentFields: database.GarmentFields{
		Name: " 衣物 ", CategoryID: 1, Seasons: []string{"spring"}, PurchaseDate: "2024-02-29",
		Status: "active", SoldDate: &badDate, SoldPrice: &negative,
	}}
	if err := ValidateGarment(&input, "2025-03-10"); err != nil || input.Name != "衣物" || input.SoldDate != nil || input.SoldPrice != nil {
		t.Fatalf("invalid resulting garment: %+v, %v", input, err)
	}
	input.Status = "sold"
	if err := ValidateGarment(&input, "2025-03-10"); err != nil || input.SoldDate == nil || *input.SoldDate != "2025-03-10" {
		t.Fatalf("sold date did not default to today: %+v, %v", input, err)
	}
	input.SoldPrice = &negative
	if err := ValidateGarment(&input, "2025-03-10"); err == nil {
		t.Fatal("accepted negative sold price")
	}
	if ValidDate("2025-3-10") || ValidDate("0000-01-01") || ValidDate(badDate) {
		t.Fatal("accepted invalid calendar date")
	}
}

func TestOverviewLocalMonthAndRankings(t *testing.T) {
	loc := time.FixedZone("east", 8*3600)
	localNow := time.Date(2025, 12, 31, 16, 30, 0, 0, time.UTC).In(loc)
	snapshot := database.Snapshot{Preferences: database.Preferences{IdleWarnDays: 90}}
	for id := 1; id <= 12; id++ {
		snapshot.Garments = append(snapshot.Garments, database.Garment{
			ID: int64(id), WearCount: id,
			GarmentFields: database.GarmentFields{
				Name: "衣物", PurchaseDate: "2026-01-01", PurchasePrice: 120,
				Status: "active", Seasons: []string{"winter"},
			},
		})
	}
	out := BuildOverview(snapshot, localNow)
	if len(out.MonthlySpend) != 12 || out.MonthlySpend[0].Month != "2025-02" ||
		out.MonthlySpend[11].Month != "2026-01" || out.MonthlySpend[11].TotalPrice != 1440 ||
		len(out.YearlySpend) != 1 || out.YearlySpend[0].Year != 2026 || out.YearlySpend[0].Count != 12 {
		t.Fatalf("monthly=%+v, yearly=%+v", out.MonthlySpend, out.YearlySpend)
	}
	if len(out.BestCPWGarments) != 10 || out.BestCPWGarments[0].ID != 12 ||
		len(out.MostWornGarments) != 10 || out.MostWornGarments[0].ID != 12 ||
		out.Summary.AverageCPW == nil || *out.Summary.AverageCPW != 18.46 {
		t.Fatalf("invalid rankings or summary: %+v", out.Summary)
	}
}
