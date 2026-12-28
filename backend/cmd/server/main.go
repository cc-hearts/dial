package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"dial/backend/internal/app"
)

func main() {
	ctx := context.Background()
	localPath := os.Getenv("LOCAL_STORE_PATH")
	if localPath == "" {
		localPath = "./data/dial-cloud.json"
	}

	dbURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dbURL == "" {
		dbURL = strings.TrimSpace(os.Getenv("POSTGRES_URL"))
	}
	if dbURL == "" && os.Getenv("VERCEL") != "" {
		log.Fatal("DATABASE_URL or POSTGRES_URL must be configured on Vercel")
	}

	st, err := app.InitStoreFromEnv(ctx, dbURL, localPath)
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

	log.Printf("Dial Go cloud backend listening on :%s (store=%s)", port, st.Mode())
	if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("server error: %v", err)
	}
}
