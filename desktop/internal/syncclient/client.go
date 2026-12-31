package syncclient

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"dial/desktop/internal/crypto"
)

type Client struct {
	mu      sync.RWMutex
	baseURL string
	http    *http.Client
}

func New(baseURL string) *Client {
	return &Client{
		baseURL: strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		http:    &http.Client{Timeout: 12 * time.Second},
	}
}

func (c *Client) SetBaseURL(baseURL string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
}

func (c *Client) BaseURL() string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.baseURL
}

type HealthResp struct {
	Status string `json:"status"`
	Store  string `json:"store"`
	Time   int64  `json:"time"`
}

type RegisterReq struct {
	Email            string           `json:"email"`
	AuthHash         string           `json:"authHash"`
	RecoveryAuthHash string           `json:"recoveryAuthHash"`
	SaltKDF          string           `json:"saltKdf"`
	SaltRecovery     string           `json:"saltRecovery"`
	KDFParams        crypto.KDFParams `json:"kdfParams"`
	EncDEKPwd        string           `json:"encDekPwd"`
	EncDEKRec        string           `json:"encDekRec"`
}

type AuthResp struct {
	Token        string           `json:"token"`
	UserID       string           `json:"userId"`
	Email        string           `json:"email"`
	SaltKDF      string           `json:"saltKdf"`
	SaltRecovery string           `json:"saltRecovery"`
	KDFParams    crypto.KDFParams `json:"kdfParams"`
	EncDEKPwd    string           `json:"encDekPwd"`
}

type PreloginResp struct {
	SaltKDF   string           `json:"saltKdf"`
	KDFParams crypto.KDFParams `json:"kdfParams"`
}

type RecoverInitResp struct {
	UserID       string `json:"userId"`
	SaltRecovery string `json:"saltRecovery"`
	EncDEKRec    string `json:"encDekRec"`
}

type RecoverCompleteReq struct {
	Email            string           `json:"email"`
	RecoveryAuthHash string           `json:"recoveryAuthHash"`
	NewAuthHash      string           `json:"newAuthHash"`
	NewSaltKDF       string           `json:"newSaltKdf"`
	NewKDFParams     crypto.KDFParams `json:"newKdfParams"`
	NewEncDEKPwd     string           `json:"newEncDekPwd"`
}

type ChangePasswordReq struct {
	CurrentAuthHash string           `json:"currentAuthHash"`
	NewAuthHash     string           `json:"newAuthHash"`
	NewSaltKDF      string           `json:"newSaltKdf"`
	NewKDFParams    crypto.KDFParams `json:"newKdfParams"`
	NewEncDEKPwd    string           `json:"newEncDekPwd"`
}

type CloudItem struct {
	ID         string `json:"id"`
	Ciphertext string `json:"ciphertext"`
	Nonce      string `json:"nonce"`
	Version    int64  `json:"version"`
	Deleted    bool   `json:"deleted"`
	UpdatedAt  int64  `json:"updatedAt"`
}

type ListItemsResp struct {
	Items     []CloudItem `json:"items"`
	ServerNow int64       `json:"serverNow"`
}

type SyncItemsResp struct {
	Synced    []CloudItem `json:"synced"`
	Conflicts []CloudItem `json:"conflicts"`
	ServerNow int64       `json:"serverNow"`
}

func (c *Client) Health(ctx context.Context) (*HealthResp, error) {
	var out HealthResp
	if err := c.do(ctx, http.MethodGet, "/api/v1/health", "", nil, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) Register(ctx context.Context, req RegisterReq) (*AuthResp, error) {
	var out AuthResp
	if err := c.do(ctx, http.MethodPost, "/api/v1/auth/register", "", req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) Prelogin(ctx context.Context, email string) (*PreloginResp, error) {
	var out PreloginResp
	if err := c.do(ctx, http.MethodPost, "/api/v1/auth/prelogin", "", map[string]string{"email": email}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) Login(ctx context.Context, email, authHash string) (*AuthResp, error) {
	var out AuthResp
	if err := c.do(ctx, http.MethodPost, "/api/v1/auth/login", "", map[string]string{
		"email":    email,
		"authHash": authHash,
	}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) RecoverInit(ctx context.Context, email string) (*RecoverInitResp, error) {
	var out RecoverInitResp
	if err := c.do(ctx, http.MethodPost, "/api/v1/auth/recover/init", "", map[string]string{"email": email}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) RecoverComplete(ctx context.Context, req RecoverCompleteReq) (*AuthResp, error) {
	var out AuthResp
	if err := c.do(ctx, http.MethodPost, "/api/v1/auth/recover/complete", "", req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) ChangePassword(ctx context.Context, token string, req ChangePasswordReq) error {
	return c.do(ctx, http.MethodPost, "/api/v1/auth/password", token, req, nil)
}

func (c *Client) ListItems(ctx context.Context, token string, since int64) (*ListItemsResp, error) {
	path := "/api/v1/vault/items"
	if since > 0 {
		path = fmt.Sprintf("%s?since=%d", path, since)
	}
	var out ListItemsResp
	if err := c.do(ctx, http.MethodGet, path, token, nil, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) SyncItems(ctx context.Context, token string, items []CloudItem) (*SyncItemsResp, error) {
	var out SyncItemsResp
	if err := c.do(ctx, http.MethodPost, "/api/v1/vault/items/sync", token, map[string]any{"items": items}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) do(ctx context.Context, method, path, token string, body any, dst any) error {
	baseURL := c.BaseURL()
	if baseURL == "" {
		return errors.New("cloud server URL is not configured")
	}
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, method, baseURL+path, reader)
	if err != nil {
		return err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}

	resp, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("cannot reach cloud server (%s): %w", baseURL, err)
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return err
	}
	if resp.StatusCode >= 400 {
		var errPayload struct {
			Error string `json:"error"`
		}
		if json.Unmarshal(respBytes, &errPayload) == nil && errPayload.Error != "" {
			return errors.New(errPayload.Error)
		}
		return fmt.Errorf("server error (%d)", resp.StatusCode)
	}
	if dst != nil && len(respBytes) > 0 {
		if err := json.Unmarshal(respBytes, dst); err != nil {
			return fmt.Errorf("decode server response: %w", err)
		}
	}
	return nil
}
