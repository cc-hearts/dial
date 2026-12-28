<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { message } from "antdv-next";
import {
  ArrowLeftOutlined,
  CheckOutlined,
  CopyOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from "@antdv-next/icons";
import { Service, type VaultState } from "../mygo";
import { copySecret, formatError } from "../utils/clipboard";

const props = defineProps<{
  vaultState: VaultState;
  darkMode: boolean;
}>();

const emit = defineEmits<{
  (e: "authenticated", state: VaultState): void;
  (e: "stateUpdated", state: VaultState): void;
  (e: "update:darkMode", val: boolean): void;
}>();

const activeTab = ref<"login" | "register" | "recover">("login");
const loading = ref(false);
const serverEditing = ref(false);
const serverUrlDraft = ref(props.vaultState.serverUrl || "http://127.0.0.1:8787");
const copiedMnemonic = ref(false);

watch(
  () => props.vaultState.serverUrl,
  (val) => {
    if (val) serverUrlDraft.value = val;
  },
);

const loginForm = reactive({
  email: props.vaultState.email || "",
  masterPassword: "",
});

watch(
  () => props.vaultState.email,
  (val) => {
    if (val && !loginForm.email) loginForm.email = val;
  },
);

const registerStep = ref<0 | 1 | 2>(0);
const registerForm = reactive({
  email: "",
  masterPassword: "",
  confirmPassword: "",
});
const mnemonicPhrase = ref("");
const mnemonicWords = ref<string[]>([]);
const checkIndices = ref<[number, number]>([2, 8]);
const checkInputs = reactive({ first: "", second: "" });
const savedAck = ref(false);

const recoverForm = reactive({
  email: props.vaultState.email || "",
  mnemonic: "",
  newMasterPassword: "",
  confirmNewPassword: "",
});

const recoverWordCount = computed(() => {
  const trimmed = recoverForm.mnemonic.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
});

const serverHostLabel = computed(() => {
  try {
    return new URL(props.vaultState.serverUrl).host;
  } catch {
    return props.vaultState.serverUrl || "127.0.0.1:8787";
  }
});

async function saveServerUrl() {
  loading.value = true;
  try {
    const next = await Service.setServerURL(serverUrlDraft.value);
    emit("stateUpdated", next);
    serverEditing.value = false;
    if (next.backendOnline) {
      message.success("已连接到云端节点");
    } else {
      message.warning("已保存地址，但暂未检测到在线服务");
    }
  } catch (err) {
    message.error(formatError(err));
  } finally {
    loading.value = false;
  }
}

async function handleLogin() {
  if (!loginForm.email.trim() || !loginForm.masterPassword) {
    message.warning("请输入邮箱与主密码");
    return;
  }
  loading.value = true;
  try {
    const state = await Service.login({
      email: loginForm.email.trim(),
      masterPassword: loginForm.masterPassword,
    });
    loginForm.masterPassword = "";
    emit("authenticated", state);
  } catch (err) {
    message.error(formatError(err));
  } finally {
    loading.value = false;
  }
}

async function startRegisterStep1() {
  if (!registerForm.email.trim() || !registerForm.email.includes("@")) {
    message.warning("请输入有效的邮箱地址");
    return;
  }
  if (registerForm.masterPassword.length < 8) {
    message.warning("主密码长度至少 8 位");
    return;
  }
  if (registerForm.masterPassword !== registerForm.confirmPassword) {
    message.warning("两次输入的主密码不一致");
    return;
  }
  await regenerateMnemonic();
  registerStep.value = 1;
}

async function regenerateMnemonic() {
  loading.value = true;
  try {
    const preview = await Service.generateMnemonic();
    mnemonicPhrase.value = preview.phrase;
    mnemonicWords.value = preview.words;
    savedAck.value = false;
    const i1 = Math.floor(Math.random() * 6);
    const i2 = 6 + Math.floor(Math.random() * 6);
    checkIndices.value = [i1, i2];
    checkInputs.first = "";
    checkInputs.second = "";
  } catch (err) {
    message.error(formatError(err));
  } finally {
    loading.value = false;
  }
}

async function copyMnemonicNow() {
  const ok = await copySecret(mnemonicPhrase.value, "12 词助记词", 30);
  if (ok) {
    copiedMnemonic.value = true;
    setTimeout(() => {
      copiedMnemonic.value = false;
    }, 1800);
  }
}

function downloadRecoveryCard() {
  const content = [
    "Dial Recovery Kit (BIP-39 12-Word Key)",
    "==========================================",
    `Account:   ${registerForm.email.trim()}`,
    `Created:   ${new Date().toISOString()}`,
    "",
    mnemonicWords.value.map((w, idx) => `${String(idx + 1).padStart(2, "0")}. ${w}`).join("\n"),
    "",
    "Keep this key offline. Your vault uses zero-knowledge encryption;",
    "these 12 words are the sole key to recover your DEK if you forget your master password.",
  ].join("\n");

  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `dial-recovery-kit-${registerForm.email.split("@")[0] || "vault"}.txt`;
  a.click();
  URL.revokeObjectURL(url);
  message.success("已保存应急恢复文件");
}

function proceedToMnemonicVerify() {
  if (!savedAck.value) {
    message.warning("请先确认已离线保存好 12 词恢复钥匙");
    return;
  }
  registerStep.value = 2;
}

async function completeRegister() {
  const [i1, i2] = checkIndices.value;
  const expected1 = (mnemonicWords.value[i1] || "").toLowerCase();
  const expected2 = (mnemonicWords.value[i2] || "").toLowerCase();
  if (
    checkInputs.first.trim().toLowerCase() !== expected1 ||
    checkInputs.second.trim().toLowerCase() !== expected2
  ) {
    message.error("抽查助记词不匹配，请核对抄写顺序");
    return;
  }

  loading.value = true;
  try {
    const state = await Service.register({
      email: registerForm.email.trim(),
      masterPassword: registerForm.masterPassword,
      mnemonic: mnemonicPhrase.value,
    });
    registerForm.masterPassword = "";
    registerForm.confirmPassword = "";
    mnemonicPhrase.value = "";
    mnemonicWords.value = [];
    registerStep.value = 0;
    message.success("保险库已创建并完成零知识初始化");
    emit("authenticated", state);
  } catch (err) {
    message.error(formatError(err));
  } finally {
    loading.value = false;
  }
}

async function handleRecover() {
  if (!recoverForm.email.trim() || recoverWordCount.value !== 12) {
    message.warning("请输入邮箱与完整的 12 个英文单词");
    return;
  }
  if (recoverForm.newMasterPassword.length < 8) {
    message.warning("新主密码长度至少 8 位");
    return;
  }
  if (recoverForm.newMasterPassword !== recoverForm.confirmNewPassword) {
    message.warning("两次输入的新主密码不一致");
    return;
  }

  loading.value = true;
  try {
    const state = await Service.recover({
      email: recoverForm.email.trim(),
      mnemonic: recoverForm.mnemonic.trim(),
      newMasterPassword: recoverForm.newMasterPassword,
    });
    recoverForm.mnemonic = "";
    recoverForm.newMasterPassword = "";
    recoverForm.confirmNewPassword = "";
    message.success("已用助记词还原数据密钥并更新主密码");
    emit("authenticated", state);
  } catch (err) {
    message.error(formatError(err));
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="auth-viewport">
    <div class="auth-frame">
      <!-- Left Obsidian Security Panel -->
      <section class="brand-pane">
        <div class="brand-grid-bg" aria-hidden="true" />
        <div class="brand-top">
          <div class="vault-mark">
            <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <circle cx="14" cy="14" r="10.5" stroke="currentColor" stroke-width="1.75" />
              <circle cx="14" cy="14" r="3.2" stroke="currentColor" stroke-width="1.75" />
              <path d="M14 3.5V6.2M14 21.8V24.5M3.5 14H6.2M21.8 14H24.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
              <path d="M16.3 11.7L19.4 8.6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
            </svg>
          </div>
          <div class="brand-heading">
            <span class="brand-name">Dial</span>
            <span class="brand-ver kv-mono">v0.1</span>
          </div>
          <p class="brand-copy">
            个人零知识密码与动态码保险库。密钥仅在本地派生，云端只保存密文。
          </p>
        </div>

        <ul class="spec-list">
          <li class="spec-item">
            <span class="spec-k kv-mono">KDF / AEAD</span>
            <span class="spec-v">Argon2id · AES-256-GCM</span>
          </li>
          <li class="spec-item">
            <span class="spec-k kv-mono">RECOVERY</span>
            <span class="spec-v">BIP-39 12 词助记词信封恢复</span>
          </li>
          <li class="spec-item">
            <span class="spec-k kv-mono">2FA ENGINE</span>
            <span class="spec-v">RFC 6238 离线实时动态密码</span>
          </li>
        </ul>

        <div class="brand-bottom">
          <button
            type="button"
            class="node-pill"
            @click="serverEditing = !serverEditing"
          >
            <span class="node-dot" :class="{ online: vaultState.backendOnline }" />
            <span class="node-host kv-mono">{{ serverHostLabel }}</span>
            <span class="node-action">{{ serverEditing ? "收起" : "切换节点" }}</span>
          </button>

          <div v-if="serverEditing" class="node-popover">
            <input
              v-model="serverUrlDraft"
              type="url"
              class="node-input kv-mono"
              placeholder="https://your-api.vercel.app"
              @keydown.enter.prevent="saveServerUrl"
            />
            <button type="button" class="node-save" :disabled="loading" @click="saveServerUrl">
              连接
            </button>
          </div>
        </div>
      </section>

      <!-- Right Interactive Form Panel -->
      <section class="form-pane">
        <header class="form-topbar">
          <div class="seg-control" role="tablist" aria-label="身份验证模式">
            <button
              type="button"
              role="tab"
              :aria-selected="activeTab === 'login'"
              class="seg-btn"
              :class="{ active: activeTab === 'login' }"
              @click="activeTab = 'login'"
            >
              解锁
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="activeTab === 'register'"
              class="seg-btn"
              :class="{ active: activeTab === 'register' }"
              @click="activeTab = 'register'"
            >
              创建保险库
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="activeTab === 'recover'"
              class="seg-btn"
              :class="{ active: activeTab === 'recover' }"
              @click="activeTab = 'recover'"
            >
              助记词恢复
            </button>
          </div>

          <button
            type="button"
            class="theme-toggle"
            :aria-label="darkMode ? '切换到浅色模式' : '切换到深色模式'"
            @click="emit('update:darkMode', !darkMode)"
          >
            <svg v-if="darkMode" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
            <svg v-else width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
          </button>
        </header>

        <!-- LOGIN -->
        <form v-if="activeTab === 'login'" class="pane-body" @submit.prevent="handleLogin">
          <div class="pane-intro">
            <h2>解锁你的保险库</h2>
            <p>主密码仅用于本地解封数据密钥，不会传输明文。</p>
          </div>

          <div class="field-stack">
            <label class="kv-field">
              <span>邮箱账号</span>
              <a-input
                v-model:value="loginForm.email"
                type="email"
                autocomplete="username"
                placeholder="name@example.com"
                size="large"
              />
            </label>

            <label class="kv-field">
              <span>主密码</span>
              <a-input-password
                v-model:value="loginForm.masterPassword"
                autocomplete="current-password"
                placeholder="输入主密码"
                size="large"
              />
            </label>
          </div>

          <div class="pane-footer">
            <a-button type="primary" html-type="submit" size="large" block :loading="loading">
              解锁进入
            </a-button>
            <button type="button" class="text-link" @click="activeTab = 'recover'">
              忘记主密码？使用 12 词助记词恢复 →
            </button>
          </div>
        </form>

        <!-- REGISTER -->
        <div v-else-if="activeTab === 'register'" class="pane-body">
          <div class="step-indicator">
            <span :class="{ current: registerStep === 0, done: registerStep > 0 }">1. 主密码</span>
            <span class="step-sep">/</span>
            <span :class="{ current: registerStep === 1, done: registerStep > 1 }">2. 恢复钥匙</span>
            <span class="step-sep">/</span>
            <span :class="{ current: registerStep === 2 }">3. 校验完成</span>
          </div>

          <form v-if="registerStep === 0" class="inner-form" @submit.prevent="startRegisterStep1">
            <div class="pane-intro">
              <h2>创建零知识保险库</h2>
              <p>下一步将为你生成 Web3 风格 12 词离线恢复钥匙。</p>
            </div>

            <div class="field-stack">
              <label class="kv-field">
                <span>邮箱账号</span>
                <a-input
                  v-model:value="registerForm.email"
                  type="email"
                  autocomplete="username"
                  placeholder="name@example.com"
                  size="large"
                />
              </label>
              <label class="kv-field">
                <span>主密码（至少 8 位）</span>
                <a-input-password
                  v-model:value="registerForm.masterPassword"
                  autocomplete="new-password"
                  placeholder="日常解锁使用"
                  size="large"
                />
              </label>
              <label class="kv-field">
                <span>确认主密码</span>
                <a-input-password
                  v-model:value="registerForm.confirmPassword"
                  autocomplete="new-password"
                  placeholder="再次输入主密码"
                  size="large"
                />
              </label>
            </div>

            <div class="pane-footer">
              <a-button type="primary" html-type="submit" size="large" block :loading="loading">
                继续：生成 12 词恢复钥匙
              </a-button>
            </div>
          </form>

          <div v-else-if="registerStep === 1" class="inner-form">
            <div class="pane-intro compact">
              <h2>离线保管你的 12 词恢复钥匙</h2>
              <p>这是忘记主密码时唯一能解开云端密文的凭证，切勿公开分享。</p>
            </div>

            <div class="mnemonic-matrix">
              <div v-for="(word, idx) in mnemonicWords" :key="idx" class="word-cell kv-mono">
                <span class="word-idx">{{ String(idx + 1).padStart(2, "0") }}</span>
                <span class="word-val">{{ word }}</span>
              </div>
            </div>

            <div class="mnemonic-toolbar">
              <button type="button" class="mini-btn" @click="copyMnemonicNow">
                <CheckOutlined v-if="copiedMnemonic" />
                <CopyOutlined v-else />
                <span>{{ copiedMnemonic ? "已复制" : "复制全部" }}</span>
              </button>
              <button type="button" class="mini-btn" @click="downloadRecoveryCard">
                <DownloadOutlined />
                <span>导出恢复纸</span>
              </button>
              <button type="button" class="mini-btn" @click="regenerateMnemonic">
                <ReloadOutlined />
                <span>换一组</span>
              </button>
            </div>

            <a-checkbox v-model:checked="savedAck" style="margin-top: 12px; font-size: 12.5px">
              我已离线抄写或安全保存这 12 个英文单词
            </a-checkbox>

            <div class="row-actions">
              <a-button @click="registerStep = 0">
                <template #icon><ArrowLeftOutlined /></template>
                返回
              </a-button>
              <a-button type="primary" style="flex: 1" @click="proceedToMnemonicVerify">
                下一步：校验抄写
              </a-button>
            </div>
          </div>

          <form v-else class="inner-form" @submit.prevent="completeRegister">
            <div class="pane-intro">
              <h2>确认恢复钥匙</h2>
              <p>
                请填写第 <strong class="kv-mono">#{{ checkIndices[0] + 1 }}</strong> 个与第
                <strong class="kv-mono">#{{ checkIndices[1] + 1 }}</strong> 个单词以完成初始化。
              </p>
            </div>

            <div class="field-stack">
              <label class="kv-field">
                <span>单词 #{{ checkIndices[0] + 1 }}</span>
                <a-input
                  v-model:value="checkInputs.first"
                  autocomplete="off"
                  class="kv-mono"
                  placeholder="输入对应英文单词"
                  size="large"
                />
              </label>
              <label class="kv-field">
                <span>单词 #{{ checkIndices[1] + 1 }}</span>
                <a-input
                  v-model:value="checkInputs.second"
                  autocomplete="off"
                  class="kv-mono"
                  placeholder="输入对应英文单词"
                  size="large"
                />
              </label>
            </div>

            <div class="row-actions">
              <a-button @click="registerStep = 1">返回查看</a-button>
              <a-button type="primary" html-type="submit" style="flex: 1" :loading="loading">
                加密创建保险库
              </a-button>
            </div>
          </form>
        </div>

        <!-- RECOVER -->
        <form v-else class="pane-body" @submit.prevent="handleRecover">
          <div class="pane-intro compact">
            <h2>助记词无损恢复</h2>
            <p>本地解封原数据密钥并重设主密码，云端密文无需重加密。</p>
          </div>

          <div class="field-stack compact">
            <label class="kv-field">
              <span>邮箱账号</span>
              <a-input v-model:value="recoverForm.email" type="email" placeholder="name@example.com" />
            </label>

            <label class="kv-field">
              <div class="field-head">
                <span>12 词 BIP-39 助记词</span>
                <span
                  class="word-counter kv-mono"
                  :class="{ ready: recoverWordCount === 12 }"
                >
                  {{ recoverWordCount }} / 12
                </span>
              </div>
              <a-textarea
                v-model:value="recoverForm.mnemonic"
                :rows="3"
                class="kv-mono"
                placeholder="用空格分隔输入 12 个英文单词"
              />
            </label>

            <div class="grid-2">
              <label class="kv-field">
                <span>新主密码</span>
                <a-input-password
                  v-model:value="recoverForm.newMasterPassword"
                  autocomplete="new-password"
                  placeholder="至少 8 位"
                />
              </label>
              <label class="kv-field">
                <span>确认新主密码</span>
                <a-input-password
                  v-model:value="recoverForm.confirmNewPassword"
                  autocomplete="new-password"
                  placeholder="再次输入"
                />
              </label>
            </div>
          </div>

          <div class="pane-footer">
            <a-button type="primary" html-type="submit" size="large" block :loading="loading">
              恢复密钥并重设主密码
            </a-button>
          </div>
        </form>
      </section>
    </div>
  </div>
</template>

<style scoped>
.auth-viewport {
  height: 100%;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  overflow-y: auto;
}

.auth-frame {
  width: 100%;
  max-width: 860px;
  min-height: 540px;
  display: grid;
  grid-template-columns: 320px 1fr;
  border-radius: 18px;
  overflow: hidden;
  background: var(--kv-surface);
  border: 1px solid var(--kv-border);
  box-shadow: var(--kv-shadow-modal);
}

.brand-pane {
  position: relative;
  background: #111318;
  color: #f3f4f6;
  padding: 32px 28px 24px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  overflow: hidden;
}

.brand-grid-bg {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
  background-size: 28px 28px;
  mask-image: radial-gradient(circle at 20% 15%, black 15%, transparent 80%);
  pointer-events: none;
}

.brand-top,
.spec-list,
.brand-bottom {
  position: relative;
  z-index: 1;
}

.vault-mark {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #ffffff;
  margin-bottom: 18px;
}

.brand-heading {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.brand-name {
  font-size: 22px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.brand-ver {
  font-size: 11px;
  color: #9ca3af;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.brand-copy {
  margin: 10px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: #9ca3af;
}

.spec-list {
  list-style: none;
  margin: 24px 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.spec-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-left: 12px;
  border-left: 1.5px solid rgba(255, 255, 255, 0.14);
}

.spec-k {
  font-size: 10px;
  letter-spacing: 0.08em;
  color: #6b7280;
}

.spec-v {
  font-size: 12.5px;
  color: #e5e7eb;
}

.node-pill {
  width: 100%;
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
  color: #e5e7eb;
  border-radius: 10px;
  padding: 9px 11px;
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: 12px;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.node-pill:hover {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.18);
}

.node-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f87171;
  flex-shrink: 0;
}

.node-dot.online {
  background: #34d399;
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.18);
}

.node-host {
  flex: 1;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #d1d5db;
}

.node-action {
  color: #9ca3af;
  font-size: 11px;
  flex-shrink: 0;
}

.node-popover {
  margin-top: 8px;
  display: flex;
  gap: 6px;
}

.node-input {
  flex: 1;
  min-width: 0;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 8px;
  color: #f3f4f6;
  font-size: 11.5px;
  padding: 6px 8px;
  outline: none;
}

.node-input:focus {
  border-color: rgba(255, 255, 255, 0.36);
}

.node-save {
  appearance: none;
  border: none;
  background: #f3f4f6;
  color: #111318;
  border-radius: 8px;
  padding: 0 12px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.form-pane {
  padding: 26px 34px 30px;
  display: flex;
  flex-direction: column;
}

.form-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 24px;
}

.seg-control {
  display: inline-flex;
  padding: 3px;
  border-radius: 10px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
}

.seg-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-text-muted);
  font-size: 12.5px;
  font-weight: 500;
  padding: 6px 14px;
  border-radius: 7px;
  cursor: pointer;
  transition: all 0.14s ease;
}

.seg-btn:hover {
  color: var(--kv-text);
}

.seg-btn.active {
  background: var(--kv-surface);
  color: var(--kv-text);
  box-shadow: var(--kv-shadow-pill);
}

.theme-toggle {
  appearance: none;
  border: 1px solid var(--kv-border);
  background: var(--kv-surface-subtle);
  color: var(--kv-text-secondary);
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}

.theme-toggle:hover {
  background: var(--kv-surface-hover);
  color: var(--kv-text);
}

.pane-body {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.inner-form {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.pane-intro {
  margin-bottom: 20px;
}

.pane-intro.compact {
  margin-bottom: 14px;
}

.pane-intro h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: var(--kv-text);
}

.pane-intro p {
  margin: 5px 0 0;
  font-size: 13px;
  color: var(--kv-text-muted);
}

.step-indicator {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--kv-text-faint);
  margin-bottom: 14px;
}

.step-indicator .current {
  color: var(--kv-text);
  font-weight: 600;
}

.step-indicator .done {
  color: var(--kv-success);
}

.step-sep {
  opacity: 0.4;
}

.field-stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.field-stack.compact {
  gap: 11px;
}

.kv-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kv-field > span,
.field-head {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--kv-text-secondary);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.word-counter {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--kv-surface-subtle);
  color: var(--kv-text-muted);
}

.word-counter.ready {
  background: var(--kv-success-soft);
  color: var(--kv-success);
}

.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.mnemonic-matrix {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
}

.word-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
  font-size: 12.5px;
}

.word-idx {
  font-size: 10.5px;
  color: var(--kv-text-faint);
  user-select: none;
}

.word-val {
  font-weight: 600;
  color: var(--kv-text);
}

.mnemonic-toolbar {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.mini-btn {
  appearance: none;
  border: 1px solid var(--kv-border);
  background: var(--kv-surface);
  color: var(--kv-text-secondary);
  border-radius: 7px;
  padding: 5px 10px;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}

.mini-btn:hover {
  background: var(--kv-surface-hover);
  color: var(--kv-text);
}

.pane-footer {
  margin-top: auto;
  padding-top: 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.row-actions {
  margin-top: auto;
  padding-top: 16px;
  display: flex;
  gap: 10px;
}

.text-link {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-text-muted);
  font-size: 12.5px;
  cursor: pointer;
  padding: 4px 0;
  transition: color 0.14s ease;
}

.text-link:hover {
  color: var(--kv-text);
}

@media (max-width: 780px) {
  .auth-frame {
    grid-template-columns: 1fr;
    max-width: 480px;
  }
  .brand-pane {
    display: none;
  }
}
</style>
