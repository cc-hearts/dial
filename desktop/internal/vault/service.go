package vault

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"dial/desktop/internal/crypto"
	"dial/desktop/internal/syncclient"
	"dial/desktop/internal/totp"
)

const defaultServerURL = "http://127.0.0.1:8787"

// VaultState is returned to the desktop UI to render connection and lock status.
type VaultState struct {
	Unlocked      bool   `json:"unlocked"`
	Email         string `json:"email"`
	ServerURL     string `json:"serverUrl"`
	BackendOnline bool   `json:"backendOnline"`
	BackendStore  string `json:"backendStore"`
	ItemCount     int    `json:"itemCount"`
	LastSyncedAt  int64  `json:"lastSyncedAt"`
	OfflineCached bool   `json:"offlineCached"`
}

type MnemonicPreview struct {
	Phrase string   `json:"phrase"`
	Words  []string `json:"words"`
}

type RegisterInput struct {
	Email          string `json:"email"`
	MasterPassword string `json:"masterPassword"`
	Mnemonic       string `json:"mnemonic"`
}

type LoginInput struct {
	Email          string `json:"email"`
	MasterPassword string `json:"masterPassword"`
}

type RecoverInput struct {
	Email             string `json:"email"`
	Mnemonic          string `json:"mnemonic"`
	NewMasterPassword string `json:"newMasterPassword"`
}

type ChangePasswordInput struct {
	CurrentMasterPassword string `json:"currentMasterPassword"`
	NewMasterPassword     string `json:"newMasterPassword"`
}

// ItemPayload is the plaintext JSON structure encrypted inside AES-256-GCM.
type ItemPayload struct {
	Title     string       `json:"title"`
	URL       string       `json:"url"`
	Username  string       `json:"username"`
	Password  string       `json:"password"`
	TOTP      *totp.Config `json:"totp,omitempty"`
	Notes     string       `json:"notes"`
	Tags      []string     `json:"tags"`
	Favorite  bool         `json:"favorite"`
	CreatedAt int64        `json:"createdAt"`
}

// VaultItemView is the decrypted entry returned to the desktop UI when unlocked.
type VaultItemView struct {
	ID            string   `json:"id"`
	Version       int64    `json:"version"`
	UpdatedAt     int64    `json:"updatedAt"`
	Title         string   `json:"title"`
	URL           string   `json:"url"`
	Username      string   `json:"username"`
	Password      string   `json:"password"`
	TOTPSecret    string   `json:"totpSecret"`
	TOTPDigits    int      `json:"totpDigits"`
	TOTPPeriod    int      `json:"totpPeriod"`
	TOTPAlgorithm string   `json:"totpAlgorithm"`
	HasTOTP       bool     `json:"hasTotp"`
	TOTPCode      string   `json:"totpCode"`
	TOTPRemaining int      `json:"totpRemaining"`
	Notes         string   `json:"notes"`
	Tags          []string `json:"tags"`
	Favorite      bool     `json:"favorite"`
}

type SaveItemInput struct {
	ID            string   `json:"id"`
	Title         string   `json:"title"`
	URL           string   `json:"url"`
	Username      string   `json:"username"`
	Password      string   `json:"password"`
	TOTPSecret    string   `json:"totpSecret"`
	TOTPDigits    int      `json:"totpDigits"`
	TOTPPeriod    int      `json:"totpPeriod"`
	TOTPAlgorithm string   `json:"totpAlgorithm"`
	Notes         string   `json:"notes"`
	Tags          []string `json:"tags"`
	Favorite      bool     `json:"favorite"`
}

type LiveTOTP struct {
	Code      string `json:"code"`
	Remaining int    `json:"remaining"`
	Period    int    `json:"period"`
}

type PasswordOptions struct {
	Length  int  `json:"length"`
	Upper   bool `json:"upper"`
	Lower   bool `json:"lower"`
	Digits  bool `json:"digits"`
	Symbols bool `json:"symbols"`
}

type localCache struct {
	ServerURL    string                 `json:"serverUrl"`
	UserID       string                 `json:"userId"`
	Email        string                 `json:"email"`
	SaltKDF      string                 `json:"saltKdf"`
	SaltRecovery string                 `json:"saltRecovery"`
	KDFParams    crypto.KDFParams       `json:"kdfParams"`
	EncDEKPwd    string                 `json:"encDekPwd"`
	LastSyncedAt int64                  `json:"lastSyncedAt"`
	Items        []syncclient.CloudItem `json:"items"`
}

type decryptedEntry struct {
	ID        string
	Version   int64
	UpdatedAt int64
	Payload   ItemPayload
}

// Service is bound to MyGo and exposes zero-knowledge vault operations to the desktop UI.
type Service struct {
	mu            sync.RWMutex
	client        *syncclient.Client
	cachePath     string
	cache         localCache
	token         string
	dek           []byte
	items         map[string]decryptedEntry
	backendOnline bool
	backendStore  string
}

func NewService() *Service {
	cfgDir, err := os.UserConfigDir()
	if err != nil {
		cfgDir = "."
	}
	return newServiceWithCachePath(filepath.Join(cfgDir, "Dial", "cache.json"))
}

func newServiceWithCachePath(cachePath string) *Service {
	s := &Service{
		cachePath: cachePath,
		items:     make(map[string]decryptedEntry),
		cache: localCache{
			ServerURL: defaultServerURL,
		},
	}
	s.loadCache()
	if s.cache.ServerURL == "" {
		s.cache.ServerURL = defaultServerURL
	}
	s.client = syncclient.New(s.cache.ServerURL)
	return s
}

func (s *Service) loadCache() {
	raw, err := os.ReadFile(s.cachePath)
	if err != nil || len(raw) == 0 {
		return
	}
	_ = json.Unmarshal(raw, &s.cache)
}

func (s *Service) saveCacheLocked() {
	_ = os.MkdirAll(filepath.Dir(s.cachePath), 0o700)
	raw, err := json.MarshalIndent(s.cache, "", "  ")
	if err != nil {
		return
	}
	tmp := s.cachePath + ".tmp"
	if os.WriteFile(tmp, raw, 0o600) == nil {
		_ = os.Rename(tmp, s.cachePath)
	}
}

func (s *Service) stateLocked() VaultState {
	return VaultState{
		Unlocked:      len(s.dek) == 32,
		Email:         s.cache.Email,
		ServerURL:     s.cache.ServerURL,
		BackendOnline: s.backendOnline,
		BackendStore:  s.backendStore,
		ItemCount:     len(s.items),
		LastSyncedAt:  s.cache.LastSyncedAt,
		OfflineCached: s.cache.EncDEKPwd != "",
	}
}

// GetState returns the current vault lock state, account metadata, and cloud health.
func (s *Service) GetState() VaultState {
	s.mu.RLock()
	serverURL := s.cache.ServerURL
	s.mu.RUnlock()

	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	health, err := s.client.Health(ctx)

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cache.ServerURL == serverURL {
		s.backendOnline = err == nil && health != nil && health.Status == "ok"
		s.backendStore = ""
		if s.backendOnline {
			s.backendStore = health.Store
		}
	}
	return s.stateLocked()
}

// SetServerURL updates the cloud backend endpoint (local Go server or Vercel deployment URL).
func (s *Service) SetServerURL(rawURL string) (VaultState, error) {
	cleaned := strings.TrimRight(strings.TrimSpace(rawURL), "/")
	if cleaned == "" {
		cleaned = defaultServerURL
	}
	if !strings.HasPrefix(cleaned, "http://") && !strings.HasPrefix(cleaned, "https://") {
		return VaultState{}, errors.New("server URL must start with http:// or https://")
	}
	s.mu.Lock()
	if s.cache.ServerURL != cleaned {
		s.backendOnline = false
		s.backendStore = ""
	}
	s.cache.ServerURL = cleaned
	s.client.SetBaseURL(cleaned)
	s.saveCacheLocked()
	s.mu.Unlock()
	return s.GetState(), nil
}

// GenerateMnemonic produces a fresh 12-word BIP-39 recovery key for registration.
func (s *Service) GenerateMnemonic() (MnemonicPreview, error) {
	phrase, err := crypto.GenerateMnemonic12()
	if err != nil {
		return MnemonicPreview{}, err
	}
	return MnemonicPreview{
		Phrase: phrase,
		Words:  strings.Fields(phrase),
	}, nil
}

// Register creates a zero-knowledge account using Master Password + 12-word BIP-39 Recovery Key.
func (s *Service) Register(input RegisterInput) (VaultState, error) {
	email := strings.ToLower(strings.TrimSpace(input.Email))
	if email == "" || !strings.Contains(email, "@") {
		return VaultState{}, errors.New("please enter a valid email address")
	}
	if len(input.MasterPassword) < 8 {
		return VaultState{}, errors.New("master password must be at least 8 characters")
	}
	normalizedMnemonic := crypto.NormalizeMnemonic(input.Mnemonic)
	if !crypto.ValidateMnemonic(normalizedMnemonic) {
		return VaultState{}, errors.New("invalid 12-word BIP-39 recovery phrase")
	}

	saltKDF, err := crypto.RandomBase64(16)
	if err != nil {
		return VaultState{}, err
	}
	saltRec, err := crypto.RandomBase64(16)
	if err != nil {
		return VaultState{}, err
	}
	params := crypto.DefaultKDFParams()

	dek, err := crypto.GenerateDEK()
	if err != nil {
		return VaultState{}, err
	}
	pwdKeys, err := crypto.DerivePasswordKeys(input.MasterPassword, saltKDF, params)
	if err != nil {
		crypto.ZeroBytes(dek)
		return VaultState{}, err
	}
	defer crypto.ZeroBytes(pwdKeys.KEKPwd)

	recKeys, err := crypto.DeriveRecoveryKeys(normalizedMnemonic, saltRec)
	if err != nil {
		crypto.ZeroBytes(dek)
		return VaultState{}, err
	}
	defer crypto.ZeroBytes(recKeys.KEKRec)

	encDEKPwd, err := crypto.WrapDEK(dek, pwdKeys.KEKPwd)
	if err != nil {
		crypto.ZeroBytes(dek)
		return VaultState{}, err
	}
	encDEKRec, err := crypto.WrapDEK(dek, recKeys.KEKRec)
	if err != nil {
		crypto.ZeroBytes(dek)
		return VaultState{}, err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	resp, err := s.client.Register(ctx, syncclient.RegisterReq{
		Email:            email,
		AuthHash:         pwdKeys.AuthHash,
		RecoveryAuthHash: recKeys.RecoveryAuthHash,
		SaltKDF:          saltKDF,
		SaltRecovery:     saltRec,
		KDFParams:        params,
		EncDEKPwd:        encDEKPwd,
		EncDEKRec:        encDEKRec,
	})
	if err != nil {
		crypto.ZeroBytes(dek)
		return VaultState{}, err
	}

	s.mu.Lock()
	s.zeroMemoryLocked()
	s.dek = dek
	s.token = resp.Token
	s.cache.UserID = resp.UserID
	s.cache.Email = resp.Email
	s.cache.SaltKDF = resp.SaltKDF
	s.cache.SaltRecovery = resp.SaltRecovery
	s.cache.KDFParams = resp.KDFParams
	s.cache.EncDEKPwd = resp.EncDEKPwd
	s.cache.LastSyncedAt = time.Now().UnixMilli()
	s.cache.Items = nil
	s.items = make(map[string]decryptedEntry)
	s.saveCacheLocked()
	s.mu.Unlock()

	return s.GetState(), nil
}

// Login authenticates with the cloud server (or falls back to cached offline unlock) and unwraps DEK locally.
func (s *Service) Login(input LoginInput) (VaultState, error) {
	email := strings.ToLower(strings.TrimSpace(input.Email))
	if email == "" || input.MasterPassword == "" {
		return VaultState{}, errors.New("email and master password are required")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	pre, err := s.client.Prelogin(ctx, email)
	if err != nil {
		// Try offline unlock if local encrypted cache matches this email.
		if offlineErr := s.tryOfflineUnlock(email, input.MasterPassword); offlineErr == nil {
			return s.GetState(), nil
		}
		return VaultState{}, err
	}

	pwdKeys, err := crypto.DerivePasswordKeys(input.MasterPassword, pre.SaltKDF, pre.KDFParams)
	if err != nil {
		return VaultState{}, err
	}
	defer crypto.ZeroBytes(pwdKeys.KEKPwd)

	authResp, err := s.client.Login(ctx, email, pwdKeys.AuthHash)
	if err != nil {
		return VaultState{}, err
	}

	dek, err := crypto.UnwrapDEK(authResp.EncDEKPwd, pwdKeys.KEKPwd)
	if err != nil {
		return VaultState{}, err
	}

	s.mu.Lock()
	s.zeroMemoryLocked()
	s.dek = dek
	s.token = authResp.Token
	s.cache.UserID = authResp.UserID
	s.cache.Email = authResp.Email
	s.cache.SaltKDF = authResp.SaltKDF
	s.cache.SaltRecovery = authResp.SaltRecovery
	s.cache.KDFParams = authResp.KDFParams
	s.cache.EncDEKPwd = authResp.EncDEKPwd
	s.saveCacheLocked()
	s.mu.Unlock()

	return s.SyncNow()
}

func (s *Service) tryOfflineUnlock(email, masterPassword string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cache.Email != email || s.cache.EncDEKPwd == "" || s.cache.SaltKDF == "" {
		return errors.New("no offline cache")
	}
	pwdKeys, err := crypto.DerivePasswordKeys(masterPassword, s.cache.SaltKDF, s.cache.KDFParams)
	if err != nil {
		return err
	}
	defer crypto.ZeroBytes(pwdKeys.KEKPwd)

	dek, err := crypto.UnwrapDEK(s.cache.EncDEKPwd, pwdKeys.KEKPwd)
	if err != nil {
		return err
	}
	s.zeroMemoryLocked()
	s.dek = dek
	s.decryptCacheItemsLocked()
	return nil
}

// Recover unwraps the existing DEK using the 12-word Web3 mnemonic and re-wraps it under a new master password.
func (s *Service) Recover(input RecoverInput) (VaultState, error) {
	email := strings.ToLower(strings.TrimSpace(input.Email))
	if email == "" {
		return VaultState{}, errors.New("email is required")
	}
	if len(input.NewMasterPassword) < 8 {
		return VaultState{}, errors.New("new master password must be at least 8 characters")
	}
	normalized := crypto.NormalizeMnemonic(input.Mnemonic)
	if !crypto.ValidateMnemonic(normalized) {
		return VaultState{}, errors.New("invalid 12-word recovery phrase")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()

	initResp, err := s.client.RecoverInit(ctx, email)
	if err != nil {
		return VaultState{}, err
	}

	recKeys, err := crypto.DeriveRecoveryKeys(normalized, initResp.SaltRecovery)
	if err != nil {
		return VaultState{}, err
	}
	defer crypto.ZeroBytes(recKeys.KEKRec)

	dek, err := crypto.UnwrapDEK(initResp.EncDEKRec, recKeys.KEKRec)
	if err != nil {
		return VaultState{}, errors.New("recovery phrase does not match this vault")
	}

	newSaltKDF, err := crypto.RandomBase64(16)
	if err != nil {
		crypto.ZeroBytes(dek)
		return VaultState{}, err
	}
	newParams := crypto.DefaultKDFParams()
	newPwdKeys, err := crypto.DerivePasswordKeys(input.NewMasterPassword, newSaltKDF, newParams)
	if err != nil {
		crypto.ZeroBytes(dek)
		return VaultState{}, err
	}
	defer crypto.ZeroBytes(newPwdKeys.KEKPwd)

	newEncDEKPwd, err := crypto.WrapDEK(dek, newPwdKeys.KEKPwd)
	if err != nil {
		crypto.ZeroBytes(dek)
		return VaultState{}, err
	}

	authResp, err := s.client.RecoverComplete(ctx, syncclient.RecoverCompleteReq{
		Email:            email,
		RecoveryAuthHash: recKeys.RecoveryAuthHash,
		NewAuthHash:      newPwdKeys.AuthHash,
		NewSaltKDF:       newSaltKDF,
		NewKDFParams:     newParams,
		NewEncDEKPwd:     newEncDEKPwd,
	})
	if err != nil {
		crypto.ZeroBytes(dek)
		return VaultState{}, err
	}

	s.mu.Lock()
	s.zeroMemoryLocked()
	s.dek = dek
	s.token = authResp.Token
	s.cache.UserID = authResp.UserID
	s.cache.Email = authResp.Email
	s.cache.SaltKDF = authResp.SaltKDF
	s.cache.SaltRecovery = authResp.SaltRecovery
	s.cache.KDFParams = authResp.KDFParams
	s.cache.EncDEKPwd = authResp.EncDEKPwd
	s.saveCacheLocked()
	s.mu.Unlock()

	return s.SyncNow()
}

// ChangeMasterPassword re-wraps DEK under a new master password without re-encrypting vault entries.
func (s *Service) ChangeMasterPassword(input ChangePasswordInput) error {
	if len(input.NewMasterPassword) < 8 {
		return errors.New("new master password must be at least 8 characters")
	}
	s.mu.RLock()
	if len(s.dek) != 32 || s.token == "" {
		s.mu.RUnlock()
		return errors.New("vault must be unlocked and connected to change master password")
	}
	saltOld := s.cache.SaltKDF
	paramsOld := s.cache.KDFParams
	dekCopy := append([]byte(nil), s.dek...)
	token := s.token
	s.mu.RUnlock()
	defer crypto.ZeroBytes(dekCopy)

	curKeys, err := crypto.DerivePasswordKeys(input.CurrentMasterPassword, saltOld, paramsOld)
	if err != nil {
		return err
	}
	defer crypto.ZeroBytes(curKeys.KEKPwd)

	newSalt, err := crypto.RandomBase64(16)
	if err != nil {
		return err
	}
	newParams := crypto.DefaultKDFParams()
	newKeys, err := crypto.DerivePasswordKeys(input.NewMasterPassword, newSalt, newParams)
	if err != nil {
		return err
	}
	defer crypto.ZeroBytes(newKeys.KEKPwd)

	newEncDEK, err := crypto.WrapDEK(dekCopy, newKeys.KEKPwd)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := s.client.ChangePassword(ctx, token, syncclient.ChangePasswordReq{
		CurrentAuthHash: curKeys.AuthHash,
		NewAuthHash:     newKeys.AuthHash,
		NewSaltKDF:      newSalt,
		NewKDFParams:    newParams,
		NewEncDEKPwd:    newEncDEK,
	}); err != nil {
		return err
	}

	s.mu.Lock()
	s.cache.SaltKDF = newSalt
	s.cache.KDFParams = newParams
	s.cache.EncDEKPwd = newEncDEK
	s.saveCacheLocked()
	s.mu.Unlock()
	return nil
}

// Lock zeroes the DEK and decrypted entries from RAM while preserving cached email/server settings.
func (s *Service) Lock() VaultState {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.zeroMemoryLocked()
	return s.stateLocked()
}

// Logout locks the vault and drops the active session token.
func (s *Service) Logout() VaultState {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.zeroMemoryLocked()
	s.token = ""
	return s.stateLocked()
}

func (s *Service) zeroMemoryLocked() {
	if len(s.dek) > 0 {
		crypto.ZeroBytes(s.dek)
		s.dek = nil
	}
	s.items = make(map[string]decryptedEntry)
}

// SyncNow pulls all encrypted vault items from the cloud backend and decrypts them locally.
func (s *Service) SyncNow() (VaultState, error) {
	s.mu.RLock()
	if len(s.dek) != 32 {
		s.mu.RUnlock()
		return VaultState{}, errors.New("vault is locked")
	}
	token := s.token
	s.mu.RUnlock()
	if token == "" {
		return VaultState{}, errors.New("offline mode: sign in online to sync with cloud")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	resp, err := s.client.ListItems(ctx, token, 0)
	if err != nil {
		return VaultState{}, err
	}

	s.mu.Lock()
	s.cache.Items = resp.Items
	s.cache.LastSyncedAt = resp.ServerNow
	s.decryptCacheItemsLocked()
	s.saveCacheLocked()
	s.mu.Unlock()

	return s.GetState(), nil
}

func (s *Service) decryptCacheItemsLocked() {
	s.items = make(map[string]decryptedEntry)
	if len(s.dek) != 32 {
		return
	}
	for _, ci := range s.cache.Items {
		if ci.Deleted {
			continue
		}
		plain, err := crypto.DecryptItem(s.dek, s.cache.UserID, ci.ID, ci.Ciphertext, ci.Nonce)
		if err != nil {
			continue
		}
		var payload ItemPayload
		if err := json.Unmarshal(plain, &payload); err != nil {
			continue
		}
		s.items[ci.ID] = decryptedEntry{
			ID:        ci.ID,
			Version:   ci.Version,
			UpdatedAt: ci.UpdatedAt,
			Payload:   payload,
		}
	}
}

// ListItems returns all decrypted items matching query and filter ("all", "totp", "favorite").
func (s *Service) ListItems(query, filter string) ([]VaultItemView, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if len(s.dek) != 32 {
		return nil, errors.New("vault is locked")
	}

	q := strings.ToLower(strings.TrimSpace(query))
	now := time.Now()
	out := make([]VaultItemView, 0, len(s.items))
	for _, e := range s.items {
		p := e.Payload
		hasTOTP := p.TOTP != nil && strings.TrimSpace(p.TOTP.Secret) != ""
		if filter == "totp" && !hasTOTP {
			continue
		}
		if filter == "favorite" && !p.Favorite {
			continue
		}
		if q != "" {
			matched := strings.Contains(strings.ToLower(p.Title), q) ||
				strings.Contains(strings.ToLower(p.Username), q) ||
				strings.Contains(strings.ToLower(p.URL), q) ||
				strings.Contains(strings.ToLower(p.Notes), q)
			if !matched {
				for _, tg := range p.Tags {
					if strings.Contains(strings.ToLower(tg), q) {
						matched = true
						break
					}
				}
			}
			if !matched {
				continue
			}
		}

		view := toItemView(e, now)
		out = append(out, view)
	}

	sort.Slice(out, func(i, j int) bool {
		if out[i].Favorite != out[j].Favorite {
			return out[i].Favorite
		}
		return out[i].UpdatedAt > out[j].UpdatedAt
	})
	return out, nil
}

// GetLiveTOTPs recomputes all active 2FA TOTP codes and remaining seconds.
func (s *Service) GetLiveTOTPs() (map[string]LiveTOTP, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if len(s.dek) != 32 {
		return nil, errors.New("vault is locked")
	}
	now := time.Now()
	out := make(map[string]LiveTOTP)
	for id, e := range s.items {
		if e.Payload.TOTP == nil || strings.TrimSpace(e.Payload.TOTP.Secret) == "" {
			continue
		}
		code, err := totp.Generate(*e.Payload.TOTP, now)
		if err != nil {
			continue
		}
		out[id] = LiveTOTP{
			Code:      code.Code,
			Remaining: code.Remaining,
			Period:    code.Period,
		}
	}
	return out, nil
}

// SaveItem encrypts a new or edited password + TOTP entry locally and syncs ciphertext to cloud.
func (s *Service) SaveItem(input SaveItemInput) (VaultItemView, error) {
	if strings.TrimSpace(input.Title) == "" {
		return VaultItemView{}, errors.New("title is required")
	}

	var totpCfg *totp.Config
	if secret := totp.NormalizeSecret(input.TOTPSecret); secret != "" {
		digits := input.TOTPDigits
		if digits != 6 && digits != 8 {
			digits = 6
		}
		period := input.TOTPPeriod
		if period <= 0 {
			period = 30
		}
		algo := strings.ToUpper(strings.TrimSpace(input.TOTPAlgorithm))
		if algo == "" {
			algo = "SHA1"
		}
		cfg := totp.Config{
			Secret:    secret,
			Digits:    digits,
			Period:    period,
			Algorithm: algo,
		}
		if _, err := totp.Generate(cfg, time.Now()); err != nil {
			return VaultItemView{}, fmt.Errorf("invalid TOTP secret: %w", err)
		}
		totpCfg = &cfg
	}

	s.mu.RLock()
	if len(s.dek) != 32 {
		s.mu.RUnlock()
		return VaultItemView{}, errors.New("vault is locked")
	}
	dekCopy := append([]byte(nil), s.dek...)
	userID := s.cache.UserID
	token := s.token
	itemID := strings.TrimSpace(input.ID)
	var baseVersion int64
	createdAt := time.Now().UnixMilli()
	if itemID != "" {
		if existing, ok := s.items[itemID]; ok {
			baseVersion = existing.Version
			if existing.Payload.CreatedAt > 0 {
				createdAt = existing.Payload.CreatedAt
			}
		}
	} else {
		itemID = newUUID()
	}
	s.mu.RUnlock()
	defer crypto.ZeroBytes(dekCopy)

	cleanTags := make([]string, 0, len(input.Tags))
	for _, t := range input.Tags {
		t = strings.TrimSpace(t)
		if t != "" {
			cleanTags = append(cleanTags, t)
		}
	}

	payload := ItemPayload{
		Title:     strings.TrimSpace(input.Title),
		URL:       strings.TrimSpace(input.URL),
		Username:  strings.TrimSpace(input.Username),
		Password:  input.Password,
		TOTP:      totpCfg,
		Notes:     input.Notes,
		Tags:      cleanTags,
		Favorite:  input.Favorite,
		CreatedAt: createdAt,
	}
	plainJSON, err := json.Marshal(payload)
	if err != nil {
		return VaultItemView{}, err
	}
	ct, nonce, err := crypto.EncryptItem(dekCopy, userID, itemID, plainJSON)
	if err != nil {
		return VaultItemView{}, err
	}

	cloudItem := syncclient.CloudItem{
		ID:         itemID,
		Ciphertext: ct,
		Nonce:      nonce,
		Version:    baseVersion,
		Deleted:    false,
		UpdatedAt:  time.Now().UnixMilli(),
	}

	if token != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		syncResp, err := s.client.SyncItems(ctx, token, []syncclient.CloudItem{cloudItem})
		if err != nil {
			return VaultItemView{}, err
		}
		if len(syncResp.Conflicts) > 0 {
			return VaultItemView{}, errors.New("sync conflict detected: please sync first and retry")
		}
		if len(syncResp.Synced) > 0 {
			cloudItem = syncResp.Synced[0]
		}
	} else {
		cloudItem.Version = baseVersion + 1
	}

	entry := decryptedEntry{
		ID:        cloudItem.ID,
		Version:   cloudItem.Version,
		UpdatedAt: cloudItem.UpdatedAt,
		Payload:   payload,
	}

	s.mu.Lock()
	s.items[entry.ID] = entry
	s.upsertCacheItemLocked(cloudItem)
	s.cache.LastSyncedAt = cloudItem.UpdatedAt
	s.saveCacheLocked()
	s.mu.Unlock()

	return toItemView(entry, time.Now()), nil
}

// DeleteItem marks an item deleted and syncs the tombstone to cloud.
func (s *Service) DeleteItem(id string) error {
	s.mu.RLock()
	if len(s.dek) != 32 {
		s.mu.RUnlock()
		return errors.New("vault is locked")
	}
	existing, ok := s.items[id]
	token := s.token
	s.mu.RUnlock()
	if !ok {
		return errors.New("item not found")
	}

	tombstone := syncclient.CloudItem{
		ID:        id,
		Version:   existing.Version,
		Deleted:   true,
		UpdatedAt: time.Now().UnixMilli(),
	}
	if token != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if _, err := s.client.SyncItems(ctx, token, []syncclient.CloudItem{tombstone}); err != nil {
			return err
		}
	}

	s.mu.Lock()
	delete(s.items, id)
	s.removeCacheItemLocked(id)
	s.cache.LastSyncedAt = time.Now().UnixMilli()
	s.saveCacheLocked()
	s.mu.Unlock()
	return nil
}

// GeneratePassword generates a strong random password with crypto/rand.
func (s *Service) GeneratePassword(opts PasswordOptions) (string, error) {
	return crypto.GeneratePassword(opts.Length, opts.Upper, opts.Lower, opts.Digits, opts.Symbols)
}

// ParseOTPAuthURI parses a standard otpauth://totp/... string from a QR code.
func (s *Service) ParseOTPAuthURI(raw string) (totp.ParsedURI, error) {
	parsed, err := totp.ParseOTPAuthURI(raw)
	if err != nil {
		return totp.ParsedURI{}, err
	}
	return *parsed, nil
}

// ExportEncryptedBackup returns a JSON snapshot containing only encrypted items and wrapped key metadata.
// userId is included so the backup is self-contained for offline decryption (item AAD is "userId:itemId").
func (s *Service) ExportEncryptedBackup() (string, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.cache.Email == "" {
		return "", errors.New("no vault loaded")
	}
	backup := map[string]any{
		"format":       "dial-encrypted-backup-v1",
		"exportedAt":   time.Now().UTC().Format(time.RFC3339),
		"userId":       s.cache.UserID,
		"email":        s.cache.Email,
		"saltKdf":      s.cache.SaltKDF,
		"saltRecovery": s.cache.SaltRecovery,
		"kdfParams":    s.cache.KDFParams,
		"encDekPwd":    s.cache.EncDEKPwd,
		"items":        s.cache.Items,
	}
	raw, err := json.MarshalIndent(backup, "", "  ")
	if err != nil {
		return "", err
	}
	return string(raw), nil
}

func (s *Service) upsertCacheItemLocked(item syncclient.CloudItem) {
	for i := range s.cache.Items {
		if s.cache.Items[i].ID == item.ID {
			s.cache.Items[i] = item
			return
		}
	}
	s.cache.Items = append(s.cache.Items, item)
}

func (s *Service) removeCacheItemLocked(id string) {
	filtered := s.cache.Items[:0]
	for _, it := range s.cache.Items {
		if it.ID != id {
			filtered = append(filtered, it)
		}
	}
	s.cache.Items = filtered
}

func toItemView(e decryptedEntry, now time.Time) VaultItemView {
	p := e.Payload
	view := VaultItemView{
		ID:            e.ID,
		Version:       e.Version,
		UpdatedAt:     e.UpdatedAt,
		Title:         p.Title,
		URL:           p.URL,
		Username:      p.Username,
		Password:      p.Password,
		TOTPDigits:    6,
		TOTPPeriod:    30,
		TOTPAlgorithm: "SHA1",
		Notes:         p.Notes,
		Tags:          p.Tags,
		Favorite:      p.Favorite,
	}
	if view.Tags == nil {
		view.Tags = []string{}
	}
	if p.TOTP != nil && strings.TrimSpace(p.TOTP.Secret) != "" {
		view.HasTOTP = true
		view.TOTPSecret = p.TOTP.Secret
		view.TOTPDigits = p.TOTP.Digits
		view.TOTPPeriod = p.TOTP.Period
		view.TOTPAlgorithm = p.TOTP.Algorithm
		if code, err := totp.Generate(*p.TOTP, now); err == nil {
			view.TOTPCode = code.Code
			view.TOTPRemaining = code.Remaining
			view.TOTPPeriod = code.Period
		}
	}
	return view
}

func newUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	hx := hex.EncodeToString(b[:])
	return fmt.Sprintf("%s-%s-%s-%s-%s", hx[0:8], hx[8:12], hx[12:16], hx[16:20], hx[20:32])
}
