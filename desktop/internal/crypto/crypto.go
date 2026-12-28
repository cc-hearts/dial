package crypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"math/big"
	"strings"

	"github.com/tyler-smith/go-bip39"
	"golang.org/x/crypto/argon2"
	"golang.org/x/crypto/hkdf"
)

// KDFParams mirrors the cloud backend's Argon2id metadata.
type KDFParams struct {
	Algorithm   string `json:"algorithm"`
	MemoryKiB   uint32 `json:"memoryKiB"`
	Iterations  uint32 `json:"iterations"`
	Parallelism uint8  `json:"parallelism"`
}

func DefaultKDFParams() KDFParams {
	return KDFParams{
		Algorithm:   "argon2id",
		MemoryKiB:   65536, // 64 MiB
		Iterations:  3,
		Parallelism: 1,
	}
}

type PasswordDerivedKeys struct {
	AuthHash string // hex-encoded verifier sent to server (server bcrypt-hashes it)
	KEKPwd   []byte // 32-byte key encryption key, stays strictly in client memory
}

type RecoveryDerivedKeys struct {
	RecoveryAuthHash string // hex-encoded verifier proving mnemonic ownership to server
	KEKRec           []byte // 32-byte key encryption key for unwrapping DEK on recovery
}

// GenerateMnemonic12 creates a Web3-style 12-word BIP-39 recovery phrase (128-bit entropy).
func GenerateMnemonic12() (string, error) {
	entropy, err := bip39.NewEntropy(128)
	if err != nil {
		return "", fmt.Errorf("generate entropy: %w", err)
	}
	mnemonic, err := bip39.NewMnemonic(entropy)
	if err != nil {
		return "", fmt.Errorf("create mnemonic: %w", err)
	}
	return mnemonic, nil
}

// NormalizeMnemonic trims and collapses whitespace and lowercases BIP-39 words.
func NormalizeMnemonic(phrase string) string {
	fields := strings.Fields(strings.ToLower(strings.TrimSpace(phrase)))
	return strings.Join(fields, " ")
}

// ValidateMnemonic checks BIP-39 wordlist and checksum validity.
func ValidateMnemonic(phrase string) bool {
	return bip39.IsMnemonicValid(NormalizeMnemonic(phrase))
}

func RandomBase64(n int) (string, error) {
	b := make([]byte, n)
	if _, err := io.ReadFull(rand.Reader, b); err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(b), nil
}

func GenerateDEK() ([]byte, error) {
	dek := make([]byte, 32)
	if _, err := io.ReadFull(rand.Reader, dek); err != nil {
		return nil, err
	}
	return dek, nil
}

// DerivePasswordKeys derives separate authentication and encryption keys from the master password
// so the server never learns the raw master password or KEK.
func DerivePasswordKeys(masterPassword, saltB64 string, params KDFParams) (*PasswordDerivedKeys, error) {
	salt, err := base64.StdEncoding.DecodeString(saltB64)
	if err != nil {
		return nil, fmt.Errorf("decode salt: %w", err)
	}
	if params.MemoryKiB == 0 {
		params = DefaultKDFParams()
	}
	masterKey := argon2.IDKey(
		[]byte(masterPassword),
		salt,
		params.Iterations,
		params.MemoryKiB,
		params.Parallelism,
		32,
	)
	defer ZeroBytes(masterKey)

	authKey, err := hkdfExpand(masterKey, salt, "keyvault-auth-v1", 32)
	if err != nil {
		return nil, err
	}
	kekPwd, err := hkdfExpand(masterKey, salt, "keyvault-kek-pwd-v1", 32)
	if err != nil {
		return nil, err
	}
	return &PasswordDerivedKeys{
		AuthHash: hex.EncodeToString(authKey),
		KEKPwd:   kekPwd,
	}, nil
}

// DeriveRecoveryKeys derives the recovery KEK and recovery ownership verifier from a BIP-39 phrase.
func DeriveRecoveryKeys(mnemonic, saltRecB64 string) (*RecoveryDerivedKeys, error) {
	normalized := NormalizeMnemonic(mnemonic)
	if !bip39.IsMnemonicValid(normalized) {
		return nil, errors.New("invalid 12-word recovery phrase (check spelling and word order)")
	}
	salt, err := base64.StdEncoding.DecodeString(saltRecB64)
	if err != nil {
		return nil, fmt.Errorf("decode recovery salt: %w", err)
	}
	seed := bip39.NewSeed(normalized, "")
	defer ZeroBytes(seed)

	recAuth, err := hkdfExpand(seed, salt, "keyvault-recovery-auth-v1", 32)
	if err != nil {
		return nil, err
	}
	kekRec, err := hkdfExpand(seed, salt, "keyvault-recovery-kek-v1", 32)
	if err != nil {
		return nil, err
	}
	return &RecoveryDerivedKeys{
		RecoveryAuthHash: hex.EncodeToString(recAuth),
		KEKRec:           kekRec,
	}, nil
}

func hkdfExpand(secret, salt []byte, info string, size int) ([]byte, error) {
	r := hkdf.New(sha256.New, secret, salt, []byte(info))
	out := make([]byte, size)
	if _, err := io.ReadFull(r, out); err != nil {
		return nil, err
	}
	return out, nil
}

// WrapDEK encrypts the 32-byte DEK using AES-256-GCM and packs nonce || ciphertext as base64.
func WrapDEK(dek, kek []byte) (string, error) {
	block, err := aes.NewCipher(kek)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	sealed := gcm.Seal(nonce, nonce, dek, []byte("keyvault-dek-wrap-v1"))
	return base64.StdEncoding.EncodeToString(sealed), nil
}

// UnwrapDEK decrypts a wrapped DEK back into the raw 32-byte Data Encryption Key.
func UnwrapDEK(wrappedB64 string, kek []byte) ([]byte, error) {
	raw, err := base64.StdEncoding.DecodeString(wrappedB64)
	if err != nil {
		return nil, fmt.Errorf("decode wrapped DEK: %w", err)
	}
	block, err := aes.NewCipher(kek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	ns := gcm.NonceSize()
	if len(raw) <= ns {
		return nil, errors.New("corrupted wrapped DEK")
	}
	plain, err := gcm.Open(nil, raw[:ns], raw[ns:], []byte("keyvault-dek-wrap-v1"))
	if err != nil {
		return nil, errors.New("decryption failed: incorrect key or phrase")
	}
	return plain, nil
}

// EncryptItem encrypts an item payload with AES-256-GCM bound to (userID, itemID) via AAD.
func EncryptItem(dek []byte, userID, itemID string, plaintext []byte) (ciphertextB64, nonceB64 string, err error) {
	block, err := aes.NewCipher(dek)
	if err != nil {
		return "", "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", "", err
	}
	aad := []byte(userID + ":" + itemID)
	ct := gcm.Seal(nil, nonce, plaintext, aad)
	return base64.StdEncoding.EncodeToString(ct), base64.StdEncoding.EncodeToString(nonce), nil
}

// DecryptItem decrypts an item payload using AES-256-GCM and verifies its (userID, itemID) AAD.
func DecryptItem(dek []byte, userID, itemID, ciphertextB64, nonceB64 string) ([]byte, error) {
	ct, err := base64.StdEncoding.DecodeString(ciphertextB64)
	if err != nil {
		return nil, fmt.Errorf("decode ciphertext: %w", err)
	}
	nonce, err := base64.StdEncoding.DecodeString(nonceB64)
	if err != nil {
		return nil, fmt.Errorf("decode nonce: %w", err)
	}
	block, err := aes.NewCipher(dek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	aad := []byte(userID + ":" + itemID)
	plain, err := gcm.Open(nil, nonce, ct, aad)
	if err != nil {
		return nil, errors.New("failed to decrypt vault item")
	}
	return plain, nil
}

// ZeroBytes overwrites sensitive byte slices in memory.
func ZeroBytes(b []byte) {
	for i := range b {
		b[i] = 0
	}
}

// GeneratePassword creates a cryptographically random password honoring requested character sets.
func GeneratePassword(length int, upper, lower, digits, symbols bool) (string, error) {
	if length < 8 {
		length = 8
	}
	if length > 128 {
		length = 128
	}
	const (
		upperChars  = "ABCDEFGHJKLMNPQRSTUVWXYZ"
		lowerChars  = "abcdefghijkmnopqrstuvwxyz"
		digitChars  = "23456789"
		symbolChars = "!@#$%^&*()-_=+[]{}:;?"
	)
	var pool string
	var required []string
	if upper {
		pool += upperChars
		required = append(required, upperChars)
	}
	if lower {
		pool += lowerChars
		required = append(required, lowerChars)
	}
	if digits {
		pool += digitChars
		required = append(required, digitChars)
	}
	if symbols {
		pool += symbolChars
		required = append(required, symbolChars)
	}
	if pool == "" {
		pool = upperChars + lowerChars + digitChars
		required = []string{upperChars, lowerChars, digitChars}
	}

	out := make([]byte, length)
	idx := 0
	for _, set := range required {
		if idx >= length {
			break
		}
		ch, err := pickRandomByte(set)
		if err != nil {
			return "", err
		}
		out[idx] = ch
		idx++
	}
	for ; idx < length; idx++ {
		ch, err := pickRandomByte(pool)
		if err != nil {
			return "", err
		}
		out[idx] = ch
	}
	// Fisher-Yates shuffle using crypto/rand
	for i := len(out) - 1; i > 0; i-- {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(i+1)))
		if err != nil {
			return "", err
		}
		j := int(n.Int64())
		out[i], out[j] = out[j], out[i]
	}
	return string(out), nil
}

func pickRandomByte(set string) (byte, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(int64(len(set))))
	if err != nil {
		return 0, err
	}
	return set[n.Int64()], nil
}
