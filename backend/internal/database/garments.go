package database

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
)

const DateLayout = "2006-01-02"

type GarmentFields struct {
	Name            string   `json:"name"`
	CategoryID      int64    `json:"category_id"`
	Seasons         []string `json:"seasons"`
	PurchaseDate    string   `json:"purchase_date"`
	PurchasePrice   float64  `json:"purchase_price"`
	Status          string   `json:"status"`
	SoldDate        *string  `json:"sold_date"`
	SoldPrice       *float64 `json:"sold_price"`
	Brand           string   `json:"brand"`
	Size            string   `json:"size"`
	Color           string   `json:"color"`
	ColorHex        string   `json:"color_hex"`
	Material        string   `json:"material"`
	StorageLocation string   `json:"storage_location"`
	PurchaseChannel string   `json:"purchase_channel"`
	CareNotes       string   `json:"care_notes"`
	Notes           string   `json:"notes"`
}

type GarmentInput struct {
	GarmentFields
	WearCount *int `json:"wear_count"`
}

type Garment struct {
	ID int64 `json:"id"`
	GarmentFields
	WearCount  int     `json:"wear_count"`
	LastWornAt *string `json:"last_worn_at"`
	Images
	CreatedAt int64 `json:"created_at"`
	UpdatedAt int64 `json:"updated_at"`
}

type Images struct {
	ImagePath string `json:"image_path"`
	ThumbPath string `json:"thumb_path"`
}

var seasons = [...]string{"spring", "summer", "autumn", "winter"}

const garmentColumns = `id, name, category_id, season_spring, season_summer, season_autumn, season_winter,
	purchase_date, purchase_price, status, sold_date, sold_price, wear_count, last_worn_at, brand, size,
	color, color_hex, material, storage_location, purchase_channel, care_notes, notes, image_path, thumb_path,
	created_at, updated_at`

func scanGarment(row scanner) (Garment, error) {
	var g Garment
	var flags [len(seasons)]bool
	err := row.Scan(&g.ID, &g.Name, &g.CategoryID, &flags[0], &flags[1], &flags[2], &flags[3],
		&g.PurchaseDate, &g.PurchasePrice, &g.Status, &g.SoldDate, &g.SoldPrice, &g.WearCount,
		&g.LastWornAt, &g.Brand, &g.Size, &g.Color, &g.ColorHex, &g.Material, &g.StorageLocation,
		&g.PurchaseChannel, &g.CareNotes, &g.Notes, &g.ImagePath, &g.ThumbPath, &g.CreatedAt, &g.UpdatedAt)
	g.Seasons = make([]string, 0, len(seasons))
	for i, enabled := range flags {
		if enabled {
			g.Seasons = append(g.Seasons, seasons[i])
		}
	}
	return g, recordError(err)
}

func garmentArgs(input GarmentInput) []any {
	var flags [len(seasons)]bool
	for _, season := range input.Seasons {
		for i, name := range seasons {
			if season == name {
				flags[i] = true
			}
		}
	}
	return []any{
		input.Name, input.CategoryID, flags[0], flags[1], flags[2], flags[3],
		input.PurchaseDate, input.PurchasePrice, input.Status, input.SoldDate, input.SoldPrice, input.WearCount,
		input.Brand, input.Size, input.Color, input.ColorHex, input.Material, input.StorageLocation,
		input.PurchaseChannel, input.CareNotes, input.Notes,
	}
}

func (s *Store) CreateGarment(ctx context.Context, input GarmentInput, now int64) (Garment, error) {
	g, err := scanGarment(s.db.QueryRowContext(ctx, `INSERT INTO garments (
		name, category_id, season_spring, season_summer, season_autumn, season_winter, purchase_date, purchase_price,
		status, sold_date, sold_price, wear_count, brand, size, color, color_hex, material, storage_location,
		purchase_channel, care_notes, notes, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, 0), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING `+garmentColumns,
		append(garmentArgs(input), now, now)...))
	if isForeignKey(err) {
		err = ErrConflict
	}
	return g, err
}

func (s *Store) UpdateGarment(ctx context.Context, id int64, input GarmentInput, now int64) (Garment, error) {
	g, err := scanGarment(s.db.QueryRowContext(ctx, `UPDATE garments SET
		name = ?, category_id = ?, season_spring = ?, season_summer = ?, season_autumn = ?, season_winter = ?,
		purchase_date = ?, purchase_price = ?, status = ?, sold_date = ?, sold_price = ?, wear_count = COALESCE(?, wear_count),
		brand = ?, size = ?, color = ?, color_hex = ?, material = ?, storage_location = ?, purchase_channel = ?,
		care_notes = ?, notes = ?, updated_at = ? WHERE id = ? RETURNING `+garmentColumns,
		append(garmentArgs(input), now, id)...))
	if isForeignKey(err) {
		err = ErrConflict
	}
	return g, err
}

func getGarment(ctx context.Context, q querier, id int64) (Garment, error) {
	return scanGarment(q.QueryRowContext(ctx, "SELECT "+garmentColumns+" FROM garments WHERE id = ?", id))
}

func (s *Store) GarmentDetail(ctx context.Context, id int64) (Garment, []WearLog, error) {
	g, logs, _, _, err := s.GarmentDetailPage(ctx, id, 1, 0)
	return g, logs, err
}

func (s *Store) GarmentDetailPage(ctx context.Context, id int64, page, limit int) (Garment, []WearLog, int, int, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Garment{}, nil, 0, 0, err
	}
	defer tx.Rollback()

	g, err := getGarment(ctx, tx, id)
	if err != nil {
		return Garment{}, nil, 0, 0, err
	}
	var total int
	if limit > 0 {
		err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM wear_logs WHERE garment_id = ?", id).Scan(&total)
		if err != nil {
			return Garment{}, nil, 0, 0, err
		}
		page = min(page, max(1, (total+limit-1)/limit))
	}
	logs, err := queryWearLogs(ctx, tx, id, limit, (page-1)*limit)
	if err != nil {
		return Garment{}, nil, 0, 0, err
	}
	return g, logs, page, total, tx.Commit()
}

func (s *Store) DeleteGarment(ctx context.Context, id int64) (Images, error) {
	var images Images
	err := s.db.QueryRowContext(ctx, "DELETE FROM garments WHERE id = ? RETURNING image_path, thumb_path", id).
		Scan(&images.ImagePath, &images.ThumbPath)
	return images, recordError(err)
}

func (s *Store) SetImages(ctx context.Context, id int64, images Images, now int64) (Garment, Images, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Garment{}, Images{}, err
	}
	defer tx.Rollback()

	var old Images
	err = tx.QueryRowContext(ctx, "SELECT image_path, thumb_path FROM garments WHERE id = ?", id).Scan(&old.ImagePath, &old.ThumbPath)
	if err != nil {
		return Garment{}, Images{}, recordError(err)
	}
	g, err := scanGarment(tx.QueryRowContext(ctx, "UPDATE garments SET image_path = ?, thumb_path = ?, updated_at = ? WHERE id = ? RETURNING "+garmentColumns,
		images.ImagePath, images.ThumbPath, now, id))
	if err != nil {
		return Garment{}, Images{}, err
	}
	return g, old, tx.Commit()
}

type BatchSaleSnapshot struct {
	ID        int64    `json:"id"`
	SoldDate  *string  `json:"sold_date"`
	SoldPrice *float64 `json:"sold_price"`
}

type BatchStatus struct {
	IDs           []int64             `json:"ids"`
	Status        string              `json:"status"`
	SoldDate      *string             `json:"sold_date"`
	SoldPrice     *float64            `json:"sold_price"`
	ExpectedSales []BatchSaleSnapshot `json:"expected_sales"`
}

func (s *Store) SetBatchStatus(ctx context.Context, input BatchStatus, today string, now int64) (int64, error) {
	ids, err := json.Marshal(input.IDs)
	if err != nil {
		return 0, err
	}
	var expectedSales any
	if input.Status != "sold" && input.ExpectedSales != nil {
		snapshot, err := json.Marshal(input.ExpectedSales)
		if err != nil {
			return 0, err
		}
		expectedSales = string(snapshot)
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	result, err := tx.ExecContext(ctx, `UPDATE garments SET status = ?1, updated_at = ?2,
		sold_date = CASE WHEN ?1 = 'sold' THEN COALESCE(?3, CASE WHEN status = 'sold' THEN sold_date END, ?4) END,
		sold_price = CASE WHEN ?1 = 'sold' THEN COALESCE(?5, CASE WHEN status = 'sold' THEN sold_price END) END
		WHERE id IN (SELECT value FROM json_each(?6))
		  AND (?7 IS NULL OR COALESCE((
		    SELECT garments.status = 'sold'
		       AND garments.sold_date IS json_extract(value, '$.sold_date')
		       AND garments.sold_price IS json_extract(value, '$.sold_price')
		    FROM json_each(?7) WHERE json_extract(value, '$.id') = garments.id
		  ), garments.status <> 'sold'))`,
		input.Status, now, input.SoldDate, today, input.SoldPrice, string(ids), expectedSales)
	if err != nil {
		return 0, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return 0, err
	}
	if count != int64(len(input.IDs)) {
		var found int
		err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM garments WHERE id IN (SELECT value FROM json_each(?))", string(ids)).Scan(&found)
		if err != nil {
			return 0, err
		}
		if found != len(input.IDs) {
			return 0, ErrNotFound
		}
		return 0, ErrConflict
	}
	return count, tx.Commit()
}

type GarmentFilter struct {
	Query      string
	Seasons    []string
	CategoryID int64
	Status     string
	Sort       string
	Limit      int
	Offset     int64
}

var garmentOrder = map[string]string{
	"purchase_date_desc": "purchase_date DESC",
	"purchase_date_asc":  "purchase_date ASC",
	"price_desc":         "purchase_price DESC",
	"price_asc":          "purchase_price ASC",
	"wear_desc":          "wear_count DESC",
	"cpw_asc": `wear_count <= 0,
		(CASE WHEN status = 'sold' AND sold_price IS NOT NULL THEN MAX(0.0, purchase_price - sold_price)
		ELSE purchase_price END) / NULLIF(wear_count, 0) ASC`,
	"updated_desc": "updated_at DESC",
}

func IsGarmentSort(sort string) bool {
	_, ok := garmentOrder[sort]
	return ok
}

func (f GarmentFilter) conditions() (string, []any) {
	var conditions []string
	var args []any
	if f.Query != "" {
		conditions = append(conditions, `(instr(lower(name), lower(?1)) > 0 OR instr(lower(brand), lower(?1)) > 0
			OR instr(lower(color), lower(?1)) > 0 OR instr(lower(storage_location), lower(?1)) > 0
			OR instr(lower(notes), lower(?1)) > 0)`)
		args = append(args, f.Query)
	}
	if len(f.Seasons) > 0 {
		var matches []string
		for _, season := range seasons {
			for _, filter := range f.Seasons {
				if filter == season {
					matches = append(matches, "season_"+season+" = 1")
					break
				}
			}
		}
		if len(matches) > 0 {
			conditions = append(conditions, "("+strings.Join(matches, " OR ")+")")
		}
	}
	if f.CategoryID != 0 {
		conditions = append(conditions, "category_id = ?")
		args = append(args, f.CategoryID)
	}
	if f.Status != "" {
		conditions = append(conditions, "status = ?")
		args = append(args, f.Status)
	}
	if len(conditions) == 0 {
		return "", args
	}
	return " WHERE " + strings.Join(conditions, " AND "), args
}

func (s *Store) Garments(ctx context.Context, filter GarmentFilter) ([]Garment, int, error) {
	order, ok := garmentOrder[filter.Sort]
	if !ok {
		return nil, 0, fmt.Errorf("invalid garment sort: %q", filter.Sort)
	}
	where, args := filter.conditions()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, 0, err
	}
	defer tx.Rollback()

	var total int
	if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM garments"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	query := "SELECT " + garmentColumns + " FROM garments" + where + " ORDER BY " + order + ", id DESC"
	if filter.Limit > 0 {
		query += " LIMIT ? OFFSET ?"
		args = append(args, filter.Limit, filter.Offset)
	}
	garments, err := listGarments(ctx, tx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	return garments, total, tx.Commit()
}

func listGarments(ctx context.Context, q querier, query string, args ...any) ([]Garment, error) {
	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	return collect(rows, scanGarment)
}
