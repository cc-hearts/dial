package app

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"dial/backend/internal/model"
	"dial/backend/internal/store"
)

const (
	maxBodyBytes = 4 << 20 // 4 MiB
	tokenTTL     = 7 * 24 * time.Hour
)

type Server struct {
	store          store.Store
	tokenSecret    []byte
	allowedOrigins map[string]struct{}
	mux            *http.ServeMux
}

func NewServer(st store.Store, tokenSecret string, allowedOrigins []string) *Server {
	if tokenSecret == "" {
		tokenSecret = "dial-local-dev-secret-change-in-production"
	}
	originSet := make(map[string]struct{}, len(allowedOrigins))
	for _, o := range allowedOrigins {
		o = strings.TrimSpace(o)
		if o != "" {
			originSet[o] = struct{}{}
		}
	}
	s := &Server{
		store:          st,
		tokenSecret:    []byte(tokenSecret),
		allowedOrigins: originSet,
		mux:            http.NewServeMux(),
	}
	s.routes()
	return s
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Baseline security headers for API responses.
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Cache-Control", "no-store")

	origin := r.Header.Get("Origin")
	if origin != "" && s.isAllowedOrigin(origin) {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Vary", "Origin")
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	}
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	s.mux.ServeHTTP(w, r)
}

func (s *Server) isAllowedOrigin(origin string) bool {
	if len(s.allowedOrigins) > 0 {
		_, ok := s.allowedOrigins[origin]
		return ok
	}
	u, err := url.Parse(origin)
	if err != nil || u.Scheme != "http" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.ForceQuery || strings.Contains(origin, "#") {
		return false
	}
	host := u.Hostname()
	if host != "localhost" && host != "127.0.0.1" {
		return false
	}
	if u.Host == host {
		return true
	}
	port, err := strconv.Atoi(u.Port())
	return err == nil && port >= 0 && port <= 65535 && u.Host == host+":"+u.Port()
}

func (s *Server) routes() {
	s.mux.HandleFunc("GET /api/v1/health", s.handleHealth)
	s.mux.HandleFunc("POST /api/v1/auth/register", s.handleRegister)
	s.mux.HandleFunc("POST /api/v1/auth/prelogin", s.handlePrelogin)
	s.mux.HandleFunc("POST /api/v1/auth/login", s.handleLogin)
	s.mux.HandleFunc("POST /api/v1/auth/recover/init", s.handleRecoverInit)
	s.mux.HandleFunc("POST /api/v1/auth/recover/complete", s.handleRecoverComplete)
	s.mux.HandleFunc("POST /api/v1/auth/password", s.withAuth(s.handleChangePassword))
	s.mux.HandleFunc("GET /api/v1/vault/items", s.withAuth(s.handleListItems))
	s.mux.HandleFunc("POST /api/v1/vault/items/sync", s.withAuth(s.handleSyncItems))
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status": "ok",
		"store":  s.store.Mode(),
		"time":   time.Now().UnixMilli(),
	})
}

type registerReq struct {
	Email            string          `json:"email"`
	AuthHash         string          `json:"authHash"`
	RecoveryAuthHash string          `json:"recoveryAuthHash"`
	SaltKDF          string          `json:"saltKdf"`
	SaltRecovery     string          `json:"saltRecovery"`
	KDFParams        model.KDFParams `json:"kdfParams"`
	EncDEKPwd        string          `json:"encDekPwd"`
	EncDEKRec        string          `json:"encDekRec"`
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	var req registerReq
	if err := decodeJSON(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if email == "" || !strings.Contains(email, "@") {
		writeErr(w, http.StatusBadRequest, "valid email is required")
		return
	}
	if req.AuthHash == "" || req.RecoveryAuthHash == "" || req.SaltKDF == "" || req.SaltRecovery == "" || req.EncDEKPwd == "" || req.EncDEKRec == "" {
		writeErr(w, http.StatusBadRequest, "missing required zero-knowledge key material")
		return
	}

	authStored, err := bcrypt.GenerateFromPassword([]byte(req.AuthHash), bcrypt.DefaultCost)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "failed to hash auth verifier")
		return
	}
	recStored, err := bcrypt.GenerateFromPassword([]byte(req.RecoveryAuthHash), bcrypt.DefaultCost)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "failed to hash recovery verifier")
		return
	}

	now := time.Now().UnixMilli()
	user := &model.User{
		ID:               randomID(),
		Email:            email,
		AuthHashStored:   string(authStored),
		RecoveryAuthHash: string(recStored),
		SaltKDF:          req.SaltKDF,
		SaltRecovery:     req.SaltRecovery,
		KDFParams:        req.KDFParams,
		EncDEKPwd:        req.EncDEKPwd,
		EncDEKRec:        req.EncDEKRec,
		CreatedAt:        now,
		UpdatedAt:        now,
	}

	if err := s.store.CreateUser(r.Context(), user); err != nil {
		if errors.Is(err, store.ErrUserExists) {
			writeErr(w, http.StatusConflict, "account already exists")
			return
		}
		log.Printf("create user failed: %v", err)
		writeErr(w, http.StatusInternalServerError, "failed to create user")
		return
	}

	token, err := signToken(s.tokenSecret, user.ID, user.Email, tokenTTL)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "failed to sign session token")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"token":        token,
		"userId":       user.ID,
		"email":        user.Email,
		"saltKdf":      user.SaltKDF,
		"saltRecovery": user.SaltRecovery,
		"kdfParams":    user.KDFParams,
		"encDekPwd":    user.EncDEKPwd,
	})
}

func (s *Server) handlePrelogin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	u, err := s.store.GetUserByEmail(r.Context(), req.Email)
	if err != nil {
		if errors.Is(err, store.ErrUserNotFound) {
			writeErr(w, http.StatusNotFound, "account not found")
			return
		}
		writeErr(w, http.StatusInternalServerError, "failed to query user")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"saltKdf":   u.SaltKDF,
		"kdfParams": u.KDFParams,
	})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email    string `json:"email"`
		AuthHash string `json:"authHash"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	u, err := s.store.GetUserByEmail(r.Context(), req.Email)
	if err != nil {
		writeErr(w, http.StatusUnauthorized, "invalid email or master password")
		return
	}
	if err := bcrypt.CompareHashAndPassword([]byte(u.AuthHashStored), []byte(req.AuthHash)); err != nil {
		writeErr(w, http.StatusUnauthorized, "invalid email or master password")
		return
	}
	token, err := signToken(s.tokenSecret, u.ID, u.Email, tokenTTL)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "failed to sign session token")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"token":        token,
		"userId":       u.ID,
		"email":        u.Email,
		"saltKdf":      u.SaltKDF,
		"saltRecovery": u.SaltRecovery,
		"kdfParams":    u.KDFParams,
		"encDekPwd":    u.EncDEKPwd,
	})
}

func (s *Server) handleRecoverInit(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	u, err := s.store.GetUserByEmail(r.Context(), req.Email)
	if err != nil {
		if errors.Is(err, store.ErrUserNotFound) {
			writeErr(w, http.StatusNotFound, "account not found")
			return
		}
		writeErr(w, http.StatusInternalServerError, "failed to load recovery payload")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"userId":       u.ID,
		"saltRecovery": u.SaltRecovery,
		"encDekRec":    u.EncDEKRec,
	})
}

func (s *Server) handleRecoverComplete(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email            string          `json:"email"`
		RecoveryAuthHash string          `json:"recoveryAuthHash"`
		NewAuthHash      string          `json:"newAuthHash"`
		NewSaltKDF       string          `json:"newSaltKdf"`
		NewKDFParams     model.KDFParams `json:"newKdfParams"`
		NewEncDEKPwd     string          `json:"newEncDekPwd"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if req.RecoveryAuthHash == "" || req.NewAuthHash == "" || req.NewSaltKDF == "" || req.NewEncDEKPwd == "" {
		writeErr(w, http.StatusBadRequest, "missing required recovery parameters")
		return
	}
	u, err := s.store.GetUserByEmail(r.Context(), req.Email)
	if err != nil {
		writeErr(w, http.StatusUnauthorized, "invalid recovery credentials")
		return
	}
	if err := bcrypt.CompareHashAndPassword([]byte(u.RecoveryAuthHash), []byte(req.RecoveryAuthHash)); err != nil {
		writeErr(w, http.StatusUnauthorized, "recovery phrase verification failed")
		return
	}

	newAuthStored, err := bcrypt.GenerateFromPassword([]byte(req.NewAuthHash), bcrypt.DefaultCost)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "failed to hash new verifier")
		return
	}
	now := time.Now().UnixMilli()
	if err := s.store.UpdatePasswordAuth(r.Context(), u.ID, string(newAuthStored), req.NewSaltKDF, req.NewKDFParams, req.NewEncDEKPwd, now); err != nil {
		log.Printf("recover update password auth failed: %v", err)
		writeErr(w, http.StatusInternalServerError, "failed to update password wrapper")
		return
	}

	token, err := signToken(s.tokenSecret, u.ID, u.Email, tokenTTL)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "failed to sign session token")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"token":        token,
		"userId":       u.ID,
		"email":        u.Email,
		"saltKdf":      req.NewSaltKDF,
		"saltRecovery": u.SaltRecovery,
		"kdfParams":    req.NewKDFParams,
		"encDekPwd":    req.NewEncDEKPwd,
	})
}

func (s *Server) handleChangePassword(w http.ResponseWriter, r *http.Request, claims *tokenClaims) {
	var req struct {
		CurrentAuthHash string          `json:"currentAuthHash"`
		NewAuthHash     string          `json:"newAuthHash"`
		NewSaltKDF      string          `json:"newSaltKdf"`
		NewKDFParams    model.KDFParams `json:"newKdfParams"`
		NewEncDEKPwd    string          `json:"newEncDekPwd"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	u, err := s.store.GetUserByID(r.Context(), claims.UserID)
	if err != nil {
		writeErr(w, http.StatusUnauthorized, "user not found")
		return
	}
	if err := bcrypt.CompareHashAndPassword([]byte(u.AuthHashStored), []byte(req.CurrentAuthHash)); err != nil {
		writeErr(w, http.StatusUnauthorized, "current master password is incorrect")
		return
	}
	newAuthStored, err := bcrypt.GenerateFromPassword([]byte(req.NewAuthHash), bcrypt.DefaultCost)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "failed to hash new verifier")
		return
	}
	if err := s.store.UpdatePasswordAuth(r.Context(), u.ID, string(newAuthStored), req.NewSaltKDF, req.NewKDFParams, req.NewEncDEKPwd, time.Now().UnixMilli()); err != nil {
		log.Printf("change password update auth failed: %v", err)
		writeErr(w, http.StatusInternalServerError, "failed to update password")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "updated"})
}

func (s *Server) handleListItems(w http.ResponseWriter, r *http.Request, claims *tokenClaims) {
	var since int64
	if raw := r.URL.Query().Get("since"); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
			since = parsed
		}
	}
	items, err := s.store.ListItems(r.Context(), claims.UserID, since)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "failed to list vault items")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":     items,
		"serverNow": time.Now().UnixMilli(),
	})
}

func (s *Server) handleSyncItems(w http.ResponseWriter, r *http.Request, claims *tokenClaims) {
	var req struct {
		Items []model.VaultItem `json:"items"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	for _, it := range req.Items {
		if it.ID == "" {
			writeErr(w, http.StatusBadRequest, "item id is required")
			return
		}
		if !it.Deleted && (it.Ciphertext == "" || it.Nonce == "") {
			writeErr(w, http.StatusBadRequest, "ciphertext and nonce are required")
			return
		}
	}
	res, err := s.store.SyncItems(r.Context(), claims.UserID, req.Items)
	if err != nil {
		log.Printf("sync vault items failed: %v", err)
		writeErr(w, http.StatusInternalServerError, "failed to sync vault items")
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) withAuth(next func(http.ResponseWriter, *http.Request, *tokenClaims)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		authHeader := r.Header.Get("Authorization")
		if !strings.HasPrefix(authHeader, "Bearer ") {
			writeErr(w, http.StatusUnauthorized, "missing bearer token")
			return
		}
		claims, err := verifyToken(s.tokenSecret, strings.TrimPrefix(authHeader, "Bearer "))
		if err != nil {
			writeErr(w, http.StatusUnauthorized, err.Error())
			return
		}
		next(w, r, claims)
	}
}

func decodeJSON(r *http.Request, dst any) error {
	defer r.Body.Close()
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(dst); err != nil {
		return errors.New("invalid JSON request body")
	}
	var extra any
	if err := dec.Decode(&extra); err != io.EOF {
		return errors.New("invalid JSON request body")
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func randomID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	return hex.EncodeToString(b[:])
}

// InitStoreFromEnv creates a PostgresStore when DATABASE_URL is set (Vercel + Neon/Postgres),
// or falls back to a local JSON file store for instant zero-config local development.
func InitStoreFromEnv(ctx context.Context, databaseURL, localFilePath string) (store.Store, error) {
	if strings.TrimSpace(databaseURL) != "" {
		return store.NewPostgresStore(ctx, databaseURL)
	}
	return store.NewFileStore(localFilePath)
}
