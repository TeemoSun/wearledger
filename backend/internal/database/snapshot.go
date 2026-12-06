package database

import (
	"context"
	"database/sql"
)

type Snapshot struct {
	Categories  []Category
	Garments    []Garment
	Preferences Preferences
}

func (s *Store) Snapshot(ctx context.Context) (Snapshot, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		return Snapshot{}, err
	}
	defer tx.Rollback()

	var snapshot Snapshot
	snapshot.Categories, err = listCategories(ctx, tx)
	if err != nil {
		return Snapshot{}, err
	}
	snapshot.Garments, err = listGarments(ctx, tx, "SELECT "+garmentColumns+" FROM garments ORDER BY id")
	if err != nil {
		return Snapshot{}, err
	}
	snapshot.Preferences, err = preferences(ctx, tx)
	if err != nil {
		return Snapshot{}, err
	}
	return snapshot, tx.Commit()
}
