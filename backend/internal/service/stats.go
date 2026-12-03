package service

import (
	"sort"
	"time"

	"github.com/TeemoSun/wearledger/internal/database"
)

type Summary struct {
	TotalCount     int      `json:"total_count"`
	ActiveCount    int      `json:"active_count"`
	TotalWearCount int64    `json:"total_wear_count"`
	TotalPrice     float64  `json:"total_price"`
	TotalNetCost   float64  `json:"total_net_cost"`
	AverageCPW     *float64 `json:"average_cpw"`
}

type Breakdown struct {
	Count      int     `json:"count"`
	TotalPrice float64 `json:"total_price"`
}

func (b *Breakdown) add(price float64) {
	b.Count++
	b.TotalPrice += price
}

type SeasonStats struct {
	Season string `json:"season"`
	Breakdown
}

type CategoryStats struct {
	CategoryID int64  `json:"category_id"`
	Name       string `json:"name"`
	GroupName  string `json:"group_name"`
	Breakdown
	AveragePrice float64 `json:"average_price"`
}

type StatusStats struct {
	Status string `json:"status"`
	Breakdown
}

type MonthlySpend struct {
	Month string `json:"month"`
	Breakdown
}

type YearlySpend struct {
	Year int `json:"year"`
	Breakdown
}

type Overview struct {
	Summary          Summary         `json:"summary"`
	Seasons          []SeasonStats   `json:"seasons"`
	Categories       []CategoryStats `json:"categories"`
	Statuses         []StatusStats   `json:"statuses"`
	MonthlySpend     []MonthlySpend  `json:"monthly_spend"`
	YearlySpend      []YearlySpend   `json:"yearly_spend"`
	BestCPWGarments  []Garment       `json:"best_cpw_garments"`
	MostWornGarments []Garment       `json:"most_worn_garments"`
	IdleAlerts       []Garment       `json:"idle_alerts"`
}

func BuildOverview(snapshot database.Snapshot, localNow time.Time) Overview {
	today := localNow.Format(database.DateLayout)
	out := Overview{
		Categories:       make([]CategoryStats, 0, len(snapshot.Categories)),
		YearlySpend:      make([]YearlySpend, 0),
		BestCPWGarments:  make([]Garment, 0),
		MostWornGarments: make([]Garment, 0),
		IdleAlerts:       make([]Garment, 0),
	}
	seasonIndex := make(map[string]int, len(seasons))
	for i, season := range seasons {
		seasonIndex[season] = i
		out.Seasons = append(out.Seasons, SeasonStats{Season: season})
	}
	statusIndex := make(map[string]int, len(statuses))
	for i, status := range statuses {
		statusIndex[status] = i
		out.Statuses = append(out.Statuses, StatusStats{Status: status})
	}
	knownPrices := make(map[int64]int, len(snapshot.Categories))
	for _, garment := range snapshot.Garments {
		if !garment.PriceUnknown {
			knownPrices[garment.CategoryID]++
		}
	}
	for _, category := range snapshot.Categories {
		item := CategoryStats{CategoryID: category.ID, Name: category.Name, GroupName: category.GroupName,
			Breakdown: Breakdown{Count: category.Count, TotalPrice: round2(category.TotalPrice)}}
		if count := knownPrices[category.ID]; count > 0 {
			item.AveragePrice = round2(category.TotalPrice / float64(count))
		}
		out.Categories = append(out.Categories, item)
	}

	monthIndex := make(map[string]int, 12)
	monthStart := time.Date(localNow.Year(), localNow.Month(), 1, 12, 0, 0, 0, localNow.Location())
	for i := 0; i < 12; i++ {
		month := monthStart.AddDate(0, i-11, 0).Format("2006-01")
		monthIndex[month] = i
		out.MonthlySpend = append(out.MonthlySpend, MonthlySpend{Month: month})
	}
	years := make(map[int]Breakdown)
	var costedWears int64
	for _, garment := range snapshot.Garments {
		g := WithMetrics(garment, today)
		out.Summary.TotalCount++
		out.Summary.TotalWearCount += int64(g.WearCount)
		if !g.PriceUnknown {
			out.Summary.TotalPrice += g.PurchasePrice
			out.Summary.TotalNetCost += g.NetCost
			costedWears += int64(g.WearCount)
		}
		if g.Status == "active" {
			out.Summary.ActiveCount++
		}
		for _, season := range g.Seasons {
			if index, ok := seasonIndex[season]; ok {
				out.Seasons[index].add(g.PurchasePrice)
			}
		}
		if index, ok := statusIndex[g.Status]; ok {
			out.Statuses[index].add(g.PurchasePrice)
		}
		if purchase, err := time.Parse(database.DateLayout, g.PurchaseDate); err == nil && !g.PriceUnknown {
			if index, ok := monthIndex[purchase.Format("2006-01")]; ok {
				out.MonthlySpend[index].add(g.PurchasePrice)
			}
			year := years[purchase.Year()]
			year.add(g.PurchasePrice)
			years[purchase.Year()] = year
		}
		if g.CPW != nil {
			out.BestCPWGarments = append(out.BestCPWGarments, g)
		}
		if g.WearCount > 0 {
			out.MostWornGarments = append(out.MostWornGarments, g)
		}
		if (g.Status == "active" || g.Status == "stored" || g.Status == "idle") &&
			g.DaysSinceLastWorn >= snapshot.Preferences.IdleWarnDays {
			out.IdleAlerts = append(out.IdleAlerts, g)
		}
	}

	if costedWears > 0 {
		average := round2(out.Summary.TotalNetCost / float64(costedWears))
		out.Summary.AverageCPW = &average
	}
	out.Summary.TotalNetCost = round2(out.Summary.TotalNetCost)
	out.Summary.TotalPrice = round2(out.Summary.TotalPrice)
	for i := range out.Seasons {
		out.Seasons[i].TotalPrice = round2(out.Seasons[i].TotalPrice)
	}
	for i := range out.Statuses {
		out.Statuses[i].TotalPrice = round2(out.Statuses[i].TotalPrice)
	}
	for i := range out.MonthlySpend {
		out.MonthlySpend[i].TotalPrice = round2(out.MonthlySpend[i].TotalPrice)
	}
	for year, breakdown := range years {
		breakdown.TotalPrice = round2(breakdown.TotalPrice)
		out.YearlySpend = append(out.YearlySpend, YearlySpend{Year: year, Breakdown: breakdown})
	}
	sort.Slice(out.YearlySpend, func(i, j int) bool { return out.YearlySpend[i].Year < out.YearlySpend[j].Year })
	sort.SliceStable(out.BestCPWGarments, func(i, j int) bool { return *out.BestCPWGarments[i].CPW < *out.BestCPWGarments[j].CPW })
	sort.SliceStable(out.MostWornGarments, func(i, j int) bool {
		return out.MostWornGarments[i].WearCount > out.MostWornGarments[j].WearCount
	})
	sort.SliceStable(out.IdleAlerts, func(i, j int) bool {
		return out.IdleAlerts[i].DaysSinceLastWorn > out.IdleAlerts[j].DaysSinceLastWorn
	})
	out.BestCPWGarments = out.BestCPWGarments[:min(10, len(out.BestCPWGarments))]
	out.MostWornGarments = out.MostWornGarments[:min(10, len(out.MostWornGarments))]
	return out
}
