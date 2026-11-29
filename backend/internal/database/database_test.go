package database

import (
	"context"
	"database/sql"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/TeemoSun/wearledger/internal/testdb"
)

func openTestStore(t *testing.T, ctx context.Context, databaseURL string) *Store {
	t.Helper()
	store, err := Open(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := store.Close(); err != nil {
			t.Error(err)
		}
	})
	return store
}

func resetTestStore(t *testing.T, ctx context.Context, store *Store) {
	t.Helper()
	if _, err := store.db.ExecContext(ctx, `TRUNCATE users, refresh_tokens, categories, garments,
		wear_logs, preferences, schema_meta RESTART IDENTITY CASCADE`); err != nil {
		t.Fatal(err)
	}
	if err := store.migrate(ctx); err != nil {
		t.Fatal(err)
	}
}

func TestPostgreSQLPool(t *testing.T) {
	ctx := context.Background()
	store := openTestStore(t, ctx, testdb.NewSchema(t))
	if got := store.db.Stats().MaxOpenConnections; got != 25 {
		t.Fatalf("maximum open connections = %d, want 25", got)
	}
	conns := make([]*sql.Conn, 6)
	for i := range conns {
		conn, err := store.db.Conn(ctx)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { conn.Close() })
		conns[i] = conn
	}
	for _, conn := range conns {
		if err := conn.Close(); err != nil {
			t.Fatal(err)
		}
	}
	if stats := store.db.Stats(); stats.OpenConnections != 5 || stats.Idle != 5 || stats.MaxIdleClosed != 1 {
		t.Fatalf("pool did not retain exactly five idle connections: %+v", stats)
	}
}

func TestConcurrentMigrationsAndSeedsPersist(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	databaseURL := testdb.NewSchema(t)
	var group sync.WaitGroup
	start := make(chan struct{})
	for range 4 {
		group.Add(1)
		go func() {
			defer group.Done()
			<-start
			store, err := Open(ctx, databaseURL)
			if err != nil {
				t.Errorf("concurrent open: %v", err)
				return
			}
			if err := store.Close(); err != nil {
				t.Error(err)
			}
		}()
	}
	close(start)
	group.Wait()

	store := openTestStore(t, ctx, databaseURL)
	categories, err := store.Categories(ctx)
	if err != nil || len(categories) != 15 {
		t.Fatalf("categories=%d, err=%v", len(categories), err)
	}
	for i, category := range categories {
		if category.ID != int64(i+1) || category.SortOrder != i+1 || !category.IsBuiltin {
			t.Fatalf("invalid built-in category: %+v", category)
		}
	}
	prefs, err := store.Preferences(ctx)
	if err != nil || prefs.DefaultView != "gallery" || prefs.CurrencySymbol != "¥" || prefs.IdleWarnDays != 90 {
		t.Fatalf("preferences = %+v, err=%v", prefs, err)
	}
	prefs.DefaultView = "table"
	prefs, err = store.UpdatePreferences(ctx, prefs, prefs.UpdatedAt+1)
	if err != nil {
		t.Fatal(err)
	}
	if err := store.DeleteCategory(ctx, categories[0].ID); err != nil {
		t.Fatal(err)
	}
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	store = openTestStore(t, ctx, databaseURL)
	after, err := store.Categories(ctx)
	if err != nil || len(after) != 14 || after[0].ID != categories[1].ID {
		t.Fatalf("seed reran: categories=%v, err=%v", after, err)
	}
	if got, err := store.Preferences(ctx); err != nil || got != prefs {
		t.Fatalf("saved preferences changed after reopening: %+v, err=%v", got, err)
	}

	resetTestStore(t, ctx, store)
	after, err = store.Categories(ctx)
	if err != nil || len(after) != 15 || after[0].ID != 1 {
		t.Fatalf("reset did not restore seeds and identities: categories=%v, err=%v", after, err)
	}
	if got, err := store.Preferences(ctx); err != nil || got.DefaultView != "gallery" {
		t.Fatalf("reset did not restore preferences: %+v, err=%v", got, err)
	}
}

func TestUpgradeRefreshSessionColumn(t *testing.T) {
	ctx := context.Background()
	databaseURL := testdb.NewSchema(t)
	store := openTestStore(t, ctx, databaseURL)
	_, err := store.db.ExecContext(ctx, `
		ALTER TABLE refresh_tokens DROP COLUMN session_id;
		INSERT INTO users (username, password_hash, created_at, updated_at) VALUES ('legacy-user', 'hash', 100, 100);
		INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at)
		VALUES ('legacy', 1, 'hash', 200, 100)`)
	if err != nil {
		t.Fatal(err)
	}
	store = openTestStore(t, ctx, databaseURL)
	var session string
	if err := store.db.QueryRowContext(ctx, "SELECT session_id FROM refresh_tokens WHERE id = 'legacy'").Scan(&session); err != nil || session != "legacy" {
		t.Fatalf("session=%q, err=%v", session, err)
	}
}

func TestPostgreSQLErrorMapping(t *testing.T) {
	ctx := context.Background()
	store := openTestStore(t, ctx, testdb.NewSchema(t))
	categories, err := store.Categories(ctx)
	if err != nil {
		t.Fatal(err)
	}
	category := categories[0]
	now := time.Now().Unix()
	if _, err := store.CreateCategory(ctx, category.CategoryInput, now); !errors.Is(err, ErrConflict) {
		t.Fatalf("duplicate category returned %v, want ErrConflict", err)
	}
	input := GarmentInput{GarmentFields: GarmentFields{
		Name: "夹克", CategoryID: category.ID, Seasons: []string{"autumn"}, PurchaseDate: "2024-10-01", Status: "active",
	}}
	if _, err := store.CreateGarment(ctx, input, now); err != nil {
		t.Fatal(err)
	}
	if err := store.DeleteCategory(ctx, category.ID); !errors.Is(err, ErrConflict) {
		t.Fatalf("deleting a referenced category returned %v, want ErrConflict", err)
	}
	input.CategoryID = 9999
	if _, err := store.CreateGarment(ctx, input, now); !errors.Is(err, ErrConflict) {
		t.Fatalf("garment with missing category returned %v, want ErrConflict", err)
	}
	if err := store.DeleteCategory(ctx, 9999); !errors.Is(err, ErrNotFound) {
		t.Fatalf("deleting a missing category returned %v, want ErrNotFound", err)
	}
}

func TestConcurrentWearIncrements(t *testing.T) {
	ctx := context.Background()
	store := openTestStore(t, ctx, testdb.NewSchema(t))
	categories, err := store.Categories(ctx)
	if err != nil {
		t.Fatal(err)
	}
	start := 3
	g, err := store.CreateGarment(ctx, GarmentInput{
		GarmentFields: GarmentFields{Name: "夹克", CategoryID: categories[0].ID, Seasons: []string{"autumn"},
			PurchaseDate: "2024-10-01", Status: "active"},
		WearCount: &start,
	}, time.Now().Unix())
	if err != nil {
		t.Fatal(err)
	}

	const records = 12
	var group sync.WaitGroup
	ready := make(chan struct{})
	for i := 0; i < records; i++ {
		group.Add(1)
		go func() {
			defer group.Done()
			<-ready
			if _, _, err := store.AddWear(ctx, g.ID, "2024-12-12", "", time.Now().Unix()); err != nil {
				t.Errorf("add wear: %v", err)
			}
		}()
	}
	close(ready)
	group.Wait()
	result, logs, err := store.GarmentDetail(ctx, g.ID)
	if err != nil || result.WearCount != start+records || len(logs) != records {
		t.Fatalf("count=%d logs=%d err=%v", result.WearCount, len(logs), err)
	}
}
