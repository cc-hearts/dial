-- KeyVault Zero-Knowledge Cloud Schema (PostgreSQL / Neon / Vercel Postgres)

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
