# KeyVault — 轻量级零知识个人密码 & 动态码（2FA）管理工具

基于 **MyGo（Pure Go + 原生 WebView） + Vue 3 + Antdv Next** 构建的桌面端，搭配 **Go + Vercel Serverless + Neon PostgreSQL** 云端密文同步后端。

## 核心特性

1. **零知识端到端加密（方案 1：信封加密）**
   - 客户端本地用 `Argon2id` + `HKDF-SHA256` 从主密码派生出相互隔离的 `AuthHash`（仅用于登录校验）与 `KEK_pwd`（永不离开客户端）。
   - 随机生成 32 字节数据加密密钥 `DEK`，每条密码与 TOTP 密钥均使用 `AES-256-GCM`（绑定 `userId:itemId` AAD）加密后再上传云端。
2. **Web3 风格 12 词助记词恢复钥匙（BIP-39）**
   - 注册时本地生成 12 个英文单词助记词，通过 `HKDF` 派生 `KEK_rec` 和 `RecoveryAuthHash` 封装第二份 `DEK`。
   - 忘记主密码时，输入 12 词即可在本地解开原 `DEK` 并重设新主密码，**云端所有密码密文无需重加密**。
3. **正常密码管理 + 动态密码（RFC 6238 TOTP）**
   - 同一条目内同时管理站点账号、强密码与 30 秒刷新动态验证码。
   - 支持直接粘贴 `otpauth://totp/...` 二维码链接自动识别并填充。
   - 内置密码学随机强密码生成器、一键复制与剪贴板定时自动清理、离线缓存解锁与加密备份导出。

---

## 目录结构

```text
keyvault/
├── backend/                  # Go 云端后端（支持本地直接运行 & Vercel Serverless + Neon Postgres 部署）
│   ├── api/index.go          # Vercel Serverless Function 入口
│   ├── cmd/server/main.go    # 本地独立启动入口 (:8787)
│   ├── internal/             # HTTP API、HMAC Token、Postgres & 本地文件存储
│   ├── migrations/001_init.sql
│   └── vercel.json
└── desktop/                  # MyGo + Vue 3 + Antdv Next 桌面客户端
    ├── main.go               # MyGo 窗口与服务绑定
    ├── internal/
    │   ├── crypto/           # Argon2id + HKDF + AES-256-GCM + BIP-39 助记词
    │   ├── totp/             # RFC 6238 动态密码 & otpauth:// 解析
    │   ├── syncclient/       # 云端同步 HTTP 客户端
    │   └── vault/            # 暴露给 Vue 前端的 Vault Service
    └── src/                  # Vue 3 + TypeScript + antdv-next UI
```

---

## 快速本地运行（零配置）

### 1. 启动 Go 云端后端（本地默认自动使用 `./data/keyvault-cloud.json` 持久化）
```bash
cd backend
go run ./cmd/server
# 启动后监听 http://127.0.0.1:8787
```

### 2. 启动 MyGo 桌面客户端
```bash
cd desktop
bun run dev
```

---

## 部署后端到 Vercel + Neon PostgreSQL

1. 在 [Neon](https://neon.tech)（或 Vercel Storage → Neon）创建一个免费 PostgreSQL 数据库，获取连接串 `DATABASE_URL`（确保带 `?sslmode=require`）。
2. 将 `backend/` 目录作为 Root Directory 导入 Vercel。
3. 在 Vercel 项目 Settings → Environment Variables 中配置：
   - `DATABASE_URL`：`postgres://user:pass@ep-xxx.neon.tech/neondb?sslmode=require`
   - `TOKEN_SECRET`：一段 32 字节以上的随机密钥（例如 `openssl rand -hex 32`）
4. 点击 Deploy（后端首次冷启动会自动执行建表 SQL，也可手动运行 `backend/migrations/001_init.sql`）。
5. 打开 KeyVault 桌面端，在登录页或设置中将 **云端服务器地址** 改为你的 Vercel 域名（如 `https://your-keyvault.vercel.app`）即可跨设备云同步。
