package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"keyvault/backend/internal/app"
)

func main() {
	ctx := context.Background()
	localPath := os.Getenv("LOCAL_STORE_PATH")
	if localPath == "" {
		localPath = "./data/keyvault-cloud.json"
	}

	st, err := app.InitStoreFromEnv(ctx, os.Getenv("DATABASE_URL"), localPath)
	if err != nil {
		log.Fatalf("init storage: %v", err)
	}
	defer st.Close()

	port := os.Getenv("PORT")
	if port == "" {
		port = "8787"
	}

	origins := strings.Split(os.Getenv("ALLOWED_ORIGINS"), ",")
	srv := app.NewServer(st, os.Getenv("TOKEN_SECRET"), origins)

	httpServer := &http.Server{
		Addr:              ":" + port,
		Handler:           srv,
		ReadHeaderTimeout: 10 * time.Second,
	}

	log.Printf("KeyVault Go cloud backend listening on http://127.0.0.1:%s (store=%s)", port, st.Mode())
	if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("server error: %v", err)
	}
}
