package handler

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"

	"dial/backend/internal/app"
)

var (
	once    sync.Once
	srv     http.Handler
	initErr error
)

func initServer() {
	ctx := context.Background()
	dbURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dbURL == "" {
		// Vercel Storage / Neon integrations often inject POSTGRES_URL automatically.
		dbURL = strings.TrimSpace(os.Getenv("POSTGRES_URL"))
	}
	if dbURL == "" && os.Getenv("VERCEL") != "" {
		initErr = errors.New("DATABASE_URL or POSTGRES_URL must be configured on Vercel")
		log.Printf("dial backend init failed: %v", initErr)
		return
	}

	st, err := app.InitStoreFromEnv(ctx, dbURL, "/tmp/dial-cloud.json")
	if err != nil {
		initErr = err
		log.Printf("dial backend init failed: %v", err)
		return
	}
	origins := strings.Split(os.Getenv("ALLOWED_ORIGINS"), ",")
	srv = app.NewServer(st, os.Getenv("TOKEN_SECRET"), origins)
}

// Handler is the Vercel Go Serverless Function entrypoint mapped via vercel.json.
func Handler(w http.ResponseWriter, r *http.Request) {
	once.Do(initServer)
	if initErr != nil {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"error":"` + initErr.Error() + `"}`))
		return
	}

	// Restore original /api/... path when Vercel rewrites /api/:path* -> /api/index?__path=:path*.
	if r.URL.Path == "/api/index" || r.URL.Path == "/api/index.go" {
		q := r.URL.Query()
		if subPath := strings.TrimLeft(q.Get("__path"), "/"); subPath != "" {
			q.Del("__path")
			r.URL.Path = "/api/" + subPath
			r.URL.RawQuery = q.Encode()
		}
	}

	srv.ServeHTTP(w, r)
}
