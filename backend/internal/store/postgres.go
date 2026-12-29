package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"dial/backend/internal/model"
)

const schemaSQL = `
CREATE TABLE IF NOT EXISTS users (
    id                 TEXT PRIMARY KEY,
    email              TEXT NOT NULL UNIQUE,
    auth_hash_stored   TEXT NOT NULL,
    recovery_auth_hash TEXT NOT NULL,
    salt_kdf           TEXT NOT NULL,
    salt_recovery      TEXT NOT NULL,
    kdf_params         JSONB NOT NULL,
    enc_dek_pwd        TEXT NOT NULL,
    enc_dek_rec        TEXT NOT NULL,
    created_at         BIGINT NOT NULL,
    updated_at         BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS vault_items (
    id          TEXT NOT NULL,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ciphertext  TEXT NOT NULL,
    nonce       TEXT NOT NULL,
    version     BIGINT NOT NULL DEFAULT 1,
    deleted     BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at  BIGINT NOT NULL,
    PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_vault_items_user_updated
    ON vault_items (user_id, updated_at);
`

type PostgresStore struct {
	pool *pgxpool.Pool
}

func NewPostgresStore(ctx context.Context, databaseURL string) (*PostgresStore, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse DATABASE_URL: %w", err)
	}
	// Keep serverless connection footprint small and avoid prepared-statement errors on Neon/PgBouncer transaction pooling.
	cfg.MaxConns = 4
	cfg.MinConns = 0
	cfg.MaxConnLifetime = 15 * time.Minute
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("connect postgres: %w", err)
	}
	if _, err := pool.Exec(ctx, schemaSQL); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ensure schema: %w", err)
	}
	return &PostgresStore{pool: pool}, nil
}

func (s *PostgresStore) Mode() string { return "postgres" }
func (s *PostgresStore) Close()       { s.pool.Close() }

func marshalKDFParamsJSON(params model.KDFParams) (string, error) {
	raw, err := json.Marshal(params)
	if err != nil {
		return "", err
	}
	return string(raw), nil
}

func (s *PostgresStore) CreateUser(ctx context.Context, user *model.User) error {
	paramsJSON, err := marshalKDFParamsJSON(user.KDFParams)
	if err != nil {
		return err
	}
	_, err = s.pool.Exec(ctx, `
		INSERT INTO users (
			id, email, auth_hash_stored, recovery_auth_hash,
			salt_kdf, salt_recovery, kdf_params, enc_dek_pwd, enc_dek_rec,
			created_at, updated_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
	`,
		user.ID,
		strings.ToLower(strings.TrimSpace(user.Email)),
		user.AuthHashStored,
		user.RecoveryAuthHash,
		user.SaltKDF,
		user.SaltRecovery,
		paramsJSON,
		user.EncDEKPwd,
		user.EncDEKRec,
		user.CreatedAt,
		user.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return ErrUserExists
		}
		return err
	}
	return nil
}

func (s *PostgresStore) GetUserByEmail(ctx context.Context, email string) (*model.User, error) {
	return s.scanUser(s.pool.QueryRow(ctx, `
		SELECT id, email, auth_hash_stored, recovery_auth_hash,
		       salt_kdf, salt_recovery, kdf_params, enc_dek_pwd, enc_dek_rec,
		       created_at, updated_at
		FROM users
		WHERE email = $1
	`, strings.ToLower(strings.TrimSpace(email))))
}

func (s *PostgresStore) GetUserByID(ctx context.Context, id string) (*model.User, error) {
	return s.scanUser(s.pool.QueryRow(ctx, `
		SELECT id, email, auth_hash_stored, recovery_auth_hash,
		       salt_kdf, salt_recovery, kdf_params, enc_dek_pwd, enc_dek_rec,
		       created_at, updated_at
		FROM users
		WHERE id = $1
	`, id))
}

func (s *PostgresStore) scanUser(row pgx.Row) (*model.User, error) {
	var u model.User
	var paramsRaw []byte
	err := row.Scan(
		&u.ID, &u.Email, &u.AuthHashStored, &u.RecoveryAuthHash,
		&u.SaltKDF, &u.SaltRecovery, &paramsRaw, &u.EncDEKPwd, &u.EncDEKRec,
		&u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrUserNotFound
		}
		return nil, err
	}
	if err := json.Unmarshal(paramsRaw, &u.KDFParams); err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *PostgresStore) UpdatePasswordAuth(ctx context.Context, userID, authHashStored, saltKDF string, kdfParams model.KDFParams, encDEKPwd string, updatedAt int64) error {
	paramsJSON, err := marshalKDFParamsJSON(kdfParams)
	if err != nil {
		return err
	}
	tag, err := s.pool.Exec(ctx, `
		UPDATE users
		SET auth_hash_stored = $1,
		    salt_kdf = $2,
		    kdf_params = $3,
		    enc_dek_pwd = $4,
		    updated_at = $5
		WHERE id = $6
	`, authHashStored, saltKDF, paramsJSON, encDEKPwd, updatedAt, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrUserNotFound
	}
	return nil
}

func (s *PostgresStore) ListItems(ctx context.Context, userID string, since int64) ([]model.VaultItem, error) {
	var (
		rows pgx.Rows
		err  error
	)
	if since > 0 {
		rows, err = s.pool.Query(ctx, `
			SELECT id, ciphertext, nonce, version, deleted, updated_at
			FROM vault_items
			WHERE user_id = $1 AND updated_at > $2
			ORDER BY updated_at DESC
		`, userID, since)
	} else {
		rows, err = s.pool.Query(ctx, `
			SELECT id, ciphertext, nonce, version, deleted, updated_at
			FROM vault_items
			WHERE user_id = $1 AND deleted = FALSE
			ORDER BY updated_at DESC
		`, userID)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]model.VaultItem, 0)
	for rows.Next() {
		var it model.VaultItem
		it.UserID = userID
		if err := rows.Scan(&it.ID, &it.Ciphertext, &it.Nonce, &it.Version, &it.Deleted, &it.UpdatedAt); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	return items, rows.Err()
}

func (s *PostgresStore) SyncItems(ctx context.Context, userID string, incoming []model.VaultItem) (*SyncResult, error) {
	now := time.Now().UnixMilli()
	res := &SyncResult{
		Synced:    make([]model.VaultItem, 0, len(incoming)),
		Conflicts: make([]model.VaultItem, 0),
		ServerNow: now,
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	for _, in := range incoming {
		var existing model.VaultItem
		err := tx.QueryRow(ctx, `
			SELECT id, ciphertext, nonce, version, deleted, updated_at
			FROM vault_items
			WHERE user_id = $1 AND id = $2
			FOR UPDATE
		`, userID, in.ID).Scan(
			&existing.ID, &existing.Ciphertext, &existing.Nonce,
			&existing.Version, &existing.Deleted, &existing.UpdatedAt,
		)

		if errors.Is(err, pgx.ErrNoRows) {
			next := model.VaultItem{
				ID:         in.ID,
				UserID:     userID,
				Ciphertext: in.Ciphertext,
				Nonce:      in.Nonce,
				Version:    1,
				Deleted:    in.Deleted,
				UpdatedAt:  now,
			}
			_, err = tx.Exec(ctx, `
				INSERT INTO vault_items (id, user_id, ciphertext, nonce, version, deleted, updated_at)
				VALUES ($1,$2,$3,$4,$5,$6,$7)
			`, next.ID, userID, next.Ciphertext, next.Nonce, next.Version, next.Deleted, next.UpdatedAt)
			if err != nil {
				return nil, err
			}
			res.Synced = append(res.Synced, next)
			continue
		}
		if err != nil {
			return nil, err
		}

		// Optimistic concurrency check: client must base edits on the latest version.
		if in.Version != existing.Version {
			existing.UserID = userID
			res.Conflicts = append(res.Conflicts, existing)
			continue
		}

		next := model.VaultItem{
			ID:         in.ID,
			UserID:     userID,
			Ciphertext: in.Ciphertext,
			Nonce:      in.Nonce,
			Version:    existing.Version + 1,
			Deleted:    in.Deleted,
			UpdatedAt:  now,
		}
		_, err = tx.Exec(ctx, `
			UPDATE vault_items
			SET ciphertext = $1, nonce = $2, version = $3, deleted = $4, updated_at = $5
			WHERE user_id = $6 AND id = $7
		`, next.Ciphertext, next.Nonce, next.Version, next.Deleted, next.UpdatedAt, userID, next.ID)
		if err != nil {
			return nil, err
		}
		res.Synced = append(res.Synced, next)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return res, nil
}
