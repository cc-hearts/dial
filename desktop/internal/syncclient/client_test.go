package syncclient

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestClientBaseURL(t *testing.T) {
	client := New(" http://localhost:8787/// ")
	if got := client.BaseURL(); got != "http://localhost:8787" {
		t.Fatalf("BaseURL = %q", got)
	}
	client.SetBaseURL(" https://example.com/ ")
	if got := client.BaseURL(); got != "https://example.com" {
		t.Fatalf("updated BaseURL = %q", got)
	}
	client.SetBaseURL(" ")
	if _, err := client.Health(context.Background()); err == nil || err.Error() != "cloud server URL is not configured" {
		t.Fatalf("unexpected empty URL error: %v", err)
	}
}

func TestRequestUsesBaseURLSnapshot(t *testing.T) {
	const original = "http://original.example"
	client := New(original)
	requested := make(chan string, 1)
	release := make(chan struct{})
	var once sync.Once
	unblock := func() { once.Do(func() { close(release) }) }
	defer unblock()
	client.http.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		requested <- r.URL.String()
		<-release
		return nil, errors.New("connection failed")
	})
	done := make(chan error, 1)
	go func() {
		_, err := client.Health(context.Background())
		done <- err
	}()
	if got := <-requested; got != original+"/api/v1/health" {
		t.Fatalf("request URL = %q", got)
	}
	client.SetBaseURL("http://switched.example")
	unblock()
	if err := <-done; err == nil || !strings.HasPrefix(err.Error(), "cannot reach cloud server ("+original+"):") {
		t.Fatalf("request error did not retain original node: %v", err)
	}
}

func TestConcurrentBaseURLAccess(t *testing.T) {
	client := New("http://first.example")
	client.http.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "first.example" && r.URL.Host != "second.example" {
			t.Errorf("unexpected request host: %q", r.URL.Host)
		}
		return &http.Response{
			StatusCode: http.StatusOK,
			Body:       io.NopCloser(strings.NewReader(`{"status":"ok","store":"test"}`)),
			Header:     make(http.Header),
		}, nil
	})
	var wg sync.WaitGroup
	for worker := range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 100 {
				if worker == 0 {
					client.SetBaseURL("http://second.example/")
					client.SetBaseURL("http://first.example/")
					continue
				}
				if got := client.BaseURL(); got != "http://first.example" && got != "http://second.example" {
					t.Errorf("unexpected BaseURL: %q", got)
				}
				if _, err := client.Health(context.Background()); err != nil {
					t.Error(err)
					return
				}
			}
		}()
	}
	wg.Wait()
}

func TestSyncItemsRequestAndResponse(t *testing.T) {
	item := CloudItem{ID: "item", Ciphertext: "encrypted", Nonce: "nonce", Version: 1}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/api/v1/vault/items/sync" || r.Header.Get("Authorization") != "Bearer test-token" || r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("unexpected sync request: %s %s", r.Method, r.URL.Path)
		}
		var req struct {
			Items []CloudItem `json:"items"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.Items) != 1 || req.Items[0] != item {
			t.Errorf("unexpected sync body: %+v, err=%v", req, err)
		}
		_ = json.NewEncoder(w).Encode(SyncItemsResp{Synced: []CloudItem{item}, ServerNow: 123})
	}))
	defer server.Close()
	response, err := New(server.URL).SyncItems(context.Background(), "test-token", []CloudItem{item})
	if err != nil || response == nil || len(response.Synced) != 1 || response.Synced[0] != item || response.ServerNow != 123 {
		t.Fatalf("unexpected sync response: %+v, err=%v", response, err)
	}
}

func TestClientResponseErrors(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		body   string
		want   string
	}{
		{"server message", http.StatusUnauthorized, `{"error":"invalid credentials"}`, "invalid credentials"},
		{"non JSON error", http.StatusBadGateway, "unavailable", "server error (502)"},
		{"invalid response", http.StatusOK, "invalid JSON", "decode server response:"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = io.WriteString(w, tc.body)
			}))
			defer server.Close()
			if _, err := New(server.URL).Health(context.Background()); err == nil || !strings.HasPrefix(err.Error(), tc.want) {
				t.Fatalf("unexpected response error: %v", err)
			}
		})
	}
}
