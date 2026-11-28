package database

import (
	"context"

	sqlite3 "modernc.org/sqlite/lib"
)

type CategoryInput struct {
	Name      string `json:"name"`
	GroupName string `json:"group_name"`
	Icon      string `json:"icon"`
	SortOrder int    `json:"sort_order"`
}

type Category struct {
	ID int64 `json:"id"`
	CategoryInput
	IsBuiltin  bool    `json:"is_builtin"`
	CreatedAt  int64   `json:"created_at"`
	UpdatedAt  int64   `json:"updated_at"`
	Count      int     `json:"count"`
	TotalPrice float64 `json:"total_price"`
}

func scanCategory(row scanner) (Category, error) {
	var category Category
	err := row.Scan(&category.ID, &category.Name, &category.GroupName, &category.Icon,
		&category.SortOrder, &category.IsBuiltin, &category.CreatedAt, &category.UpdatedAt,
		&category.Count, &category.TotalPrice)
	return category, recordError(err)
}

const categoryColumns = "id, name, group_name, icon, sort_order, is_builtin, created_at, updated_at"

func listCategories(ctx context.Context, q querier) ([]Category, error) {
	rows, err := q.QueryContext(ctx, `SELECT `+categoryColumns+`, COALESCE(t.count, 0), COALESCE(t.total_price, 0)
		FROM categories LEFT JOIN (
			SELECT category_id, COUNT(*) AS count, SUM(purchase_price) AS total_price FROM garments GROUP BY category_id
		) t ON t.category_id = categories.id ORDER BY sort_order, id`)
	if err != nil {
		return nil, err
	}
	return collect(rows, scanCategory)
}

func (s *Store) Categories(ctx context.Context) ([]Category, error) {
	return listCategories(ctx, s.db)
}

func (s *Store) CreateCategory(ctx context.Context, input CategoryInput, now int64) (Category, error) {
	category, err := scanCategory(s.db.QueryRowContext(ctx, `INSERT INTO categories (name, group_name, icon, sort_order, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?) RETURNING `+categoryColumns+`, 0, 0`,
		input.Name, input.GroupName, input.Icon, input.SortOrder, now, now))
	if isConstraint(err, sqlite3.SQLITE_CONSTRAINT_UNIQUE) {
		err = ErrConflict
	}
	return category, err
}

func (s *Store) UpdateCategory(ctx context.Context, id int64, input CategoryInput, now int64) (Category, error) {
	category, err := scanCategory(s.db.QueryRowContext(ctx, `UPDATE categories SET name = ?, group_name = ?, icon = ?, sort_order = ?, updated_at = ? WHERE id = ?
		RETURNING `+categoryColumns+`, (SELECT COUNT(*) FROM garments WHERE category_id = categories.id),
		(SELECT COALESCE(SUM(purchase_price), 0) FROM garments WHERE category_id = categories.id)`,
		input.Name, input.GroupName, input.Icon, input.SortOrder, now, id))
	if isConstraint(err, sqlite3.SQLITE_CONSTRAINT_UNIQUE) {
		err = ErrConflict
	}
	return category, err
}

func (s *Store) DeleteCategory(ctx context.Context, id int64) error {
	err := s.db.QueryRowContext(ctx, "DELETE FROM categories WHERE id = ? RETURNING id", id).Scan(&id)
	if isForeignKey(err) {
		return ErrConflict
	}
	return recordError(err)
}

type Preferences struct {
	DefaultView    string `json:"default_view"`
	CurrencySymbol string `json:"currency_symbol"`
	IdleWarnDays   int    `json:"idle_warn_days"`
	UpdatedAt      int64  `json:"updated_at"`
}

func scanPreferences(row scanner) (Preferences, error) {
	var prefs Preferences
	err := row.Scan(&prefs.DefaultView, &prefs.CurrencySymbol, &prefs.IdleWarnDays, &prefs.UpdatedAt)
	return prefs, recordError(err)
}

const preferenceColumns = "default_view, currency_symbol, idle_warn_days, updated_at"

func preferences(ctx context.Context, q querier) (Preferences, error) {
	return scanPreferences(q.QueryRowContext(ctx, "SELECT "+preferenceColumns+" FROM preferences WHERE id = 1"))
}

func (s *Store) Preferences(ctx context.Context) (Preferences, error) {
	return preferences(ctx, s.db)
}

func (s *Store) UpdatePreferences(ctx context.Context, prefs Preferences, now int64) (Preferences, error) {
	return scanPreferences(s.db.QueryRowContext(ctx, `UPDATE preferences SET default_view = ?, currency_symbol = ?, idle_warn_days = ?, updated_at = ?
		WHERE id = 1 RETURNING `+preferenceColumns, prefs.DefaultView, prefs.CurrencySymbol, prefs.IdleWarnDays, now))
}
