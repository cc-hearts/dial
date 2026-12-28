package totp

import (
	"crypto/hmac"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/sha512"
	"encoding/base32"
	"encoding/binary"
	"errors"
	"fmt"
	"hash"
	"math"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Secret    string `json:"secret"`
	Digits    int    `json:"digits"`
	Period    int    `json:"period"`
	Algorithm string `json:"algorithm"`
}

type Code struct {
	Code      string `json:"code"`
	Remaining int    `json:"remaining"`
	Period    int    `json:"period"`
}

type ParsedURI struct {
	Issuer    string `json:"issuer"`
	Account   string `json:"account"`
	Secret    string `json:"secret"`
	Digits    int    `json:"digits"`
	Period    int    `json:"period"`
	Algorithm string `json:"algorithm"`
}

func NormalizeSecret(secret string) string {
	s := strings.ToUpper(strings.TrimSpace(secret))
	s = strings.ReplaceAll(s, " ", "")
	s = strings.ReplaceAll(s, "-", "")
	return s
}

// Generate computes an RFC 6238 TOTP code for the given timestamp.
func Generate(cfg Config, now time.Time) (*Code, error) {
	secret := NormalizeSecret(cfg.Secret)
	if secret == "" {
		return nil, errors.New("empty TOTP secret")
	}
	// Pad base32 string if missing '=' padding.
	if rem := len(secret) % 8; rem != 0 {
		secret += strings.Repeat("=", 8-rem)
	}
	key, err := base32.StdEncoding.DecodeString(secret)
	if err != nil {
		return nil, fmt.Errorf("invalid Base32 TOTP secret: %w", err)
	}

	digits := cfg.Digits
	if digits != 6 && digits != 8 {
		digits = 6
	}
	period := cfg.Period
	if period <= 0 {
		period = 30
	}

	var hashFn func() hash.Hash
	switch strings.ToUpper(strings.TrimSpace(cfg.Algorithm)) {
	case "SHA256":
		hashFn = sha256.New
	case "SHA512":
		hashFn = sha512.New
	default:
		hashFn = sha1.New
	}

	unixSec := now.Unix()
	counter := uint64(unixSec / int64(period))
	remaining := period - int(unixSec%int64(period))

	var buf [8]byte
	binary.BigEndian.PutUint64(buf[:], counter)

	mac := hmac.New(hashFn, key)
	mac.Write(buf[:])
	sum := mac.Sum(nil)

	offset := sum[len(sum)-1] & 0x0f
	binCode := (uint32(sum[offset]&0x7f) << 24) |
		(uint32(sum[offset+1]) << 16) |
		(uint32(sum[offset+2]) << 8) |
		uint32(sum[offset+3])

	mod := uint32(math.Pow10(digits))
	otp := binCode % mod
	format := fmt.Sprintf("%%0%dd", digits)
	return &Code{
		Code:      fmt.Sprintf(format, otp),
		Remaining: remaining,
		Period:    period,
	}, nil
}

// ParseOTPAuthURI parses a standard otpauth://totp/... QR payload.
func ParseOTPAuthURI(raw string) (*ParsedURI, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return nil, fmt.Errorf("invalid otpauth URI: %w", err)
	}
	if strings.ToLower(u.Scheme) != "otpauth" {
		return nil, errors.New("URI must start with otpauth://")
	}
	if strings.ToLower(u.Host) != "totp" {
		return nil, errors.New("only otpauth://totp/ URIs are supported")
	}

	q := u.Query()
	secret := NormalizeSecret(q.Get("secret"))
	if secret == "" {
		return nil, errors.New("otpauth URI is missing secret parameter")
	}

	label := strings.TrimPrefix(u.Path, "/")
	if unescaped, err := url.PathUnescape(label); err == nil {
		label = unescaped
	}
	issuer := strings.TrimSpace(q.Get("issuer"))
	account := label
	if parts := strings.SplitN(label, ":", 2); len(parts) == 2 {
		if issuer == "" {
			issuer = strings.TrimSpace(parts[0])
		}
		account = strings.TrimSpace(parts[1])
	}

	digits := 6
	if d, err := strconv.Atoi(q.Get("digits")); err == nil && (d == 6 || d == 8) {
		digits = d
	}
	period := 30
	if p, err := strconv.Atoi(q.Get("period")); err == nil && p > 0 {
		period = p
	}
	algo := strings.ToUpper(strings.TrimSpace(q.Get("algorithm")))
	if algo == "" {
		algo = "SHA1"
	}

	// Validate secret immediately
	if _, err := Generate(Config{Secret: secret, Digits: digits, Period: period, Algorithm: algo}, time.Now()); err != nil {
		return nil, err
	}

	return &ParsedURI{
		Issuer:    issuer,
		Account:   account,
		Secret:    secret,
		Digits:    digits,
		Period:    period,
		Algorithm: algo,
	}, nil
}
