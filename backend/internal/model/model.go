package model

// KDFParams stores the Argon2id parameters used by the client to derive keys.
type KDFParams struct {
	Algorithm   string `json:"algorithm"`
	MemoryKiB   uint32 `json:"memoryKiB"`
	Iterations  uint32 `json:"iterations"`
	Parallelism uint8  `json:"parallelism"`
}

// User holds zero-knowledge authentication hashes and wrapped Data Encryption Keys (DEK).
// The server NEVER receives plaintext passwords, mnemonic phrases, or raw DEKs.
type User struct {
	ID               string    `json:"id"`
	Email            string    `json:"email"`
	AuthHashStored   string    `json:"-"`
	RecoveryAuthHash string    `json:"-"`
	SaltKDF          string    `json:"saltKdf"`
	SaltRecovery     string    `json:"saltRecovery"`
	KDFParams        KDFParams `json:"kdfParams"`
	EncDEKPwd        string    `json:"encDekPwd"`
	EncDEKRec        string    `json:"encDekRec"`
	CreatedAt        int64     `json:"createdAt"`
	UpdatedAt        int64     `json:"updatedAt"`
}

// VaultItem is an opaque client-encrypted vault record (password + optional TOTP metadata).
type VaultItem struct {
	ID         string `json:"id"`
	UserID     string `json:"-"`
	Ciphertext string `json:"ciphertext"`
	Nonce      string `json:"nonce"`
	Version    int64  `json:"version"`
	Deleted    bool   `json:"deleted"`
	UpdatedAt  int64  `json:"updatedAt"`
}
