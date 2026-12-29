#!/usr/bin/env node
// Decrypts a Dial encrypted backup (dial-encrypted-backup-v1) offline using the master password.
// Zero npm dependencies; requires Node.js >= 24.7 (for node:crypto argon2Sync).
import { argon2Sync, createDecipheriv, hkdfSync } from "node:crypto";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import readline from "node:readline";

const USAGE = `用法: node scripts/decrypt-backup.mjs <备份.json> [输出.json] [选项]

选项:
  -o, --output <路径>    指定解密后的明文 JSON 保存路径
      --password <密码>  直接传入主密码（也可用环境变量 DIAL_MASTER_PASSWORD；不传则交互式隐藏输入）
      --user-id <ID>     当旧版备份缺少 userId 字段时手动指定用户 ID（用于条目 AAD "userId:itemId"）
  -h, --help             显示帮助

说明: 解密在本地离线完成，不会访问网络。输出文件包含明文密码，权限设为 0600，请妥善保管并及时删除。`;

function parseArgs(argv) {
  const opts = { input: "", output: "", password: "", userId: "", help: false };
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      opts.help = true;
    } else if (a === "-o" || a === "--output") {
      opts.output = argv[++i] ?? "";
    } else if (a === "--password") {
      opts.password = argv[++i] ?? "";
    } else if (a === "--user-id") {
      opts.userId = argv[++i] ?? "";
    } else if (a.startsWith("-")) {
      throw new Error(`未知参数: ${a}`);
    } else {
      positionals.push(a);
    }
  }
  opts.input = positionals[0] ?? "";
  if (!opts.output && positionals[1]) opts.output = positionals[1];
  return opts;
}

function fail(msg) {
  console.error(`错误: ${msg}`);
  process.exit(1);
}

function promptHidden(query) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    rl._writeToOutput = () => {};
    process.stdout.write(query);
    rl.on("SIGINT", () => {
      rl.close();
      process.stdout.write("\n");
      process.exit(130);
    });
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function getMasterPassword(opts) {
  if (opts.password) return opts.password;
  if (process.env.DIAL_MASTER_PASSWORD) return process.env.DIAL_MASTER_PASSWORD;
  if (process.stdin.isTTY) return promptHidden("请输入主密码: ");
  const piped = readFileSync(0, "utf8").replace(/\r?\n$/, "");
  return piped;
}

function aesGcmOpen(key, nonce, ciphertextWithTag, aad) {
  if (nonce.length !== 12 || ciphertextWithTag.length < 16) {
    throw new Error("密文或 Nonce 长度非法");
  }
  const tag = ciphertextWithTag.subarray(ciphertextWithTag.length - 16);
  const ct = ciphertextWithTag.subarray(0, ciphertextWithTag.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  if (aad.length > 0) decipher.setAAD(aad);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

function decryptBackup(backup, masterPassword, userIdOverride) {
  const salt = Buffer.from(backup.saltKdf, "base64");
  const rawKp = backup.kdfParams ?? {};
  const memoryKiB = rawKp.memoryKiB || 65536;
  const iterations = rawKp.iterations || 3;
  const parallelism = rawKp.parallelism || 1;

  const masterKey = argon2Sync("argon2id", {
    message: Buffer.from(masterPassword, "utf8"),
    nonce: salt,
    parallelism,
    tagLength: 32,
    memory: memoryKiB,
    passes: iterations,
  });
  const kekPwd = Buffer.from(hkdfSync("sha256", masterKey, salt, Buffer.from("dial-kek-pwd-v1", "utf8"), 32));
  masterKey.fill(0);

  let dek;
  try {
    const wrapped = Buffer.from(backup.encDekPwd, "base64");
    dek = aesGcmOpen(kekPwd, wrapped.subarray(0, 12), wrapped.subarray(12), Buffer.from("dial-dek-wrap-v1", "utf8"));
  } catch {
    fail("无法解封 DEK：主密码不正确，或备份文件已损坏。未写出任何文件。");
  } finally {
    kekPwd.fill(0);
  }

  if (dek.length !== 32) {
    dek.fill(0);
    fail("解封出的 DEK 长度异常，备份可能已损坏。");
  }

  const userId = backup.userId || userIdOverride;
  const cloudItems = Array.isArray(backup.items) ? backup.items : [];
  const activeItems = cloudItems.filter((it) => !it.deleted);
  if (activeItems.length > 0 && !userId) {
    dek.fill(0);
    fail(
      '备份中缺少 userId（早期版本导出的 JSON 未包含该字段，而条目 AAD 为 "userId:itemId"）。' +
        "请加 --user-id <用户ID> 重新运行（可在导出该备份设备的 cache.json 中查看 userId）。",
    );
  }

  const items = [];
  const failures = [];
  for (const it of activeItems) {
    try {
      const plain = aesGcmOpen(
        dek,
        Buffer.from(it.nonce, "base64"),
        Buffer.from(it.ciphertext, "base64"),
        Buffer.from(`${userId}:${it.id}`, "utf8"),
      );
      const payload = JSON.parse(plain.toString("utf8"));
      plain.fill(0);
      items.push({
        id: it.id,
        version: it.version,
        updatedAt: it.updatedAt,
        ...payload,
      });
    } catch {
      failures.push(it.id);
    }
  }
  dek.fill(0);

  return {
    result: {
      format: "dial-decrypted-backup-v1",
      decryptedAt: new Date().toISOString(),
      email: backup.email ?? "",
      userId: userId ?? "",
      itemCount: items.length,
      items,
    },
    skippedDeleted: cloudItems.length - activeItems.length,
    failures,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(USAGE);
    return;
  }
  if (!opts.input) {
    console.log(USAGE);
    process.exit(1);
  }
  if (typeof argon2Sync !== "function") {
    fail("当前 Node.js 版本不支持内置 crypto.argon2Sync，请使用 Node.js 24.7 或更高版本运行。");
  }

  const inputPath = path.resolve(opts.input);
  let backup;
  try {
    backup = JSON.parse(readFileSync(inputPath, "utf8"));
  } catch (e) {
    fail(`读取或解析备份文件失败 (${inputPath}): ${e.message}`);
  }
  if (backup?.format !== "dial-encrypted-backup-v1") {
    fail(`不支持的备份格式 (format=${JSON.stringify(backup?.format)})，期望 dial-encrypted-backup-v1`);
  }
  if (!backup.saltKdf || !backup.encDekPwd) {
    fail("备份文件缺少 saltKdf 或 encDekPwd 字段，无法解封 DEK。");
  }

  const masterPassword = await getMasterPassword(opts);
  if (!masterPassword) fail("主密码不能为空。");

  const { result, skippedDeleted, failures } = decryptBackup(backup, masterPassword, opts.userId);

  const defaultOut = path.join(
    path.dirname(inputPath),
    `${path.basename(inputPath, path.extname(inputPath)) || "dial-backup"}.decrypted.json`,
  );
  const outputPath = path.resolve(opts.output || defaultOut);
  if (path.resolve(outputPath) === inputPath) {
    fail("输出路径不能覆盖原加密备份文件。");
  }

  writeFileSync(outputPath, JSON.stringify(result, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
  if (process.platform !== "win32") chmodSync(outputPath, 0o600);

  console.log(`解密完成：${outputPath}`);
  console.log(`共还原 ${result.itemCount} 条凭据` + (skippedDeleted > 0 ? `（跳过 ${skippedDeleted} 条已删除记录）` : "") + "。");
  console.log("注意：该文件包含明文密码与 TOTP 密钥，请妥善保管，使用后及时删除。");
  if (failures.length > 0) {
    console.error(`警告：有 ${failures.length} 条记录解密失败: ${failures.join(", ")}`);
    process.exit(1);
  }
}

main().catch((e) => fail(e.message));
