package crypto

import (
	"bytes"
	"testing"
)

func TestEnvelopeEncryptionAndMnemonicRecovery(t *testing.T) {
	mnemonic, err := GenerateMnemonic12()
	if err != nil {
		t.Fatal(err)
	}
	if !ValidateMnemonic(mnemonic) {
		t.Fatalf("generated mnemonic failed validation: %q", mnemonic)
	}

	saltKDF, _ := RandomBase64(16)
	saltRec, _ := RandomBase64(16)
	params := DefaultKDFParams()
	params.MemoryKiB = 16384 // faster in unit test
	params.Iterations = 1

	dek, err := GenerateDEK()
	if err != nil {
		t.Fatal(err)
	}

	pwdKeys, err := DerivePasswordKeys("OldMasterPass!123", saltKDF, params)
	if err != nil {
		t.Fatal(err)
	}
	recKeys, err := DeriveRecoveryKeys(mnemonic, saltRec)
	if err != nil {
		t.Fatal(err)
	}

	encDEKPwd, err := WrapDEK(dek, pwdKeys.KEKPwd)
	if err != nil {
		t.Fatal(err)
	}
	encDEKRec, err := WrapDEK(dek, recKeys.KEKRec)
	if err != nil {
		t.Fatal(err)
	}

	// Encrypt vault item
	ct, nonce, err := EncryptItem(dek, "user-1", "item-1", []byte(`{"title":"GitHub","password":"secret"}`))
	if err != nil {
		t.Fatal(err)
	}

	// Simulate password unlock
	dekFromPwd, err := UnwrapDEK(encDEKPwd, pwdKeys.KEKPwd)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(dek, dekFromPwd) {
		t.Fatal("DEK unwrapped from password does not match")
	}

	// Simulate forgotten password -> recover with 12-word Web3 mnemonic
	recKeys2, err := DeriveRecoveryKeys("  "+mnemonic+"  ", saltRec)
	if err != nil {
		t.Fatal(err)
	}
	if recKeys2.RecoveryAuthHash != recKeys.RecoveryAuthHash {
		t.Fatal("recovery auth hash mismatch")
	}
	dekFromRec, err := UnwrapDEK(encDEKRec, recKeys2.KEKRec)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(dek, dekFromRec) {
		t.Fatal("DEK unwrapped from mnemonic does not match")
	}

	// Decrypt existing item with recovered DEK without re-encrypting vault items
	plain, err := DecryptItem(dekFromRec, "user-1", "item-1", ct, nonce)
	if err != nil {
		t.Fatal(err)
	}
	if string(plain) != `{"title":"GitHub","password":"secret"}` {
		t.Fatalf("unexpected decrypted item: %s", string(plain))
	}

	// Tampered itemID AAD must fail
	if _, err := DecryptItem(dekFromRec, "user-1", "item-2", ct, nonce); err == nil {
		t.Fatal("expected AAD mismatch to fail decryption")
	}
}
