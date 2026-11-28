package database

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

const schema = `
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    token_version INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL DEFAULT '',
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    user_agent TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    group_name TEXT NOT NULL DEFAULT '上装',
    icon TEXT NOT NULL DEFAULT 'shirt',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS garments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    season_spring INTEGER NOT NULL DEFAULT 0,
    season_summer INTEGER NOT NULL DEFAULT 0,
    season_autumn INTEGER NOT NULL DEFAULT 0,
    season_winter INTEGER NOT NULL DEFAULT 0,
    purchase_date TEXT NOT NULL,
    purchase_price REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    sold_date TEXT,
    sold_price REAL,
    wear_count INTEGER NOT NULL DEFAULT 0,
    last_worn_at TEXT,
    brand TEXT NOT NULL DEFAULT '',
    size TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '',
    color_hex TEXT NOT NULL DEFAULT '',
    material TEXT NOT NULL DEFAULT '',
    storage_location TEXT NOT NULL DEFAULT '',
    purchase_channel TEXT NOT NULL DEFAULT '',
    care_notes TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    image_path TEXT NOT NULL DEFAULT '',
    thumb_path TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS wear_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    garment_id INTEGER NOT NULL REFERENCES garments(id) ON DELETE CASCADE,
    worn_date TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS preferences (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    default_view TEXT NOT NULL DEFAULT 'gallery',
    currency_symbol TEXT NOT NULL DEFAULT '¥',
    idle_warn_days INTEGER NOT NULL DEFAULT 90,
    updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS schema_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS garments_category_idx ON garments(category_id);
CREATE INDEX IF NOT EXISTS wear_logs_garment_date_idx ON wear_logs(garment_id, worn_date DESC, id DESC);
`

var builtins = []struct{ name, group, icon string }{
	{"T恤", "上装", "shirt"}, {"衬衫", "上装", "shirt"}, {"卫衣", "上装", "shirt"},
	{"针织衫/毛衣", "上装", "shirt"}, {"秋衣/保暖内衣", "内搭", "shirt"},
	{"冲锋衣", "外套", "shirt"}, {"羽绒服", "外套", "shirt"}, {"夹克/风衣", "外套", "shirt"},
	{"大衣", "外套", "shirt"}, {"牛仔裤", "下装", "scissors"}, {"休闲裤/运动裤", "下装", "scissors"},
	{"连衣裙/半身裙", "连身", "shirt"}, {"运动装", "运动", "activity"},
	{"鞋履", "鞋履", "footprints"}, {"包袋/配饰", "配饰", "shopping-bag"},
}

func (s *Store) migrate(ctx context.Context) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, schema); err != nil {
		return err
	}
	if err := migrateRefreshSessions(ctx, tx); err != nil {
		return err
	}

	now := time.Now().Unix()
	if _, err := tx.ExecContext(ctx, "INSERT INTO preferences (id, updated_at) VALUES (1, ?) ON CONFLICT(id) DO NOTHING", now); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, "INSERT INTO schema_meta (key, value) VALUES ('builtin_categories_seeded', '1') ON CONFLICT(key) DO NOTHING")
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if count == 1 {
		for i, category := range builtins {
			_, err := tx.ExecContext(ctx, `INSERT INTO categories (name, group_name, icon, sort_order, is_builtin, created_at, updated_at)
				VALUES (?, ?, ?, ?, 1, ?, ?) ON CONFLICT(name) DO NOTHING`, category.name, category.group, category.icon, i+1, now, now)
			if err != nil {
				return fmt.Errorf("seed category %q: %w", category.name, err)
			}
		}
	}
	return tx.Commit()
}

func migrateRefreshSessions(ctx context.Context, tx *sql.Tx) error {
	var exists bool
	err := tx.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM pragma_table_info('refresh_tokens') WHERE name = 'session_id')").Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		if _, err := tx.ExecContext(ctx, "ALTER TABLE refresh_tokens ADD COLUMN session_id TEXT NOT NULL DEFAULT ''"); err != nil {
			return err
		}
	}
	_, err = tx.ExecContext(ctx, `
		UPDATE refresh_tokens SET session_id = id WHERE session_id = '';
		CREATE INDEX IF NOT EXISTS refresh_tokens_session_idx ON refresh_tokens(user_id, session_id, expires_at) WHERE revoked_at IS NULL;
		CREATE INDEX IF NOT EXISTS refresh_tokens_expiry_idx ON refresh_tokens(expires_at);
	`)
	return err
}
