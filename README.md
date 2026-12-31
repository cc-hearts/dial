<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./desktop/resources/icon-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./desktop/resources/icon.png" />
  <img src="./desktop/resources/icon.png" width="112" height="112" alt="Dial Logo" />
</picture>

# Dial

**Lightweight, zero-knowledge password & 2FA (TOTP) desktop vault with 12-word BIP-39 recovery.**

Go 1.27+ · React 19 · MyGo · Zero-Knowledge · MIT

English · [简体中文](./README.zh-CN.md) · [Landing Page](./docs/)

</div>

---

## Why Dial

**Dial** brings everyday logins and 30-second 2FA codes into a single, fast, self-hostable desktop vault—without bloated subscriptions or cloud trust.

- **Native-feeling desktop app** — Built with [MyGo](https://mygo.run) (Pure Go + OS WebView) and **React 19 + shadcn/ui + Tailwind CSS**.
- **True zero-knowledge** — Master passwords, 12-word recovery phrases, and vault entries are derived and encrypted locally. The sync backend only ever sees authenticated ciphertexts and wrapped keys.
- **Zero-ops self-hosting** — Minimal Go API ready for **Vercel Serverless Functions + Neon PostgreSQL**, with automatic local JSON persistence for development.

---

## Landing Page

The repository ships a **pure static landing page** in [`docs/`](./docs/) — plain HTML + CSS + vanilla JS, **zero build step and zero external CDN requests** (works offline and respects visitor privacy). It includes bilingual pages, Liquid Glass light/dark themes, and an interactive RFC 6238 TOTP vault preview.

- **Pages**: [`docs/index.html`](./docs/index.html) (English) · [`docs/zh-CN.html`](./docs/zh-CN.html) (简体中文)
- **Note**: GitHub's repository file view shows HTML source. Open the files locally or enable GitHub Pages below to view the rendered site.

<div align="center">
  <a href="./docs/index.html">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/screenshot-en-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset="./docs/assets/screenshot-en-light.png" />
      <img src="./docs/assets/screenshot-en-light.png" width="960" alt="Dial Landing Page Preview" />
    </picture>
  </a>
</div>

**Local preview**

```bash
# Open docs/index.html or docs/zh-CN.html directly in a browser, or serve over HTTP:
python3 -m http.server 8080 --directory docs
# or: npx serve docs
# http://localhost:8080 (English) · http://localhost:8080/zh-CN.html (简体中文)
```

**Publish with GitHub Pages (no CI workflow required)**

1. Push `docs/` to `master`.
2. Open **GitHub repo → Settings → Pages → Build and deployment**.
3. Under **Source**, choose **Deploy from a branch**, select branch `master` and folder **`/docs`**, then click **Save** (`docs/.nojekyll` is already included).
4. Once deployed, the site is live at `https://cc-hearts.github.io/dial/` (English) and `https://cc-hearts.github.io/dial/zh-CN.html` (简体中文).

---

## Features

| | |
| :--- | :--- |
| **Unified Passwords & 2FA** | Store credentials alongside RFC 6238 TOTP codes (SHA1 / SHA256 / SHA512, 6 or 8 digits) with a live 30-second countdown dial and one-click copy. |
| **Instant `otpauth://` Import** | Paste any `otpauth://totp/...` URI to auto-populate issuer, account, Base32 secret, and algorithm parameters. |
| **12-Word BIP-39 Recovery** | Generates a checksummed 12-word recovery phrase on signup (with offline recovery kit export & verification). Recover your original `DEK` and reset your master password without re-encrypting cloud data. |
| **Strong Password Generator** | `crypto/rand` password generator, syntax-colored character readability (`0/O`, `1/l`), strength meter, and 20-second automatic clipboard clearing. |
| **Offline-First & Portable** | Unlock and generate TOTP codes offline via encrypted local cache, and export zero-plaintext encrypted JSON backups anytime. |
| **Keyboard-First UX** | Light & dark themes, `⌘K` / `Ctrl+K` instant search, `⌘N` / `Ctrl+N` quick create, `#tag` filters, and favorites. |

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

| Layer | Primitive | Purpose |
| :--- | :--- | :--- |
| Password KDF | `Argon2id` (64 MiB, 3 iters, 1 lane) | GPU / ASIC brute-force resistance |
| Key Separation | `HKDF-SHA256` | Keeps raw master password and KEK strictly off the server |
| Recovery Key | `BIP-39` (128-bit / 12 English words) | Checksum-validated mnemonic, zero blockchain dependency |
| Data Encryption | `AES-256-GCM` | Per-item 96-bit random nonce + `userId:itemId` AAD binding |
| 2FA Generation | `RFC 6238 TOTP` | 100% offline computation in Go |
| Memory Hygiene | `ZeroBytes` on lock | Wipes raw `DEK` and decrypted entries from RAM |

<details>
<summary><strong>Offline Encrypted Backup Decryption (Zero-Dependency)</strong></summary>

<br />

The `dial-encrypted-backup-*.json` file exported from **Settings → Export encrypted backup** contains only ciphertext and the master-password-wrapped DEK—never plaintext. Decrypt it offline with your **master password** and Node.js ≥ 24.7 (no npm packages required):

```bash
node scripts/decrypt-backup.mjs ~/Desktop/dial-encrypted-backup-2026-12-29.json
# Prompts for master password (hidden input) and writes *.decrypted.json (mode 0600)
# Custom output path: node scripts/decrypt-backup.mjs backup.json out.json
```

Algorithm (matches `desktop/internal/crypto/crypto.go`):

1. `masterKey = Argon2id(password, saltKdf, iterations, memoryKiB, parallelism)` from `kdfParams`.
2. `KEK_pwd = HKDF-SHA256(masterKey, salt=saltKdf, info="dial-kek-pwd-v1", len=32)`.
3. Unwrap `encDekPwd`: base64-decoded bytes are `nonce(12B) || ciphertext||tag`, AES-256-GCM under `KEK_pwd` with AAD `"dial-dek-wrap-v1"`, yielding the 32-byte `DEK`.
4. Decrypt each `items` entry (skipping `deleted: true` tombstones): `nonce` is a separate base64 12-byte nonce, `ciphertext` is `ciphertext||tag`, AES-256-GCM AAD is `"<userId>:<item.id>"` (`userId` from top-level `userId`; pass `--user-id` for older exports without it).

> Backups do not embed `encDekRec` (the recovery-wrapped DEK stays server-side), so offline decryption uses your **master password**. If forgotten, recover your vault with the 12-word phrase first.

</details>

---

## Project Structure

```text
.
├── backend/                     # Go cloud sync API (Vercel Serverless + Neon Postgres)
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
│   ├── main.go                  # Native WebView window & Go service bindings
│   ├── mygo.config.ts           # MyGo app & packaging config
│   ├── resources/icon.png       # Application icon
│   ├── internal/
│   │   ├── crypto/              # Argon2id, HKDF, AES-256-GCM, BIP-39, password generator
│   │   ├── totp/                # RFC 6238 TOTP generator & otpauth:// URI parser
│   │   ├── syncclient/          # Cloud sync HTTP client
│   │   └── vault/               # Vault service & encrypted local cache
│   └── src/                     # React 19 + TypeScript + shadcn/ui frontend
├── docs/                        # Pure static landing page (zero build, bilingual)
│   ├── index.html               # English landing page
│   ├── zh-CN.html               # Simplified Chinese landing page
│   ├── styles.css               # Shared Liquid Glass light/dark styles
│   ├── script.js                # Theme toggle, RFC 6238 TOTP demo, copy helpers
│   ├── shader.js                # WebGL satin light-field shader
│   └── assets/                  # Logos & README preview screenshots
└── scripts/
    └── decrypt-backup.mjs       # Zero-dependency offline backup decryptor (Node ≥ 24.7)
```

---

## Quick Start

### Prerequisites

- **Go** `1.27.3+` (required by MyGo; Go toolchain auto-downloads if needed)
- **Bun** `1.1+` (for Vite & React frontend)

### 1. Run the Go Sync Backend

Without `DATABASE_URL`, encrypted data is persisted automatically to `./data/dial-cloud.json`:

```bash
cd backend
go run ./cmd/server
# Listening on http://127.0.0.1:8787 (store=local-file)
```

### 2. Run the Desktop Client

```bash
cd desktop
bun install
bun run dev
```

MyGo compiles the native desktop binary, starts Vite hot reload, and launches **Dial**.

### 3. Tests & Build Verification

```bash
# Backend unit tests
cd backend && go test -v ./...

# Desktop crypto, TOTP tests & frontend build
cd desktop && go test -v ./... && bun run build:web
```

---

## Self-Host Backend (Vercel + Neon)

1. Create a free PostgreSQL database on [Neon](https://neon.tech) (or Vercel Storage) and copy `DATABASE_URL` (include `?sslmode=require`).
2. Import this repo into [Vercel](https://vercel.com) with **Root Directory** set to `backend`.
3. Configure **Environment Variables** in Vercel:
   - `DATABASE_URL`: `postgres://user:password@ep-xxx.neon.tech/neondb?sslmode=require`
   - `TOKEN_SECRET`: 32+ byte random secret (`openssl rand -hex 32`)
   - `ALLOWED_ORIGINS` *(optional)*: Comma-separated allowed origins
4. Deploy. Tables (`users`, `vault_items`) initialize automatically on first request (or apply `backend/migrations/001_init.sql` manually).
5. In **Dial**, switch the cloud node URL on the login screen (or in **Settings**) to `https://<your-project>.vercel.app`.

---

## Packaging

```bash
cd desktop
bun run build
```

Standalone binaries (e.g. `.app` / `.dmg` on macOS) are generated in `desktop/build/`.

---

## License

MIT
