package database

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"

	"golang.org/x/crypto/bcrypt"
)

type User struct {
	ID           int64  `json:"id"`
	Username     string `json:"username"`
	PasswordHash string `json:"-"`
	TokenVersion int64  `json:"-"`
}

func scanUser(row scanner) (User, error) {
	var user User
	err := row.Scan(&user.ID, &user.Username, &user.PasswordHash, &user.TokenVersion)
	return user, recordError(err)
}

const userColumns = "id, username, password_hash, token_version"

const authWriteLockID int64 = 0x776561726c656468

// Serialize credential changes, refresh rotation and revocation across servers.
func (s *Store) beginAuthWrite(ctx context.Context) (*sql.Tx, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, "SELECT pg_advisory_xact_lock($1)", authWriteLockID); err != nil {
		tx.Rollback()
		return nil, err
	}
	return tx, nil
}

func (s *Store) SyncAdmin(ctx context.Context, username, password, jwtSecret string, now int64) error {
	tx, err := s.beginAuthWrite(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var previousKey string
	err = tx.QueryRowContext(ctx, "SELECT value FROM schema_meta WHERE key = 'jwt_key_fingerprint'").Scan(&previousKey)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	digest := sha256.Sum256([]byte(jwtSecret))
	fingerprint := hex.EncodeToString(digest[:])

	user, err := scanUser(tx.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users ORDER BY id LIMIT 1"))
	if err != nil && !errors.Is(err, ErrNotFound) {
		return err
	}
	hash := user.PasswordHash
	passwordChanged := user.ID == 0 || bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) != nil
	if passwordChanged {
		encoded, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
		if err != nil {
			return fmt.Errorf("hash administrator password: %w", err)
		}
		hash = string(encoded)
	}

	switch {
	case user.ID == 0:
		_, err = tx.ExecContext(ctx, "INSERT INTO users (username, password_hash, created_at, updated_at) VALUES ($1, $2, $3, $4)", username, hash, now, now)
	case user.Username != username || passwordChanged || (previousKey != "" && previousKey != fingerprint):
		_, err = tx.ExecContext(ctx, "UPDATE users SET username = $1, password_hash = $2, token_version = token_version + 1, updated_at = $3 WHERE id = $4", username, hash, now, user.ID)
		if err == nil {
			_, err = tx.ExecContext(ctx, "UPDATE refresh_tokens SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL", now, user.ID)
		}
	}
	if err != nil {
		return err
	}
	if previousKey != fingerprint {
		_, err = tx.ExecContext(ctx, `INSERT INTO schema_meta (key, value) VALUES ('jwt_key_fingerprint', $1)
			ON CONFLICT(key) DO UPDATE SET value = excluded.value`, fingerprint)
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Store) UserByName(ctx context.Context, username string) (User, error) {
	return scanUser(s.db.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE username = $1", username))
}

func (s *Store) SessionUser(ctx context.Context, userID, version int64, sessionID string, now int64) (User, error) {
	return scanUser(s.db.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users
		WHERE id = $1 AND token_version = $2 AND EXISTS (
			SELECT 1 FROM refresh_tokens WHERE user_id = users.id AND session_id = $3 AND revoked_at IS NULL AND expires_at > $4
		)`, userID, version, sessionID, now))
}

type RefreshToken struct {
	ID        string
	SessionID string
	Hash      string
	UserAgent string
	IP        string
	ExpiresAt int64
	CreatedAt int64
}

func (s *Store) CreateSession(ctx context.Context, user User, token RefreshToken) error {
	tx, err := s.beginAuthWrite(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx, "DELETE FROM refresh_tokens WHERE expires_at <= $1", token.CreatedAt); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, `INSERT INTO refresh_tokens (id, session_id, user_id, token_hash, user_agent, ip, expires_at, created_at)
		SELECT $1, $2, id, $3, $4, $5, $6, $7 FROM users WHERE id = $8 AND token_version = $9`,
		token.ID, token.SessionID, token.Hash, token.UserAgent, token.IP, token.ExpiresAt, token.CreatedAt, user.ID, user.TokenVersion)
	if err != nil {
		return recordError(err)
	}
	count, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if count == 0 {
		return ErrNotFound
	}
	return tx.Commit()
}

func (s *Store) RotateRefresh(ctx context.Context, oldHash string, next RefreshToken) (User, string, error) {
	tx, err := s.beginAuthWrite(ctx)
	if err != nil {
		return User{}, "", err
	}
	defer tx.Rollback()

	var userID int64
	var sessionID string
	err = tx.QueryRowContext(ctx, `UPDATE refresh_tokens SET revoked_at = $1
		WHERE token_hash = $2 AND revoked_at IS NULL AND expires_at > $3 RETURNING user_id, session_id`,
		next.CreatedAt, oldHash, next.CreatedAt).Scan(&userID, &sessionID)
	if err != nil {
		return User{}, "", recordError(err)
	}
	user, err := scanUser(tx.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE id = $1", userID))
	if err != nil {
		return User{}, "", err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO refresh_tokens (id, session_id, user_id, token_hash, user_agent, ip, expires_at, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, next.ID, sessionID, user.ID, next.Hash, next.UserAgent, next.IP, next.ExpiresAt, next.CreatedAt)
	if err != nil {
		return User{}, "", recordError(err)
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM refresh_tokens WHERE expires_at <= $1", next.CreatedAt); err != nil {
		return User{}, "", err
	}
	if err := tx.Commit(); err != nil {
		return User{}, "", err
	}
	return user, sessionID, nil
}

func (s *Store) RefreshUser(ctx context.Context, hash string, now int64) (User, string, error) {
	var user User
	var sessionID string
	err := s.db.QueryRowContext(ctx, `SELECT users.id, users.username, users.token_version, refresh_tokens.session_id
		FROM refresh_tokens JOIN users ON users.id = refresh_tokens.user_id
		WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $2`, hash, now).
		Scan(&user.ID, &user.Username, &user.TokenVersion, &sessionID)
	return user, sessionID, recordError(err)
}

func (s *Store) RevokeSession(ctx context.Context, userID int64, sessionID string, now int64) error {
	tx, err := s.beginAuthWrite(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx, "UPDATE refresh_tokens SET revoked_at = $1 WHERE user_id = $2 AND session_id = $3 AND revoked_at IS NULL", now, userID, sessionID); err != nil {
		return err
	}
	return tx.Commit()
}
