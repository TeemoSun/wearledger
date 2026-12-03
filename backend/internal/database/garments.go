package database

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

const (
	DateLayout   = "2006-01-02"
	MaxWearCount = 1_000_000
)

type GarmentFields struct {
	Name            string   `json:"name"`
	CategoryID      int64    `json:"category_id"`
	Seasons         []string `json:"seasons"`
	PurchaseDate    string   `json:"purchase_date"`
	PurchasePrice   float64  `json:"purchase_price"`
	PriceUnknown    bool     `json:"purchase_price_unknown,omitempty"`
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
	WearCount *int   `json:"wear_count"`
	Version   *int64 `json:"version"`
}

type Garment struct {
	ID int64 `json:"id"`
	GarmentFields
	WearCount  int     `json:"wear_count"`
	LastWornAt *string `json:"last_worn_at"`
	Images
	Version   int64 `json:"version"`
	CreatedAt int64 `json:"created_at"`
	UpdatedAt int64 `json:"updated_at"`
}

type Images struct {
	ImagePath       string `json:"image_path"`
	ThumbPath       string `json:"thumb_path"`
	CutoutPath      string `json:"cutout_path,omitempty"`
	CutoutThumbPath string `json:"cutout_thumb_path,omitempty"`
	CutoutStatus    string `json:"cutout_status,omitempty"`
}

var seasons = [...]string{"spring", "summer", "autumn", "winter"}

const garmentColumns = `id, name, category_id, season_spring, season_summer, season_autumn, season_winter,
	purchase_date, purchase_price, status, sold_date, sold_price, wear_count, last_worn_at, brand, size,
	color, color_hex, material, storage_location, purchase_channel, care_notes, notes, image_path, thumb_path,
	created_at, updated_at, version, cutout_path, cutout_thumb_path, cutout_status`

func scanGarment(row scanner) (Garment, error) {
	var g Garment
	var flags [len(seasons)]bool
	var price sql.NullFloat64
	err := row.Scan(&g.ID, &g.Name, &g.CategoryID, &flags[0], &flags[1], &flags[2], &flags[3],
		&g.PurchaseDate, &price, &g.Status, &g.SoldDate, &g.SoldPrice, &g.WearCount,
		&g.LastWornAt, &g.Brand, &g.Size, &g.Color, &g.ColorHex, &g.Material, &g.StorageLocation,
		&g.PurchaseChannel, &g.CareNotes, &g.Notes, &g.ImagePath, &g.ThumbPath, &g.CreatedAt, &g.UpdatedAt, &g.Version, &g.CutoutPath, &g.CutoutThumbPath, &g.CutoutStatus)
	g.PurchasePrice, g.PriceUnknown = price.Float64, !price.Valid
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
	var price any
	if !input.PriceUnknown {
		price = input.PurchasePrice
	}
	return []any{
		input.Name, input.CategoryID, flags[0], flags[1], flags[2], flags[3],
		input.PurchaseDate, price, input.Status, input.SoldDate, input.SoldPrice, input.WearCount,
		input.Brand, input.Size, input.Color, input.ColorHex, input.Material, input.StorageLocation,
		input.PurchaseChannel, input.CareNotes, input.Notes,
	}
}

func (s *Store) CreateGarment(ctx context.Context, input GarmentInput, now int64) (Garment, error) {
	return createGarment(ctx, s.db, input, Images{}, now)
}

func createGarment(ctx context.Context, q querier, input GarmentInput, images Images, now int64) (Garment, error) {
	args := append(garmentArgs(input), now, images.ImagePath, images.ThumbPath, images.CutoutPath, images.CutoutThumbPath, images.CutoutStatus)
	return scanGarment(q.QueryRowContext(ctx, `INSERT INTO garments (
		name, category_id, season_spring, season_summer, season_autumn, season_winter, purchase_date, purchase_price,
		status, sold_date, sold_price, wear_count, brand, size, color, color_hex, material, storage_location,
		purchase_channel, care_notes, notes, created_at, updated_at, image_path, thumb_path, cutout_path, cutout_thumb_path, cutout_status)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, COALESCE($12::bigint, 0),
		$13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $22, $23, $24, $25, $26, $27) RETURNING `+garmentColumns, args...))
}

func (s *Store) UpdateGarment(ctx context.Context, id int64, input GarmentInput, now int64) (Garment, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return Garment{}, err
	}
	defer tx.Rollback()

	var currentVersion int64
	var wasIncomplete bool
	err = tx.QueryRowContext(ctx, `SELECT version, purchase_date = '' OR purchase_price IS NULL OR
		NOT(season_spring OR season_summer OR season_autumn OR season_winter) FROM garments WHERE id = $1 FOR UPDATE`, id).
		Scan(&currentVersion, &wasIncomplete)
	if err != nil {
		return Garment{}, recordError(err)
	}
	if input.Version != nil && *input.Version != currentVersion {
		return Garment{}, ErrConflict
	}
	if !wasIncomplete && (input.PurchaseDate == "" || input.PriceUnknown || len(input.Seasons) == 0) {
		return Garment{}, ErrIncompleteGarment
	}
	if input.WearCount != nil {
		// Take a fresh snapshot after locking so wears committed while waiting are counted.
		var loggedCount int64
		if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM wear_logs WHERE garment_id = $1", id).Scan(&loggedCount); err != nil {
			return Garment{}, err
		}
		if int64(*input.WearCount) < loggedCount {
			return Garment{}, ErrWearCountBelowLogs
		}
	}

	g, err := scanGarment(tx.QueryRowContext(ctx, `UPDATE garments SET
		name = $1, category_id = $2, season_spring = $3, season_summer = $4, season_autumn = $5, season_winter = $6,
		purchase_date = $7, purchase_price = $8, status = $9, sold_date = $10, sold_price = $11, wear_count = COALESCE($12, wear_count),
		brand = $13, size = $14, color = $15, color_hex = $16, material = $17, storage_location = $18, purchase_channel = $19,
		care_notes = $20, notes = $21, updated_at = $22, version = version + 1 WHERE id = $23 RETURNING `+garmentColumns,
		append(garmentArgs(input), now, id)...))
	if errors.Is(err, ErrConflict) {
		return Garment{}, fmt.Errorf("%w: %w", ErrInvalidCategory, err)
	}
	if err != nil {
		return Garment{}, err
	}
	return g, tx.Commit()
}

func getGarment(ctx context.Context, q querier, id int64) (Garment, error) {
	return scanGarment(q.QueryRowContext(ctx, "SELECT "+garmentColumns+" FROM garments WHERE id = $1", id))
}

func (s *Store) GarmentDetail(ctx context.Context, id int64) (Garment, []WearLog, error) {
	g, logs, _, _, err := s.GarmentDetailPage(ctx, id, 1, 0)
	return g, logs, err
}

func (s *Store) GarmentDetailPage(ctx context.Context, id int64, page, limit int) (Garment, []WearLog, int, int, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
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
		err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM wear_logs WHERE garment_id = $1", id).Scan(&total)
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
	err := s.db.QueryRowContext(ctx, "DELETE FROM garments WHERE id = $1 RETURNING image_path, thumb_path, cutout_path, cutout_thumb_path", id).
		Scan(&images.ImagePath, &images.ThumbPath, &images.CutoutPath, &images.CutoutThumbPath)
	return images, recordError(err)
}

func (s *Store) SetImages(ctx context.Context, id int64, images Images, now int64) (Garment, Images, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return Garment{}, Images{}, err
	}
	defer tx.Rollback()

	var old Images
	err = tx.QueryRowContext(ctx, "SELECT image_path, thumb_path, cutout_path, cutout_thumb_path FROM garments WHERE id = $1 FOR NO KEY UPDATE", id).
		Scan(&old.ImagePath, &old.ThumbPath, &old.CutoutPath, &old.CutoutThumbPath)
	if err != nil {
		return Garment{}, Images{}, recordError(err)
	}
	g, err := scanGarment(tx.QueryRowContext(ctx, `UPDATE garments
		SET image_path = $1, thumb_path = $2, cutout_status = $3, cutout_path = '', cutout_thumb_path = '',
			cutout_claim_until = 0, updated_at = $4, version = version + 1
		WHERE id = $5 RETURNING `+garmentColumns, images.ImagePath, images.ThumbPath, images.CutoutStatus, now, id))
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
	var expectedSales []byte
	if input.ExpectedSales != nil {
		targets := make(map[int64]bool, len(input.IDs))
		for _, id := range input.IDs {
			targets[id] = true
		}
		for _, sale := range input.ExpectedSales {
			if !targets[sale.ID] {
				return 0, ErrConflict
			}
			delete(targets, sale.ID)
		}
		snapshot, err := json.Marshal(input.ExpectedSales)
		if err != nil {
			return 0, err
		}
		expectedSales = snapshot
	}
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	// Lock targets in ID order so overlapping batches can safely update the same rows.
	var found int
	err = tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM (
		SELECT id FROM garments WHERE id = ANY($1::bigint[]) ORDER BY id FOR NO KEY UPDATE
	) AS targets`, input.IDs).Scan(&found)
	if err != nil {
		return 0, err
	}
	if found != len(input.IDs) {
		return 0, ErrNotFound
	}

	result, err := tx.ExecContext(ctx, `UPDATE garments SET status = $1, updated_at = $2, version = version + 1,
		sold_date = CASE WHEN $1 = 'sold' THEN COALESCE($3, CASE WHEN status = 'sold' THEN sold_date END, $4) END,
		sold_price = CASE WHEN $1 = 'sold' THEN COALESCE($5, CASE WHEN status = 'sold' THEN sold_price END) END
		WHERE id = ANY($6::bigint[])
		  AND ($7::jsonb IS NULL OR COALESCE((
		    SELECT garments.status = 'sold'
		       AND garments.sold_date IS NOT DISTINCT FROM expected.sold_date
		       AND garments.sold_price IS NOT DISTINCT FROM expected.sold_price
		    FROM jsonb_to_recordset($7::jsonb) AS expected(id bigint, sold_date text, sold_price double precision)
		    WHERE expected.id = garments.id LIMIT 1
		  ), garments.status <> 'sold'))`,
		input.Status, now, input.SoldDate, today, input.SoldPrice, input.IDs, expectedSales)
	if err != nil {
		return 0, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return 0, err
	}
	if count != int64(len(input.IDs)) {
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
	TimeZone   string
}

var garmentOrder = map[string]string{
	"purchase_date_desc": "purchase_date DESC",
	"purchase_date_asc":  "NULLIF(purchase_date, '') ASC NULLS LAST",
	"price_desc":         "purchase_price DESC NULLS LAST",
	"price_asc":          "purchase_price ASC NULLS LAST",
	"wear_desc":          "wear_count DESC",
	"cpw_asc": `CASE WHEN purchase_price IS NULL THEN 2 WHEN wear_count <= 0 THEN 1 ELSE 0 END ASC,
		(CASE WHEN status = 'sold' AND sold_price IS NOT NULL THEN GREATEST(0.0, purchase_price - sold_price)
		ELSE purchase_price END) / NULLIF(wear_count, 0) ASC NULLS FIRST`,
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
		conditions = append(conditions, `(strpos(lower(name), lower($1)) > 0 OR strpos(lower(brand), lower($1)) > 0
			OR strpos(lower(color), lower($1)) > 0 OR strpos(lower(storage_location), lower($1)) > 0
			OR strpos(lower(notes), lower($1)) > 0)`)
		args = append(args, f.Query)
	}
	if len(f.Seasons) > 0 {
		var matches []string
		for _, season := range seasons {
			for _, filter := range f.Seasons {
				if filter == season {
					matches = append(matches, "season_"+season+" = TRUE")
					break
				}
			}
		}
		if len(matches) > 0 {
			conditions = append(conditions, "("+strings.Join(matches, " OR ")+")")
		}
	}
	if f.CategoryID != 0 {
		conditions = append(conditions, fmt.Sprintf("category_id = $%d", len(args)+1))
		args = append(args, f.CategoryID)
	}
	if f.Status != "" {
		conditions = append(conditions, fmt.Sprintf("status = $%d", len(args)+1))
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
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		return nil, 0, err
	}
	defer tx.Rollback()

	var total int
	if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM garments"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	if filter.Sort == "purchase_date_desc" {
		zone := filter.TimeZone
		if zone == "" {
			zone = "UTC"
		}
		order = fmt.Sprintf("COALESCE(NULLIF(purchase_date, ''), to_char(to_timestamp(created_at) AT TIME ZONE $%d, 'YYYY-MM-DD')) DESC", len(args)+1)
		args = append(args, zone)
	}
	query := "SELECT " + garmentColumns + " FROM garments" + where + " ORDER BY " + order + ", id DESC"
	if filter.Limit > 0 {
		query += fmt.Sprintf(" LIMIT $%d OFFSET $%d", len(args)+1, len(args)+2)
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
