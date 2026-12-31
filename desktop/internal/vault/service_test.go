package vault

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"dial/desktop/internal/crypto"
	"dial/desktop/internal/syncclient"
	"dial/desktop/internal/totp"
)

func TestLiveBackendZeroKnowledgeAndRecoveryE2E(t *testing.T) {
	serverURL := os.Getenv("DIAL_TEST_SERVER_URL")
	if serverURL == "" {
		t.Skip("set DIAL_TEST_SERVER_URL to run live E2E test against Go backend")
	}

	svc := newServiceWithCachePath(filepath.Join(t.TempDir(), "cache.json"))
	st, err := svc.SetServerURL(serverURL)
	if err != nil {
		t.Fatalf("SetServerURL: %v", err)
	}
	if !st.BackendOnline {
		t.Fatalf("expected backend online at %s", serverURL)
	}

	// 1. Generate Web3 12-word mnemonic & register
	mn, err := svc.GenerateMnemonic()
	if err != nil {
		t.Fatalf("GenerateMnemonic: %v", err)
	}
	if len(mn.Words) != 12 {
		t.Fatalf("expected 12 mnemonic words, got %d", len(mn.Words))
	}

	st, err = svc.Register(RegisterInput{
		Email:          "e2e-user@example.com",
		MasterPassword: "InitialMasterPassword#1",
		Mnemonic:       mn.Phrase,
	})
	if err != nil {
		t.Fatalf("Register: %v", err)
	}
	if !st.Unlocked {
		t.Fatal("expected vault unlocked after register")
	}

	// 2. Save a password + TOTP entry
	saved, err := svc.SaveItem(SaveItemInput{
		Title:         "GitHub Production",
		URL:           "https://github.com",
		Username:      "carl@example.com",
		Password:      "SuperSecretPass!987",
		TOTPSecret:    "JBSWY3DPEHPK3PXP",
		TOTPDigits:    6,
		TOTPPeriod:    30,
		TOTPAlgorithm: "SHA1",
		Notes:         "Zero-knowledge E2E note",
		Tags:          []string{"dev", "2fa"},
		Favorite:      true,
	})
	if err != nil {
		t.Fatalf("SaveItem: %v", err)
	}
	if !saved.HasTOTP || len(saved.TOTPCode) != 6 {
		t.Fatalf("expected 6-digit TOTP code, got %+v", saved)
	}

	// Verify cloud storage file does NOT contain plaintext password or TOTP secret
	if cloudFile := os.Getenv("DIAL_TEST_CLOUD_FILE"); cloudFile != "" {
		raw, err := os.ReadFile(cloudFile)
		if err != nil {
			t.Fatalf("read cloud store file: %v", err)
		}
		text := string(raw)
		for _, forbidden := range []string{"SuperSecretPass!987", "JBSWY3DPEHPK3PXP", "GitHub Production", "InitialMasterPassword#1", mn.Words[0] + " " + mn.Words[1]} {
			if strings.Contains(text, forbidden) {
				t.Fatalf("ZERO-KNOWLEDGE VIOLATION: cloud store contains plaintext %q", forbidden)
			}
		}
	}

	// 3. Lock & verify memory wiped
	st = svc.Lock()
	if st.Unlocked {
		t.Fatal("expected vault locked")
	}
	if _, err := svc.ListItems("", "all"); err == nil {
		t.Fatal("expected ListItems to fail while locked")
	}

	// 4. Simulate new device + forgotten password -> Recover with 12-word Web3 mnemonic!
	freshDevice := newServiceWithCachePath(filepath.Join(t.TempDir(), "fresh-device.json"))
	if _, err := freshDevice.SetServerURL(serverURL); err != nil {
		t.Fatalf("freshDevice.SetServerURL: %v", err)
	}
	st, err = freshDevice.Recover(RecoverInput{
		Email:             "e2e-user@example.com",
		Mnemonic:          mn.Phrase,
		NewMasterPassword: "RecoveredNewPassword#2",
	})
	if err != nil {
		t.Fatalf("Recover: %v", err)
	}
	if !st.Unlocked {
		t.Fatal("expected unlocked after recovery")
	}

	// 5. Verify saved password & TOTP decrypted intact on the new device!
	items, err := freshDevice.ListItems("", "all")
	if err != nil {
		t.Fatalf("ListItems after recover: %v", err)
	}
	if len(items) != 1 || items[0].Password != "SuperSecretPass!987" || items[0].TOTPSecret != "JBSWY3DPEHPK3PXP" {
		t.Fatalf("recovered items mismatch: %+v", items)
	}

	// 6. Verify old master password is now rejected and new password works
	freshDevice.Logout()
	if _, err := freshDevice.Login(LoginInput{Email: "e2e-user@example.com", MasterPassword: "InitialMasterPassword#1"}); err == nil {
		t.Fatal("expected old password to be rejected after recovery")
	}
	if st, err := freshDevice.Login(LoginInput{Email: "e2e-user@example.com", MasterPassword: "RecoveredNewPassword#2"}); err != nil || !st.Unlocked {
		t.Fatalf("expected login with new password to succeed: err=%v st=%+v", err, st)
	}
}

func TestExportEncryptedBackupDecryptScript(t *testing.T) {
	nodeBin, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not in PATH; skipping decrypt script test")
	}
	if out, err := exec.Command(nodeBin, "-e", "process.exit(typeof require('node:crypto').argon2Sync === 'function' ? 0 : 1)").CombinedOutput(); err != nil {
		t.Skipf("node does not support built-in argon2Sync: %s", strings.TrimSpace(string(out)))
	}

	dir := t.TempDir()
	svc := newServiceWithCachePath(filepath.Join(dir, "cache.json"))

	saltKDF, err := crypto.RandomBase64(16)
	if err != nil {
		t.Fatal(err)
	}
	saltRec, err := crypto.RandomBase64(16)
	if err != nil {
		t.Fatal(err)
	}
	kdfParams := crypto.KDFParams{Algorithm: "argon2id", MemoryKiB: 1024, Iterations: 1, Parallelism: 1}
	const masterPassword = "离线解密密码 Test#2026"
	const userID = "user-test-abc123"

	pwdKeys, err := crypto.DerivePasswordKeys(masterPassword, saltKDF, kdfParams)
	if err != nil {
		t.Fatal(err)
	}
	defer crypto.ZeroBytes(pwdKeys.KEKPwd)

	dek, err := crypto.GenerateDEK()
	if err != nil {
		t.Fatal(err)
	}
	defer crypto.ZeroBytes(dek)

	encDekPwd, err := crypto.WrapDEK(dek, pwdKeys.KEKPwd)
	if err != nil {
		t.Fatal(err)
	}

	p1 := ItemPayload{
		Title:     "GitHub 生产环境",
		URL:       "https://github.com",
		Username:  "carl@example.com",
		Password:  "PlainSecret!99",
		TOTP:      &totp.Config{Secret: "JBSWY3DPEHPK3PXP", Digits: 6, Period: 30, Algorithm: "SHA1"},
		Notes:     "离线备份测试",
		Tags:      []string{"dev", "2fa"},
		Favorite:  true,
		CreatedAt: 1700000000000,
	}
	b1, err := json.Marshal(p1)
	if err != nil {
		t.Fatal(err)
	}
	ct1, nonce1, err := crypto.EncryptItem(dek, userID, "item-1", b1)
	if err != nil {
		t.Fatal(err)
	}

	p2 := ItemPayload{Title: "Only Pass", Username: "bob", Password: "SecondPass#42", CreatedAt: 1700000000500}
	b2, err := json.Marshal(p2)
	if err != nil {
		t.Fatal(err)
	}
	ct2, nonce2, err := crypto.EncryptItem(dek, userID, "item-2", b2)
	if err != nil {
		t.Fatal(err)
	}

	svc.cache.UserID = userID
	svc.cache.Email = "e2e@example.com"
	svc.cache.SaltKDF = saltKDF
	svc.cache.SaltRecovery = saltRec
	svc.cache.KDFParams = kdfParams
	svc.cache.EncDEKPwd = encDekPwd
	svc.cache.Items = []syncclient.CloudItem{
		{ID: "item-1", Ciphertext: ct1, Nonce: nonce1, Version: 3, UpdatedAt: 1700000001000},
		{ID: "item-2", Ciphertext: ct2, Nonce: nonce2, Version: 1, UpdatedAt: 1700000002000},
		{ID: "item-deleted", Ciphertext: "", Nonce: "", Version: 2, Deleted: true},
	}

	raw, err := svc.ExportEncryptedBackup()
	if err != nil {
		t.Fatalf("ExportEncryptedBackup: %v", err)
	}
	for _, secret := range []string{p1.Password, p1.Title, p1.TOTP.Secret, masterPassword} {
		if strings.Contains(raw, secret) {
			t.Fatalf("encrypted backup leaked plaintext %q", secret)
		}
	}

	var meta map[string]any
	if err := json.Unmarshal([]byte(raw), &meta); err != nil {
		t.Fatal(err)
	}
	if meta["userId"] != userID {
		t.Fatalf("expected userId %q in backup, got %v", userID, meta["userId"])
	}

	scriptPath := filepath.Join("..", "..", "..", "scripts", "decrypt-backup.mjs")
	if st, err := os.Stat(scriptPath); err != nil || st.IsDir() {
		t.Fatalf("decrypt script missing at %s", scriptPath)
	}
	absScript, err := filepath.Abs(scriptPath)
	if err != nil {
		t.Fatal(err)
	}

	backupPath := filepath.Join(dir, "backup.json")
	if err := os.WriteFile(backupPath, []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}

	runScript := func(extra ...string) ([]byte, error) {
		args := append([]string{absScript, backupPath}, extra...)
		return exec.Command(nodeBin, args...).CombinedOutput()
	}

	outPath := filepath.Join(dir, "decrypted.json")
	out, err := runScript(outPath, "--password", masterPassword)
	if err != nil {
		t.Fatalf("decrypt script failed: %v\n%s", err, out)
	}
	if runtime.GOOS != "windows" {
		if st, err := os.Stat(outPath); err != nil {
			t.Fatal(err)
		} else if st.Mode().Perm() != 0o600 {
			t.Fatalf("expected 0600 permissions on decrypted file, got %o", st.Mode().Perm())
		}
	}

	var dec struct {
		Format    string `json:"format"`
		UserID    string `json:"userId"`
		ItemCount int    `json:"itemCount"`
		Items     []struct {
			ID       string   `json:"id"`
			Title    string   `json:"title"`
			Username string   `json:"username"`
			Password string   `json:"password"`
			Notes    string   `json:"notes"`
			Favorite bool     `json:"favorite"`
			Tags     []string `json:"tags"`
			TOTP     struct {
				Secret string `json:"secret"`
				Digits int    `json:"digits"`
			} `json:"totp"`
		} `json:"items"`
	}
	if err := json.Unmarshal(mustReadFile(t, outPath), &dec); err != nil {
		t.Fatal(err)
	}
	if dec.Format != "dial-decrypted-backup-v1" || dec.UserID != userID || dec.ItemCount != 2 || len(dec.Items) != 2 {
		t.Fatalf("unexpected decrypted metadata: %+v", dec)
	}
	got1 := dec.Items[0]
	if got1.ID != "item-1" || got1.Title != p1.Title || got1.Password != p1.Password || got1.Username != p1.Username ||
		got1.Notes != p1.Notes || !got1.Favorite || got1.TOTP.Secret != p1.TOTP.Secret || got1.TOTP.Digits != 6 || len(got1.Tags) != 2 {
		t.Fatalf("decrypted item-1 mismatch: %+v", got1)
	}
	if dec.Items[1].Password != p2.Password || dec.Items[1].Title != p2.Title {
		t.Fatalf("decrypted item-2 mismatch: %+v", dec.Items[1])
	}

	// Wrong password must fail and not write an output file.
	badOut := filepath.Join(dir, "should-not-exist.json")
	if out, err := runScript(badOut, "--password", "wrong-password"); err == nil {
		t.Fatalf("expected wrong password to fail, output: %s", out)
	}
	if _, err := os.Stat(badOut); !os.IsNotExist(err) {
		t.Fatalf("wrong password must not write output file, stat err=%v", err)
	}

	// Legacy backups without userId require --user-id override.
	delete(meta, "userId")
	legacyRaw, err := json.Marshal(meta)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(backupPath, legacyRaw, 0o600); err != nil {
		t.Fatal(err)
	}
	if out, err := runScript(filepath.Join(dir, "legacy-no-id.json"), "--password", masterPassword); err == nil {
		t.Fatalf("expected legacy backup without userId to fail without --user-id: %s", out)
	}
	legacyOut := filepath.Join(dir, "legacy-with-id.json")
	if out, err := runScript(legacyOut, "--password", masterPassword, "--user-id", userID); err != nil {
		t.Fatalf("legacy backup with --user-id failed: %v\n%s", err, out)
	}
	if err := json.Unmarshal(mustReadFile(t, legacyOut), &dec); err != nil || dec.ItemCount != 2 {
		t.Fatalf("legacy decrypted content mismatch: %+v err=%v", dec, err)
	}
}

func TestLockAndLogoutDoNotWaitForBackend(t *testing.T) {
	for _, logout := range []bool{false, true} {
		name := "lock"
		if logout {
			name = "logout"
		}
		t.Run(name, func(t *testing.T) {
			requested := make(chan struct{}, 1)
			release := make(chan struct{})
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				requested <- struct{}{}
				<-release
				_ = json.NewEncoder(w).Encode(syncclient.HealthResp{Status: "ok", Store: "local-file"})
			}))
			defer func() {
				close(release)
				server.Close()
			}()

			svc := newServiceWithCachePath(filepath.Join(t.TempDir(), "cache.json"))
			svc.cache.ServerURL = server.URL
			svc.client = syncclient.New(server.URL)
			svc.cache.Email = "lock@example.com"
			svc.cache.EncDEKPwd = "wrapped-dek"
			svc.backendOnline = true
			svc.backendStore = "local-file"
			key := make([]byte, 32)
			for i := range key {
				key[i] = 42
			}
			svc.dek = key
			svc.token = "session-token"
			svc.items["item"] = decryptedEntry{Payload: ItemPayload{Password: "plaintext"}}

			done := make(chan VaultState, 1)
			go func() {
				if logout {
					done <- svc.Logout()
				} else {
					done <- svc.Lock()
				}
			}()
			select {
			case <-requested:
				t.Fatal("local lock operation must not request backend health")
			case state := <-done:
				if state.Unlocked || state.ItemCount != 0 || !state.OfflineCached || state.Email != svc.cache.Email {
					t.Fatalf("unexpected locked state: %+v", state)
				}
				if state.BackendStore != "local-file" {
					t.Fatalf("lost last known backend store: %+v", state)
				}
			}
			if svc.dek != nil || len(svc.items) != 0 {
				t.Fatal("decrypted vault state was not cleared")
			}
			for _, b := range key {
				if b != 0 {
					t.Fatal("DEK buffer was not zeroed")
				}
			}
			if logout && svc.token != "" || !logout && svc.token != "session-token" {
				t.Fatal("unexpected session token after lock operation")
			}
		})
	}
}

func TestGetStateRefreshesBackendHealth(t *testing.T) {
	var online atomic.Bool
	online.Store(true)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !online.Load() {
			http.Error(w, "unavailable", http.StatusServiceUnavailable)
			return
		}
		_ = json.NewEncoder(w).Encode(syncclient.HealthResp{Status: "ok", Store: "local-file"})
	}))
	defer server.Close()
	svc := newServiceWithCachePath(filepath.Join(t.TempDir(), "cache.json"))
	svc.cache.ServerURL = server.URL
	svc.client = syncclient.New(server.URL)
	state := svc.GetState()
	if !state.BackendOnline || state.BackendStore != "local-file" {
		t.Fatalf("unexpected online state: %+v", state)
	}
	if state = svc.Lock(); !state.BackendOnline || state.BackendStore != "local-file" {
		t.Fatalf("lock lost last known health: %+v", state)
	}
	online.Store(false)
	if state = svc.GetState(); state.BackendOnline || state.BackendStore != "" {
		t.Fatalf("unexpected offline state: %+v", state)
	}
	if state = svc.Logout(); state.BackendOnline || state.BackendStore != "" {
		t.Fatalf("logout returned stale health: %+v", state)
	}
}

func TestGetStateReturnsCurrentLocalState(t *testing.T) {
	for _, switchServer := range []bool{false, true} {
		name := "lock during health check"
		if switchServer {
			name = "switch server during health check"
		}
		t.Run(name, func(t *testing.T) {
			requested := make(chan struct{})
			release := make(chan struct{})
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				close(requested)
				<-release
				_ = json.NewEncoder(w).Encode(syncclient.HealthResp{Status: "ok", Store: "old-store"})
			}))
			defer server.Close()
			var releaseOnce sync.Once
			unblock := func() { releaseOnce.Do(func() { close(release) }) }
			defer unblock()
			svc := newServiceWithCachePath(filepath.Join(t.TempDir(), "cache.json"))
			svc.cache.ServerURL = server.URL
			svc.client = syncclient.New(server.URL)
			svc.dek = make([]byte, 32)
			svc.backendOnline = true
			svc.backendStore = "old-store"
			done := make(chan VaultState, 1)
			go func() { done <- svc.GetState() }()
			<-requested
			if switchServer {
				newRequested := make(chan struct{})
				newRelease := make(chan struct{})
				newServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					close(newRequested)
					<-newRelease
					http.Error(w, "unavailable", http.StatusServiceUnavailable)
				}))
				defer newServer.Close()
				var newReleaseOnce sync.Once
				unblockNew := func() { newReleaseOnce.Do(func() { close(newRelease) }) }
				defer unblockNew()
				switched := make(chan VaultState, 1)
				go func() {
					state, err := svc.SetServerURL(newServer.URL)
					if err != nil {
						t.Error(err)
					}
					switched <- state
				}()
				<-newRequested
				if state := svc.Lock(); state.BackendOnline || state.BackendStore != "" {
					t.Fatalf("switch retained old health: %+v", state)
				}
				unblockNew()
				<-switched
			} else {
				svc.Lock()
			}
			unblock()
			state := <-done
			if state.Unlocked {
				t.Fatal("health response returned pre-lock state")
			}
			if switchServer && (state.BackendOnline || state.BackendStore != "" || state.ServerURL == server.URL) {
				t.Fatalf("old health response overwrote current server state: %+v", state)
			}
		})
	}
}

func TestAuthenticationChecksHealthOnce(t *testing.T) {
	for _, recoverVault := range []bool{false, true} {
		name := "login"
		if recoverVault {
			name = "recover"
		}
		t.Run(name, func(t *testing.T) {
			const password = "MasterPassword#2026"
			const email = "auth@example.com"
			salt, err := crypto.RandomBase64(16)
			if err != nil {
				t.Fatal(err)
			}
			params := crypto.KDFParams{Algorithm: "argon2id", MemoryKiB: 1024, Iterations: 1, Parallelism: 1}
			pwdKeys, err := crypto.DerivePasswordKeys(password, salt, params)
			if err != nil {
				t.Fatal(err)
			}
			defer crypto.ZeroBytes(pwdKeys.KEKPwd)
			dek, err := crypto.GenerateDEK()
			if err != nil {
				t.Fatal(err)
			}
			defer crypto.ZeroBytes(dek)
			wrapped, err := crypto.WrapDEK(dek, pwdKeys.KEKPwd)
			if err != nil {
				t.Fatal(err)
			}
			mnemonic, err := crypto.GenerateMnemonic12()
			if err != nil {
				t.Fatal(err)
			}
			recKeys, err := crypto.DeriveRecoveryKeys(mnemonic, salt)
			if err != nil {
				t.Fatal(err)
			}
			defer crypto.ZeroBytes(recKeys.KEKRec)
			wrappedRec, err := crypto.WrapDEK(dek, recKeys.KEKRec)
			if err != nil {
				t.Fatal(err)
			}

			var healthRequests, listRequests atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var response any
				switch r.URL.Path {
				case "/api/v1/auth/prelogin":
					response = syncclient.PreloginResp{SaltKDF: salt, KDFParams: params}
				case "/api/v1/auth/login":
					response = syncclient.AuthResp{Token: "token", UserID: "user", Email: email, SaltKDF: salt, KDFParams: params, EncDEKPwd: wrapped}
				case "/api/v1/auth/recover/init":
					response = syncclient.RecoverInitResp{UserID: "user", SaltRecovery: salt, EncDEKRec: wrappedRec}
				case "/api/v1/auth/recover/complete":
					var req syncclient.RecoverCompleteReq
					if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
						http.Error(w, err.Error(), http.StatusBadRequest)
						return
					}
					response = syncclient.AuthResp{Token: "token", UserID: "user", Email: email, SaltKDF: req.NewSaltKDF, KDFParams: req.NewKDFParams, EncDEKPwd: req.NewEncDEKPwd}
				case "/api/v1/vault/items":
					listRequests.Add(1)
					response = syncclient.ListItemsResp{Items: []syncclient.CloudItem{}, ServerNow: 123}
				case "/api/v1/health":
					healthRequests.Add(1)
					response = syncclient.HealthResp{Status: "ok", Store: "local-file"}
				default:
					http.NotFound(w, r)
					return
				}
				_ = json.NewEncoder(w).Encode(response)
			}))
			defer server.Close()
			svc := newServiceWithCachePath(filepath.Join(t.TempDir(), "cache.json"))
			svc.cache.ServerURL = server.URL
			svc.client = syncclient.New(server.URL)
			defer svc.Lock()
			var state VaultState
			if recoverVault {
				state, err = svc.Recover(RecoverInput{Email: email, Mnemonic: mnemonic, NewMasterPassword: password})
			} else {
				state, err = svc.Login(LoginInput{Email: email, MasterPassword: password})
			}
			if err != nil {
				t.Fatal(err)
			}
			if !state.Unlocked || !state.BackendOnline || state.LastSyncedAt != 123 {
				t.Fatalf("unexpected authenticated state: %+v", state)
			}
			if healthRequests.Load() != 1 || listRequests.Load() != 1 {
				t.Fatalf("health requests = %d, list requests = %d; want one each", healthRequests.Load(), listRequests.Load())
			}
		})
	}
}

func mustReadFile(t *testing.T, path string) []byte {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return b
}
