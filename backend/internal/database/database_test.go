package database

import (
	"context"
	"database/sql"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

func TestSQLitePragmasAndSeedsPersist(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "测试?#%.db")
	store, err := Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { store.Close() }()
	if store.db.Stats().MaxOpenConnections != 1 {
		t.Fatal("SQLite must use a single connection")
	}
	for pragma, want := range map[string]string{"journal_mode": "wal", "foreign_keys": "1", "busy_timeout": "5000"} {
		var got string
		if err := store.db.QueryRowContext(ctx, "PRAGMA "+pragma).Scan(&got); err != nil || got != want {
			t.Fatalf("%s = %q, %v; want %q", pragma, got, err, want)
		}
	}
	categories, err := store.Categories(ctx)
	if err != nil || len(categories) != 15 {
		t.Fatalf("categories=%d, err=%v", len(categories), err)
	}
	if err := store.DeleteCategory(ctx, categories[0].ID); err != nil {
		t.Fatal(err)
	}
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	store, err = Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	after, err := store.Categories(ctx)
	if err != nil || len(after) != 14 || after[0].ID != categories[1].ID {
		t.Fatalf("seed reran: categories=%v, err=%v", after, err)
	}
}

func TestUpgradeRefreshSessionColumn(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "legacy.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.ExecContext(ctx, `
		CREATE TABLE refresh_tokens (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, token_hash TEXT NOT NULL UNIQUE,
		user_agent TEXT NOT NULL DEFAULT '', ip TEXT NOT NULL DEFAULT '', expires_at INTEGER NOT NULL,
		revoked_at INTEGER, created_at INTEGER NOT NULL);
		INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at)
		VALUES ('legacy', 1, 'hash', 200, 100)`)
	db.Close()
	if err != nil {
		t.Fatal(err)
	}
	store, err := Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	var session string
	if err := store.db.QueryRowContext(ctx, "SELECT session_id FROM refresh_tokens WHERE id = 'legacy'").Scan(&session); err != nil || session != "legacy" {
		t.Fatalf("session=%q, err=%v", session, err)
	}
}

func TestConcurrentWearIncrements(t *testing.T) {
	ctx := context.Background()
	store, err := Open(ctx, filepath.Join(t.TempDir(), "wardrobe.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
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
	for i := 0; i < records; i++ {
		group.Add(1)
		go func() {
			defer group.Done()
			if _, _, err := store.AddWear(ctx, g.ID, "2024-12-12", "", time.Now().Unix()); err != nil {
				t.Errorf("add wear: %v", err)
			}
		}()
	}
	group.Wait()
	result, logs, err := store.GarmentDetail(ctx, g.ID)
	if err != nil || result.WearCount != start+records || len(logs) != records {
		t.Fatalf("count=%d logs=%d err=%v", result.WearCount, len(logs), err)
	}
}
