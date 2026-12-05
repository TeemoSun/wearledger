package database

import "context"

func (s *Store) CutoutSource(ctx context.Context, id int64) (Images, error) {
	var images Images
	err := s.db.QueryRowContext(ctx, `SELECT image_path, cutout_path, cutout_thumb_path
		FROM garments WHERE id = $1`, id).Scan(&images.ImagePath, &images.CutoutPath, &images.CutoutThumbPath)
	return images, recordError(err)
}

func (s *Store) SetCutout(ctx context.Context, id int64, source Images, full, thumb string) (Garment, error) {
	// The source and previously saved result identify the exact version of the photo being edited.
	return scanGarment(s.db.QueryRowContext(ctx, `UPDATE garments
		SET cutout_path = $1, cutout_thumb_path = $2, cutout_status = 'ready'
		WHERE id = $3 AND image_path = $4 AND cutout_path = $5
		RETURNING `+garmentColumns, full, thumb, id, source.ImagePath, source.CutoutPath))
}
