<div align="center">

# Dial

**A lightweight, zero-knowledge personal password & 2FA (TOTP) desktop vault with Web3-style 12-word recovery.**

English | [简体中文](./README.zh-CN.md)

</div>

---

## Overview

**Dial** is built for individuals who want a fast, minimal, self-hostable password and authenticator manager without sacrificing cryptographic rigor.

- **Desktop client**: Pure Go + OS native WebView via [MyGo](https://mygo.run), paired with **React 19 + shadcn/ui + Tailwind CSS**.
- **Cloud sync backend**: Minimal **Go** API deployable directly to **Vercel Serverless Functions + Neon PostgreSQL** (with automatic zero-config local file storage for development).
- **Zero-knowledge guarantee**: Master passwords, recovery phrases, and vault entries never leave the client in plaintext. The cloud server stores only authenticated ciphertexts and wrapped keys.

---

## Key Features

- **Unified Password & 2FA (TOTP) Entries** — Manage site logins alongside RFC 6238 time-based one-time passcodes (SHA1 / SHA256 / SHA512, 6 or 8 digits) with a live 30-second countdown dial and one-click copy.
- **Quick `otpauth://` Import** — Paste standard `otpauth://totp/...` QR URI strings to auto-fill issuer, account, secret, and parameters.
- **Web3-Style BIP-39 Recovery Key** — Registration generates a 12-word BIP-39 mnemonic (with offline recovery kit export and word-verification check). If you forget your master password, recover your original Data Encryption Key (`DEK`) and set a new master password without re-encrypting your vault.
- **Built-in Password Generator & Readability** — Cryptographically random password generator (`crypto/rand`), syntax-highlighted password display (letters, digits, and symbols visually distinguished), strength indicator, and automatic clipboard clearing after 20 seconds.
- **Offline-Resilient & Portable** — Encrypted local cache allows unlocking even when offline, plus one-click encrypted JSON snapshot export.
- **Keyboard-First Desktop UX** — Light & dark themes, `⌘K` / `Ctrl+K` instant search, `⌘N` / `Ctrl+N` new entry, `#tag` filtering, and favorites.

---

## Zero-Knowledge Architecture

Dial uses **envelope encryption** with domain-separated key derivation:

```text
Master Password ──▶ Argon2id(salt_kdf) ──▶ HKDF-SHA256 ─┬─▶ AuthHash (sent to server, bcrypt-hashed)
                                                        └─▶ KEK_pwd  (client RAM only) ──▶ Wraps DEK #1

12-Word BIP-39  ──▶ BIP39 Seed         ──▶ HKDF-SHA256 ─┬─▶ RecoveryAuthHash (proves recovery ownership)
                                                        └─▶ KEK_rec  (client RAM only) ──▶ Wraps DEK #2

Vault Entry (Password + TOTP JSON) ──▶ AES-256-GCM(DEK, random nonce, AAD = userId:itemId) ──▶ Cloud DB
```

| Layer | Primitive | Notes |
| :--- | :--- | :--- |
| Password KDF | `Argon2id` (64 MiB, 3 iters, 1 lane) | Resistant to GPU/ASIC brute force |
| Key Separation | `HKDF-SHA256` | Prevents server from ever seeing raw master password or KEK |
| Recovery Key | `BIP-39` (128-bit / 12 English words) | Checksum-validated mnemonic, zero blockchain dependency |
| Encryption | `AES-256-GCM` | Per-item random 96-bit nonce + `userId:itemId` AAD binding |
| 2FA Codes | `RFC 6238 TOTP` | Computed 100% offline in Go |
| Memory Hygiene | `ZeroBytes` on lock | Wipes raw `DEK` and decrypted entries from RAM |

### Decrypting an Encrypted Backup Offline

The `dial-encrypted-backup-*.json` file from **Settings → Export encrypted backup** contains **ciphertext and a DEK wrapped by your master password**, never plaintext. To decrypt it offline you need your **master password** and Node.js ≥ 24.7 (zero npm dependencies):

```bash
node scripts/decrypt-backup.mjs ~/Desktop/dial-encrypted-backup-2026-12-29.json
# Prompts for the master password with hidden input and writes *.decrypted.json (mode 0600)
# Custom output path: node scripts/decrypt-backup.mjs backup.json out.json
```

Steps (identical to `desktop/internal/crypto/crypto.go`):

1. `masterKey = Argon2id(password, saltKdf, iterations, memoryKiB, parallelism)` from `kdfParams`.
2. `KEK_pwd = HKDF-SHA256(masterKey, salt=saltKdf, info="dial-kek-pwd-v1", len=32)`.
3. Unwrap `encDekPwd`: base64-decoded bytes are `nonce(12B) || ciphertext||tag`, AES-256-GCM under `KEK_pwd` with AAD `"dial-dek-wrap-v1"`, yielding the 32-byte `DEK`.
4. Decrypt each `items` entry (skipping `deleted: true` tombstones): `nonce` is a separate base64 12-byte nonce, `ciphertext` is `ciphertext||tag`, AES-256-GCM AAD is `"<userId>:<item.id>"` (`userId` from top-level `userId`; pass `--user-id` for older exports without it).

> Backups do not embed `encDekRec` (the recovery-mnemonic-wrapped DEK is server-side only), so decrypt offline with your **master password**. If you forgot it, reset it via the 12-word recovery phrase first.

---

## Project Structure

```text
.
├── backend/                     # Go cloud sync backend (Vercel Serverless + Neon Postgres)
│   ├── api/index.go             # Vercel Go Serverless entrypoint
│   ├── cmd/server/main.go       # Standalone local server (:8787)
│   ├── internal/
│   │   ├── app/                 # HTTP handlers, HMAC session tokens, security headers
│   │   ├── model/               # Zero-knowledge user & ciphertext item schemas
│   │   └── store/               # PostgreSQL (pgx/v5) & local JSON file fallback
│   ├── migrations/001_init.sql  # PostgreSQL schema
│   ├── vercel.json              # Vercel routing config
│   └── .env.example
├── desktop/                     # MyGo + React 19 + shadcn/ui desktop client
    ├── main.go                  # Native WebView window & Go service bindings
    ├── mygo.config.ts           # MyGo app & build configuration
    ├── internal/
    │   ├── crypto/              # Argon2id, HKDF, AES-256-GCM, BIP-39, password generator
    │   ├── totp/                # RFC 6238 TOTP generator & otpauth:// URI parser
    │   ├── syncclient/          # Cloud API client
    │   └── vault/               # Vault service & encrypted local cache
    └── src/                     # React 19 + TypeScript + shadcn/ui
└── scripts/
    └── decrypt-backup.mjs       # Zero-dependency offline backup decryptor (Node ≥ 24.7)
```

---

## Quick Start (Local Development)

### Prerequisites

- **Go** `1.27.3+` (required by MyGo; Go toolchain auto-downloads if needed)
- **Bun** `1.1+` (for Vite + React frontend)

### 1. Start the Go Cloud Backend

Without `DATABASE_URL`, the server automatically persists encrypted data to `./data/dial-cloud.json`:

```bash
cd backend
go run ./cmd/server
# Listening on http://127.0.0.1:8787 (store=local-file)
```

### 2. Start the Dial Desktop App

```bash
cd desktop
bun install
bun run dev
```

MyGo will compile the native desktop app, start Vite with hot reload, and open the **Dial** window automatically.

### 3. Run Tests

```bash
# Backend tests
cd backend && go test -v ./...

# Desktop crypto, TOTP, and build checks
cd desktop && go test -v ./... && bun run build:web
```

---

## Deploy Backend to Vercel + Neon PostgreSQL

1. Create a free PostgreSQL database on [Neon](https://neon.tech) (or via Vercel Storage) and copy its connection string (`DATABASE_URL`, including `?sslmode=require`).
2. Import this repository into [Vercel](https://vercel.com) and set **Root Directory** to `backend`.
3. Add the following **Environment Variables** in Vercel Project Settings:
   - `DATABASE_URL`: `postgres://user:password@ep-xxx.neon.tech/neondb?sslmode=require`
   - `TOKEN_SECRET`: A 32+ byte random secret (e.g. `openssl rand -hex 32`)
   - `ALLOWED_ORIGINS` *(optional)*: Comma-separated allowed origins if accessing from a browser
4. Deploy. Tables (`users`, `vault_items`) are created automatically on first request (or you can run `backend/migrations/001_init.sql` manually).
5. In **Dial**, click the cloud node pill on the login screen (or open **Settings**) and point the server URL to `https://<your-project>.vercel.app`.

---

## Building a Standalone Desktop App

```bash
cd desktop
bun run build
```

Packaged binaries (e.g. `.app` / `.dmg` on macOS) are output to `desktop/build/`.

---

## License

MIT
