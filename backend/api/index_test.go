package handler

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestVercelRewritePathRestoration(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/api/index?__path=v1/health", nil)
	rec := httptest.NewRecorder()
	Handler(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK via Vercel rewrite, got %d: %s", rec.Code, rec.Body.String())
	}
}
