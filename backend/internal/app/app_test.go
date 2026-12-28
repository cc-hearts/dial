package app_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"keyvault/backend/internal/app"
	"keyvault/backend/internal/model"
	"keyvault/backend/internal/store"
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
