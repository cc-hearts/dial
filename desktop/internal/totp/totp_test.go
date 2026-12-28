package totp

import (
	"testing"
	"time"
)

// RFC 6238 SHA1 test vector: secret "12345678901234567890" -> Base32 "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
func TestRFC6238Vector(t *testing.T) {
	cfg := Config{
		Secret:    "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
		Digits:    8,
		Period:    30,
		Algorithm: "SHA1",
	}
	got, err := Generate(cfg, time.Unix(59, 0))
	if err != nil {
		t.Fatal(err)
	}
	if got.Code != "94287082" {
		t.Fatalf("RFC 6238 vector mismatch: got %s, want 94287082", got.Code)
	}
	if got.Remaining != 1 {
		t.Fatalf("remaining = %d, want 1", got.Remaining)
	}
}

func TestParseOTPAuthURI(t *testing.T) {
	parsed, err := ParseOTPAuthURI("otpauth://totp/GitHub:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub&digits=6&period=30")
	if err != nil {
		t.Fatal(err)
	}
	if parsed.Issuer != "GitHub" || parsed.Account != "alice@example.com" || parsed.Secret != "JBSWY3DPEHPK3PXP" {
		t.Fatalf("unexpected parsed URI: %+v", parsed)
	}
}
