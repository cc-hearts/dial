package vault

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLiveBackendZeroKnowledgeAndRecoveryE2E(t *testing.T) {
	serverURL := os.Getenv("KEYVAULT_TEST_SERVER_URL")
	if serverURL == "" {
		t.Skip("set KEYVAULT_TEST_SERVER_URL to run live E2E test against Go backend")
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
	if cloudFile := os.Getenv("KEYVAULT_TEST_CLOUD_FILE"); cloudFile != "" {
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
