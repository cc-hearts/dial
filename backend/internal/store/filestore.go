package store

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"keyvault/backend/internal/model"
)

type fileState struct {
	Users map[string]*model.User                `json:"users"` // key: userID
	Items map[string]map[string]model.VaultItem `json:"items"` // key: userID -> itemID
}

// FileStore is a zero-dependency local JSON persistence backend for fast local development
// when DATABASE_URL is not configured. Production deployments on Vercel use PostgresStore.
type FileStore struct {
	mu    sync.RWMutex
	path  string
	state fileState
}

func NewFileStore(path string) (*FileStore, error) {
	fs := &FileStore{
		path: path,
		state: fileState{
			Users: make(map[string]*model.User),
			Items: make(map[string]map[string]model.VaultItem),
		},
	}
	if path != "" {
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			return nil, err
		}
		if raw, err := os.ReadFile(path); err == nil && len(raw) > 0 {
			_ = json.Unmarshal(raw, &fs.state)
			if fs.state.Users == nil {
				fs.state.Users = make(map[string]*model.User)
			}
			if fs.state.Items == nil {
				fs.state.Items = make(map[string]map[string]model.VaultItem)
			}
		}
	}
	return fs, nil
}

func (s *FileStore) Mode() string { return "local-file" }
func (s *FileStore) Close()       {}

func (s *FileStore) persistLocked() error {
	if s.path == "" {
		return nil
	}
	data, err := json.MarshalIndent(s.state, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

func (s *FileStore) CreateUser(_ context.Context, user *model.User) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	email := strings.ToLower(strings.TrimSpace(user.Email))
	for _, existing := range s.state.Users {
		if existing.Email == email {
			return ErrUserExists
		}
	}
	cp := *user
	cp.Email = email
	s.state.Users[cp.ID] = &cp
	if s.state.Items[cp.ID] == nil {
		s.state.Items[cp.ID] = make(map[string]model.VaultItem)
	}
	return s.persistLocked()
}

func (s *FileStore) GetUserByEmail(_ context.Context, email string) (*model.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	target := strings.ToLower(strings.TrimSpace(email))
	for _, u := range s.state.Users {
		if u.Email == target {
			cp := *u
			return &cp, nil
		}
	}
	return nil, ErrUserNotFound
}

func (s *FileStore) GetUserByID(_ context.Context, id string) (*model.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	u, ok := s.state.Users[id]
	if !ok {
		return nil, ErrUserNotFound
	}
	cp := *u
	return &cp, nil
}

func (s *FileStore) UpdatePasswordAuth(_ context.Context, userID, authHashStored, saltKDF string, kdfParams model.KDFParams, encDEKPwd string, updatedAt int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	u, ok := s.state.Users[userID]
	if !ok {
		return ErrUserNotFound
	}
	u.AuthHashStored = authHashStored
	u.SaltKDF = saltKDF
	u.KDFParams = kdfParams
	u.EncDEKPwd = encDEKPwd
	u.UpdatedAt = updatedAt
	return s.persistLocked()
}

func (s *FileStore) ListItems(_ context.Context, userID string, since int64) ([]model.VaultItem, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	userItems := s.state.Items[userID]
	out := make([]model.VaultItem, 0, len(userItems))
	for _, it := range userItems {
		if since > 0 {
			if it.UpdatedAt > since {
				out = append(out, it)
			}
		} else if !it.Deleted {
			out = append(out, it)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt > out[j].UpdatedAt })
	return out, nil
}

func (s *FileStore) SyncItems(_ context.Context, userID string, incoming []model.VaultItem) (*SyncResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.state.Items[userID] == nil {
		s.state.Items[userID] = make(map[string]model.VaultItem)
	}
	bucket := s.state.Items[userID]
	now := time.Now().UnixMilli()
	res := &SyncResult{
		Synced:    make([]model.VaultItem, 0, len(incoming)),
		Conflicts: make([]model.VaultItem, 0),
		ServerNow: now,
	}

	for _, in := range incoming {
		existing, ok := bucket[in.ID]
		if !ok {
			next := model.VaultItem{
				ID:         in.ID,
				UserID:     userID,
				Ciphertext: in.Ciphertext,
				Nonce:      in.Nonce,
				Version:    1,
				Deleted:    in.Deleted,
				UpdatedAt:  now,
			}
			bucket[in.ID] = next
			res.Synced = append(res.Synced, next)
			continue
		}
		if in.Version != existing.Version {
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
		bucket[in.ID] = next
		res.Synced = append(res.Synced, next)
	}

	if err := s.persistLocked(); err != nil {
		return nil, err
	}
	return res, nil
}
