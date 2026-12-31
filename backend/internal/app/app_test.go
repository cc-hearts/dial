package app_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"dial/backend/internal/app"
	"dial/backend/internal/model"
	"dial/backend/internal/store"
)

func TestZeroKnowledgeAuthSyncAndRecoveryFlow(t *testing.T) {
	st, err := store.NewFileStore(filepath.Join(t.TempDir(), "vault.json"))
	if err != nil {
		t.Fatal(err)
	}
	srv := app.NewServer(st, "unit-test-secret", nil)

	// 1. Register
	regBody := map[string]any{
		"email":            "alice@example.com",
		"authHash":         "auth-hash-v1",
		"recoveryAuthHash": "recovery-auth-hash-v1",
		"saltKdf":          "salt-kdf-1",
		"saltRecovery":     "salt-rec-1",
		"kdfParams":        model.KDFParams{Algorithm: "argon2id", MemoryKiB: 65536, Iterations: 3, Parallelism: 1},
		"encDekPwd":        "wrapped-dek-pwd-v1",
		"encDekRec":        "wrapped-dek-rec-v1",
	}
	res := doJSON(t, srv, http.MethodPost, "/api/v1/auth/register", "", regBody)
	if res.Code != http.StatusCreated {
		t.Fatalf("register status = %d, body = %s", res.Code, res.Body.String())
	}
	var regOut struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(res.Body.Bytes(), &regOut)
	if regOut.Token == "" {
		t.Fatal("expected session token")
	}

	// 2. Sync encrypted item
	syncRes := doJSON(t, srv, http.MethodPost, "/api/v1/vault/items/sync", regOut.Token, map[string]any{
		"items": []map[string]any{
			{"id": "item-1", "ciphertext": "cipher-abc", "nonce": "nonce-1", "version": 0, "deleted": false},
		},
	})
	if syncRes.Code != http.StatusOK {
		t.Fatalf("sync status = %d, body = %s", syncRes.Code, syncRes.Body.String())
	}

	// 3. List encrypted items
	listRes := doJSON(t, srv, http.MethodGet, "/api/v1/vault/items", regOut.Token, nil)
	if listRes.Code != http.StatusOK {
		t.Fatalf("list status = %d", listRes.Code)
	}
	var listOut struct {
		Items []model.VaultItem `json:"items"`
	}
	_ = json.Unmarshal(listRes.Body.Bytes(), &listOut)
	if len(listOut.Items) != 1 || listOut.Items[0].Version != 1 {
		t.Fatalf("unexpected items: %+v", listOut.Items)
	}

	// 4. Recovery init + complete with wrong recovery verifier should fail
	badRec := doJSON(t, srv, http.MethodPost, "/api/v1/auth/recover/complete", "", map[string]any{
		"email":            "alice@example.com",
		"recoveryAuthHash": "wrong-verifier",
		"newAuthHash":      "auth-hash-v2",
		"newSaltKdf":       "salt-kdf-2",
		"newKdfParams":     model.KDFParams{Algorithm: "argon2id", MemoryKiB: 65536, Iterations: 3, Parallelism: 1},
		"newEncDekPwd":     "wrapped-dek-pwd-v2",
	})
	if badRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on wrong recovery verifier, got %d", badRec.Code)
	}

	// 5. Recovery complete with valid verifier updates master password wrapper
	okRec := doJSON(t, srv, http.MethodPost, "/api/v1/auth/recover/complete", "", map[string]any{
		"email":            "alice@example.com",
		"recoveryAuthHash": "recovery-auth-hash-v1",
		"newAuthHash":      "auth-hash-v2",
		"newSaltKdf":       "salt-kdf-2",
		"newKdfParams":     model.KDFParams{Algorithm: "argon2id", MemoryKiB: 65536, Iterations: 3, Parallelism: 1},
		"newEncDekPwd":     "wrapped-dek-pwd-v2",
	})
	if okRec.Code != http.StatusOK {
		t.Fatalf("recovery complete status = %d, body = %s", okRec.Code, okRec.Body.String())
	}

	// 6. Login with new master password verifier succeeds
	loginRes := doJSON(t, srv, http.MethodPost, "/api/v1/auth/login", "", map[string]any{
		"email":    "alice@example.com",
		"authHash": "auth-hash-v2",
	})
	if loginRes.Code != http.StatusOK {
		t.Fatalf("login with new authHash failed: %d %s", loginRes.Code, loginRes.Body.String())
	}
}

func TestAllowedOrigins(t *testing.T) {
	st, err := store.NewFileStore("")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name      string
		origin    string
		allowlist []string
		allowed   bool
	}{
		{name: "localhost", origin: "http://localhost", allowed: true},
		{name: "localhost port", origin: "http://localhost:5173", allowed: true},
		{name: "loopback", origin: "http://127.0.0.1", allowed: true},
		{name: "loopback port", origin: "http://127.0.0.1:8787", allowed: true},
		{name: "localhost suffix", origin: "http://localhost.example.com"},
		{name: "loopback suffix", origin: "http://127.0.0.1.example.com"},
		{name: "userinfo", origin: "http://localhost@evil.example"},
		{name: "userinfo on localhost", origin: "http://user@localhost"},
		{name: "path", origin: "http://localhost/path"},
		{name: "trailing slash", origin: "http://localhost/"},
		{name: "query", origin: "http://localhost?query=1"},
		{name: "empty query", origin: "http://localhost?"},
		{name: "fragment", origin: "http://localhost#fragment"},
		{name: "empty fragment", origin: "http://localhost#"},
		{name: "invalid port", origin: "http://localhost:invalid"},
		{name: "out of range port", origin: "http://localhost:65536"},
		{name: "empty port", origin: "http://localhost:"},
		{name: "HTTPS not default", origin: "https://localhost"},
		{name: "explicit allowlist", origin: "https://vault.example", allowlist: []string{" https://vault.example "}, allowed: true},
		{name: "allowlist suffix", origin: "https://vault.example.evil", allowlist: []string{"https://vault.example"}},
		{name: "allowlist disables default", origin: "http://localhost", allowlist: []string{"https://vault.example"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			srv := app.NewServer(st, "unit-test-secret", tc.allowlist)
			req := httptest.NewRequest(http.MethodOptions, "/api/v1/health", nil)
			req.Header.Set("Origin", tc.origin)
			res := httptest.NewRecorder()
			srv.ServeHTTP(res, req)
			if res.Code != http.StatusNoContent {
				t.Fatalf("preflight status = %d", res.Code)
			}
			got := res.Header().Get("Access-Control-Allow-Origin")
			if tc.allowed && got != tc.origin || !tc.allowed && got != "" {
				t.Fatalf("Access-Control-Allow-Origin = %q, allowed = %v", got, tc.allowed)
			}
		})
	}
}

func TestJSONRequestBoundaries(t *testing.T) {
	st, err := store.NewFileStore("")
	if err != nil {
		t.Fatal(err)
	}
	srv := app.NewServer(st, "unit-test-secret", nil)
	const maxBodyBytes = 4 << 20
	const valid = `{"email":"nobody@example.com"}`
	const padded = `{"email":"nobody@example.com","padding":""}`
	for _, tc := range []struct {
		name   string
		body   string
		status int
	}{
		{"valid", valid, http.StatusNotFound},
		{"trailing whitespace", valid + " \r\n\t", http.StatusNotFound},
		{"unknown field", padded, http.StatusNotFound},
		{"extra JSON object", valid + `{}`, http.StatusBadRequest},
		{"extra JSON null", valid + `null`, http.StatusBadRequest},
		{"trailing junk", valid + "junk", http.StatusBadRequest},
		{"malformed JSON", `{"email":`, http.StatusBadRequest},
		{"empty", "", http.StatusBadRequest},
		{"just below limit", valid + strings.Repeat(" ", maxBodyBytes-len(valid)-1), http.StatusNotFound},
		{"exact limit", valid + strings.Repeat(" ", maxBodyBytes-len(valid)), http.StatusNotFound},
		{"oversized whitespace", valid + strings.Repeat(" ", maxBodyBytes-len(valid)+1), http.StatusBadRequest},
		{"oversized field", strings.Replace(padded, `"padding":""`, `"padding":"`+strings.Repeat("x", maxBodyBytes)+`"`, 1), http.StatusBadRequest},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/prelogin", strings.NewReader(tc.body))
			res := httptest.NewRecorder()
			srv.ServeHTTP(res, req)
			if res.Code != tc.status {
				t.Fatalf("status = %d, want %d; body = %s", res.Code, tc.status, res.Body.String())
			}
		})
	}
}

func doJSON(t *testing.T, h http.Handler, method, path, token string, body any) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			t.Fatal(err)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}
