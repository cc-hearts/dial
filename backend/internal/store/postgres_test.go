package store

import (
	"encoding/json"
	"strings"
	"testing"

	"dial/backend/internal/model"
)

func TestMarshalKDFParamsJSONReturnsStringForSimpleProtocol(t *testing.T) {
	in := model.KDFParams{
		Algorithm:   "argon2id",
		MemoryKiB:   65536,
		Iterations:  3,
		Parallelism: 1,
	}

	encoded, err := marshalKDFParamsJSON(in)
	if err != nil {
		t.Fatalf("marshalKDFParamsJSON failed: %v", err)
	}
	if !json.Valid([]byte(encoded)) {
		t.Fatalf("expected valid JSON string, got %q", encoded)
	}
	if strings.HasPrefix(encoded, `\x`) {
		t.Fatalf("expected JSON text, not hex bytea: %q", encoded)
	}

	var decoded model.KDFParams
	if err := json.Unmarshal([]byte(encoded), &decoded); err != nil {
		t.Fatalf("unmarshal failed: %v", err)
	}
	if decoded != in {
		t.Fatalf("roundtrip mismatch: got %+v, want %+v", decoded, in)
	}
}
