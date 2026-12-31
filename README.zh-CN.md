<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./desktop/resources/icon-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./desktop/resources/icon.png" />
  <img src="./desktop/resources/icon.png" width="112" height="112" alt="Dial Logo" />
</picture>

# Dial

**轻量级、零知识个人密码与动态码（2FA）桌面保险库，支持 12 词 BIP-39 助记词恢复。**

Go 1.27+ · React 19 · MyGo · 零知识加密 · MIT

[English](./README.md) · 简体中文 · [落地页](./docs/)

</div>

---

## 简介

**Dial** 面向追求简洁、轻快与数据自主权的个人用户，把日常账号密码与 30 秒动态验证码（TOTP）收进同一个端到端加密、可自托管的桌面保险库。

- **原生质感桌面端** — 基于 [MyGo](https://mygo.run)（Pure Go + 系统原生 WebView）与 **React 19 + shadcn/ui + Tailwind CSS** 构建，体积轻巧。
- **真正零知识** — 主密码、12 词恢复助记词与所有条目均在本地完成派生与加解密，云端仅保存密文与封装后的密钥。
- **零运维自托管** — 极简 Go 同步后端，开箱部署至 **Vercel Serverless Functions + Neon PostgreSQL**；本地开发零配置自动使用文件持久化。

---

## 落地页

仓库内置了一个**纯静态落地页**，位于 [`docs/`](./docs/) 目录——纯 HTML + CSS + 原生 JavaScript，**无需构建、不请求任何外部 CDN**（离线也能打开，不泄露访客隐私）。包含中英双语页面、Liquid Glass 深浅色主题，以及可实时交互的 RFC 6238 TOTP 保险库预览。

- **页面文件**：[`docs/index.html`](./docs/index.html)（English）· [`docs/zh-CN.html`](./docs/zh-CN.html)（简体中文）
- **提示**：在 GitHub 网页里点击文件链接看到的是 HTML 源码；查看渲染后的网页请直接在浏览器本地打开，或按下方步骤开启 GitHub Pages。

<div align="center">
  <a href="./docs/zh-CN.html">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/screenshot-zh-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset="./docs/assets/screenshot-zh-light.png" />
      <img src="./docs/assets/screenshot-zh-light.png" width="960" alt="Dial 落地页预览" />
    </picture>
  </a>
</div>

**本地预览**

```bash
# 直接用浏览器打开 docs/index.html 或 docs/zh-CN.html，或用本地 HTTP 服务：
python3 -m http.server 8080 --directory docs
# 也可以：npx serve docs
# 打开 http://localhost:8080/zh-CN.html（中文）或 http://localhost:8080（英文）
```

**使用 GitHub Pages 免费发布（无需配置 CI）**

1. 将 `docs/` 推送到 `master` 分支。
2. 打开 **GitHub 仓库 → Settings → Pages → Build and deployment**。
3. **Source** 选择 **Deploy from a branch**，分支选 `master`、目录选 **`/docs`**，点击 **Save**（仓库已附带 `docs/.nojekyll`）。
4. 发布完成后即可通过 `https://cc-hearts.github.io/dial/zh-CN.html`（中文）和 `https://cc-hearts.github.io/dial/`（英文）访问。

---

## 核心特性

| | |
| :--- | :--- |
| **密码与 2FA 统一管理** | 同一条目内管理登录凭据与 RFC 6238 动态验证码（SHA1 / SHA256 / SHA512，6/8 位），内置 30 秒环形倒计时与一键复制。 |
| **`otpauth://` 一键导入** | 直接粘贴标准 `otpauth://totp/...` 链接，自动识别并填充站点名、账号、Base32 密钥及算法参数。 |
| **12 词 BIP-39 恢复钥匙** | 注册时本地生成带校验位的 12 个英文单词助记词（支持离线应急纸导出与双词抽查）。忘记主密码时可本地解封原 `DEK` 并重设主密码，**云端密文无需重加密**。 |
| **强密码生成与防混淆** | 内置 `crypto/rand` 随机强密码生成器、字符彩色防混淆显示（一眼区分 `0/O` 与 `1/l`）、强度评估及复制后 20 秒自动清空剪贴板。 |
| **离线可用 & 加密快照** | 本地保留加密缓存，断网亦可解锁查看密码与离线计算动态码；支持一键导出零明文 JSON 加密备份。 |
| **键盘优先桌面交互** | 浅色 / 深色双主题、`⌘K` / `Ctrl+K` 快捷搜索、`⌘N` / `Ctrl+N` 快速新建、`#标签` 筛选与星标收藏。 |

---

## 零知识加密架构

Dial 采用 **信封加密（Envelope Encryption）+ 分域密钥派生** 模型：

```text
主密码 ────────▶ Argon2id(salt_kdf) ─▶ HKDF-SHA256 ─┬─▶ AuthHash（发往云端并二次 bcrypt）
                                                    └─▶ KEK_pwd（仅留本地内存）──▶ 封装 DEK 副本 1

12 词 BIP-39 ──▶ BIP39 Seed         ─▶ HKDF-SHA256 ─┬─▶ RecoveryAuthHash（向云端证明恢复权限）
                                                    └─▶ KEK_rec（仅留本地内存）──▶ 封装 DEK 副本 2

密码与 TOTP JSON ──▶ AES-256-GCM(DEK, 随机 Nonce, AAD = userId:itemId) ──▶ 云端密文库
```

| 层级 | 算法 / 标准 | 说明 |
| :--- | :--- | :--- |
| 主密码派生 | `Argon2id`（64 MiB、3 轮、1 并发） | 抗 GPU / ASIC 暴力破解 |
| 密钥隔离 | `HKDF-SHA256` | 云端永远接触不到原始主密码或 KEK |
| 恢复钥匙 | `BIP-39`（128 位 / 12 个英文单词） | 带校验位、易于抄写，无区块链依赖 |
| 数据加密 | `AES-256-GCM` | 每条独立 96 位随机 Nonce + `userId:itemId` AAD 防调包 |
| 动态密码 | `RFC 6238 TOTP` | 100% 本地 Go 离线计算 |
| 内存安全 | 锁定时 `ZeroBytes` | 立即擦除内存中的原始 `DEK` 与明文条目 |

<details>
<summary><strong>离线解密加密备份（零依赖）</strong></summary>

<br />

「设置 → 导出加密密文快照」导出的 `dial-encrypted-backup-*.json` **只包含密文与被主密码封装的 DEK**，不含任何明文。离线解密只需**主密码**和 Node.js ≥ 24.7（无需安装任何 npm 依赖）：

```bash
node scripts/decrypt-backup.mjs ~/Desktop/dial-encrypted-backup-2026-12-29.json
# 交互式隐藏输入主密码，默认在原文件同目录生成 *.decrypted.json（权限 0600）
# 也可指定输出路径：node scripts/decrypt-backup.mjs backup.json out.json
```

解密算法与 `desktop/internal/crypto/crypto.go` 完全一致：

1. `masterKey = Argon2id(password, saltKdf, iterations, memoryKiB, parallelism)`（参数取自备份内 `kdfParams`）。
2. `KEK_pwd = HKDF-SHA256(masterKey, salt=saltKdf, info="dial-kek-pwd-v1", len=32)`。
3. 解封 `encDekPwd`：base64 解码后为 `nonce(12B) || ciphertext||tag`，用 `KEK_pwd` 做 AES-256-GCM 解密，AAD 为 `"dial-dek-wrap-v1"`，得到 32 字节 `DEK`。
4. 逐条解密 `items`（跳过 `deleted: true` 的墓碑记录）：`nonce` 为独立 base64 编码的 12 字节随机数（未拼在密文前），`ciphertext` 为 `ciphertext||tag`，AES-256-GCM 的 AAD 为 `"<userId>:<item.id>"`（`userId` 取自顶层 `userId` 字段；早期未导出 `userId` 的备份可用 `--user-id` 传入）。

> 备份内不含 `encDekRec`（恢复助记词封装的 DEK 只保存在服务端），因此离线备份使用**主密码**解密。若忘记主密码，请先在客户端用 12 词恢复钥匙「恢复保险库」重置密码后再导出。

</details>

---

## 目录结构

```text
.
├── backend/                     # Go 云端同步后端（Vercel Serverless + Neon Postgres）
│   ├── api/index.go             # Vercel Go Serverless 入口
│   ├── cmd/server/main.go       # 本地独立启动入口 (:8787)
│   ├── internal/
│   │   ├── app/                 # HTTP 路由、HMAC 会话令牌、安全响应头
│   │   ├── model/               # 零知识用户与密文条目模型
│   │   └── store/               # PostgreSQL (pgx/v5) 与本地 JSON 文件回退存储
│   ├── migrations/001_init.sql  # PostgreSQL 建表 SQL
│   ├── vercel.json              # Vercel 路由配置
│   └── .env.example
├── desktop/                     # MyGo + React 19 + shadcn/ui 桌面客户端
│   ├── main.go                  # 原生 WebView 窗口与 Go 服务绑定
│   ├── mygo.config.ts           # MyGo 应用与打包配置
│   ├── resources/icon.png       # 应用图标
│   ├── internal/
│   │   ├── crypto/              # Argon2id、HKDF、AES-256-GCM、BIP-39、强密码生成
│   │   ├── totp/                # RFC 6238 动态密码与 otpauth:// 解析
│   │   ├── syncclient/          # 云端同步 HTTP 客户端
│   │   └── vault/               # Vault 核心服务与本地加密缓存
│   └── src/                     # React 19 + TypeScript + shadcn/ui 前端界面
├── docs/                        # 纯静态落地页（零构建、中英双语）
│   ├── index.html               # 英文落地页
│   ├── zh-CN.html               # 简体中文落地页
│   ├── styles.css               # 共用 Liquid Glass 深浅色样式
│   ├── script.js                # 主题切换、RFC 6238 TOTP 演示与复制交互
│   ├── shader.js                # WebGL 绸缎流光 Shader
│   └── assets/                  # 品牌图标与 README 预览截图
└── scripts/
    └── decrypt-backup.mjs       # 零依赖离线备份解密脚本（Node ≥ 24.7）
```

---

## 快速本地运行

### 环境要求

- **Go** `1.27.3+`（MyGo 要求；若本机版本略低，Go 工具链会自动切换下载）
- **Bun** `1.1+`（用于 Vite 与 React 前端构建）

### 1. 启动 Go 云端后端

未设置 `DATABASE_URL` 时，后端会自动把密文持久化到本地 `./data/dial-cloud.json`：

```bash
cd backend
go run ./cmd/server
# 启动后监听 http://127.0.0.1:8787 (store=local-file)
```

### 2. 启动 Dial 桌面端

```bash
cd desktop
bun install
bun run dev
```

MyGo 会自动编译原生桌面端、启动 Vite 热更新并弹出 **Dial** 窗口。

### 3. 运行测试与校验

```bash
# 后端单元测试
cd backend && go test -v ./...

# 桌面端加密、TOTP 单元测试与前端类型/构建检查
cd desktop && go test -v ./... && bun run build:web
```

---

## 部署云端（Vercel + Neon）

1. 在 [Neon](https://neon.tech)（或 Vercel Storage）创建免费 PostgreSQL 数据库，复制连接串 `DATABASE_URL`（确保包含 `?sslmode=require`）。
2. 将本仓库导入 [Vercel](https://vercel.com)，并将 **Root Directory** 设置为 `backend`。
3. 在 Vercel 项目 **Settings → Environment Variables** 中添加：
   - `DATABASE_URL`：`postgres://user:password@ep-xxx.neon.tech/neondb?sslmode=require`
   - `TOKEN_SECRET`：32 字节以上随机密钥（可用 `openssl rand -hex 32` 生成）
   - `ALLOWED_ORIGINS`（可选）：允许跨域访问的来源列表
4. 点击 **Deploy**。首次请求时会自动建表（也可手动执行 `backend/migrations/001_init.sql`）。
5. 打开 **Dial** 桌面端，在登录页左下角「切换节点」或「设置」中将云端地址改为 `https://<你的项目>.vercel.app` 即可开启跨设备云同步。

---

## 打包独立桌面应用

```bash
cd desktop
bun run build
```

打包产物（如 macOS 下的 `.app` / `.dmg`）将输出至 `desktop/build/`。

---

## 开源协议

MIT
