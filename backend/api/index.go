package handler

import (
	"context"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"

	"keyvault/backend/internal/app"
)

var (
	once    sync.Once
	srv     http.Handler
	initErr error
)

func initServer() {
	ctx := context.Background()
	st, err := app.InitStoreFromEnv(ctx, os.Getenv("DATABASE_URL"), "/tmp/keyvault-cloud.json")
	if err != nil {
		initErr = err
		log.Printf("keyvault backend init failed: %v", err)
		return
	}
	origins := strings.Split(os.Getenv("ALLOWED_ORIGINS"), ",")
	srv = app.NewServer(st, os.Getenv("TOKEN_SECRET"), origins)
}

// Handler is the Vercel Go Serverless Function entrypoint mapped via vercel.json.
func Handler(w http.ResponseWriter, r *http.Request) {
	once.Do(initServer)
	if initErr != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"error":"backend storage initialization failed"}`))
		return
	}
	srv.ServeHTTP(w, r)
}
