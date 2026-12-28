package store

import (
	"context"
	"errors"

	"keyvault/backend/internal/model"
)

var (
	ErrUserExists   = errors.New("user already exists")
	ErrUserNotFound = errors.New("user not found")
)

type SyncResult struct {
	Synced    []model.VaultItem `json:"synced"`
	Conflicts []model.VaultItem `json:"conflicts"`
	ServerNow int64             `json:"serverNow"`
}

type Store interface {
	Mode() string
	Close()
	CreateUser(ctx context.Context, user *model.User) error
	GetUserByEmail(ctx context.Context, email string) (*model.User, error)
	GetUserByID(ctx context.Context, id string) (*model.User, error)
	UpdatePasswordAuth(ctx context.Context, userID, authHashStored, saltKDF string, kdfParams model.KDFParams, encDEKPwd string, updatedAt int64) error
	ListItems(ctx context.Context, userID string, since int64) ([]model.VaultItem, error)
	SyncItems(ctx context.Context, userID string, incoming []model.VaultItem) (*SyncResult, error)
}
