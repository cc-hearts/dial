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

const isWideCard = computed(
  () => (activeTab.value === "register" && registerStep.value === 1) || activeTab.value === "recover",
);

function evaluateStrength(pw: string): { score: number; label: string; tone: string } {
  if (!pw) return { score: 0, label: "", tone: "" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) && /[^a-zA-Z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 1, label: "较弱", tone: "var(--kv-danger)" };
  if (score === 2) return { score: 2, label: "一般", tone: "var(--kv-warning)" };
  if (score === 3) return { score: 3, label: "强", tone: "var(--kv-text)" };
  return { score: 4, label: "极强", tone: "var(--kv-success)" };
}

const registerStrength = computed(() => evaluateStrength(registerForm.masterPassword));
const recoverStrength = computed(() => evaluateStrength(recoverForm.newMasterPassword));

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
    <!-- Native window drag bar -->
    <header class="window-topbar">
      <div class="topbar-spacer" />
      <button
        type="button"
        class="chrome-btn"
        :title="darkMode ? '切换到浅色模式' : '切换到深色模式'"
        :aria-label="darkMode ? '切换到浅色模式' : '切换到深色模式'"
        @click="emit('update:darkMode', !darkMode)"
      >
        <svg v-if="darkMode" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
        <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
      </button>
    </header>

    <div class="auth-center">
      <section class="auth-card" :class="{ wide: isWideCard }">
        <!-- Brand Header -->
        <div class="card-head">
          <div class="brand-lockup">
            <div class="dial-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 28 28" fill="none">
                <circle cx="14" cy="14" r="10.5" stroke="currentColor" stroke-width="1.8" />
                <circle cx="14" cy="14" r="2.8" fill="currentColor" />
                <path d="M14 3.5V6.2M14 21.8V24.5M3.5 14H6.2M21.8 14H24.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                <path d="M16.1 11.9L19.4 8.6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
              </svg>
            </div>
            <div>
              <h1 class="brand-title">Dial</h1>
              <p class="brand-sub">本地零知识密码与动态码保险库</p>
            </div>
          </div>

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
              创建
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="activeTab === 'recover'"
              class="seg-btn"
              :class="{ active: activeTab === 'recover' }"
              @click="activeTab = 'recover'"
            >
              恢复
            </button>
          </div>
        </div>

        <!-- LOGIN -->
        <form v-if="activeTab === 'login'" class="card-body" @submit.prevent="handleLogin">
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
              <div class="field-head">
                <span>主密码</span>
                <button type="button" class="muted-link" @click="activeTab = 'recover'">
                  忘记主密码？
                </button>
              </div>
              <a-input-password
                v-model:value="loginForm.masterPassword"
                autocomplete="current-password"
                placeholder="输入主密码"
                size="large"
              />
            </label>
          </div>

          <div class="card-cta">
            <a-button type="primary" html-type="submit" size="large" block :loading="loading">
              解锁进入
            </a-button>
          </div>
        </form>

        <!-- REGISTER -->
        <div v-else-if="activeTab === 'register'" class="card-body">
          <div class="step-bar" aria-label="创建步骤">
            <span class="step-item" :class="{ current: registerStep === 0, done: registerStep > 0 }">
              1. 设定主密码
            </span>
            <span class="step-slash">/</span>
            <span class="step-item" :class="{ current: registerStep === 1, done: registerStep > 1 }">
              2. 备份 12 词
            </span>
            <span class="step-slash">/</span>
            <span class="step-item" :class="{ current: registerStep === 2 }">
              3. 抽查确认
            </span>
          </div>

          <form v-if="registerStep === 0" class="step-form" @submit.prevent="startRegisterStep1">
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
                <div class="field-head">
                  <span>主密码（至少 8 位）</span>
                  <span
                    v-if="registerStrength.label"
                    class="strength-tag"
                    :style="{ color: registerStrength.tone }"
                  >
                    {{ registerStrength.label }}
                  </span>
                </div>
                <a-input-password
                  v-model:value="registerForm.masterPassword"
                  autocomplete="new-password"
                  placeholder="仅本地用于派生加密密钥"
                  size="large"
                />
                <div v-if="registerForm.masterPassword" class="strength-bars" aria-hidden="true">
                  <span
                    v-for="n in 4"
                    :key="n"
                    :style="{
                      background:
                        n <= registerStrength.score ? registerStrength.tone : 'var(--kv-border)',
                    }"
                  />
                </div>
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

            <div class="card-cta">
              <a-button type="primary" html-type="submit" size="large" block :loading="loading">
                下一步：生成 12 词恢复钥匙
              </a-button>
            </div>
          </form>

          <div v-else-if="registerStep === 1" class="step-form">
            <p class="step-note">
              忘记主密码时，以下 12 个 BIP-39 单词是唯一能解封云端密文的钥匙，请离线妥善抄写。
            </p>

            <div class="mnemonic-tray">
              <div class="mnemonic-matrix">
                <div v-for="(word, idx) in mnemonicWords" :key="idx" class="word-cell kv-mono">
                  <span class="word-idx">{{ String(idx + 1).padStart(2, "0") }}</span>
                  <span class="word-val">{{ word }}</span>
                </div>
              </div>

              <div class="mnemonic-toolbar">
                <button type="button" class="mini-btn" :class="{ active: copiedMnemonic }" @click="copyMnemonicNow">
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
            </div>

            <label class="ack-row">
              <a-checkbox v-model:checked="savedAck">
                我已离线抄写或安全保存这 12 个英文单词
              </a-checkbox>
            </label>

            <div class="row-actions">
              <a-button size="large" @click="registerStep = 0">
                <template #icon><ArrowLeftOutlined /></template>
                返回
              </a-button>
              <a-button type="primary" size="large" style="flex: 1" @click="proceedToMnemonicVerify">
                下一步：校验抄写
              </a-button>
            </div>
          </div>

          <form v-else class="step-form" @submit.prevent="completeRegister">
            <p class="step-note">
              请输入第 <strong class="kv-mono">#{{ checkIndices[0] + 1 }}</strong> 个与第
              <strong class="kv-mono">#{{ checkIndices[1] + 1 }}</strong> 个单词以确认抄写无误。
            </p>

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
              <a-button size="large" @click="registerStep = 1">返回查看</a-button>
              <a-button type="primary" size="large" html-type="submit" style="flex: 1" :loading="loading">
                加密创建保险库
              </a-button>
            </div>
          </form>
        </div>

        <!-- RECOVER -->
        <form v-else class="card-body" @submit.prevent="handleRecover">
          <p class="step-note">
            通过 12 词助记词在本地解封原数据密钥并重设主密码，云端密文无需重加密。
          </p>

          <div class="field-stack compact">
            <label class="kv-field">
              <span>邮箱账号</span>
              <a-input v-model:value="recoverForm.email" type="email" placeholder="name@example.com" />
            </label>

            <label class="kv-field">
              <div class="field-head">
                <span>12 词 BIP-39 助记词</span>
                <span class="word-counter kv-mono" :class="{ ready: recoverWordCount === 12 }">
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
                <div class="field-head">
                  <span>新主密码</span>
                  <span
                    v-if="recoverStrength.label"
                    class="strength-tag"
                    :style="{ color: recoverStrength.tone }"
                  >
                    {{ recoverStrength.label }}
                  </span>
                </div>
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

          <div class="card-cta">
            <a-button type="primary" html-type="submit" size="large" block :loading="loading">
              恢复密钥并重设主密码
            </a-button>
          </div>
        </form>

        <!-- Clean Node Footer -->
        <footer class="card-foot">
          <div class="foot-row">
            <button
              type="button"
              class="node-trigger"
              :aria-expanded="serverEditing"
              @click="serverEditing = !serverEditing"
            >
              <span class="node-dot" :class="{ online: vaultState.backendOnline }" />
              <span class="node-host kv-mono">{{ serverHostLabel }}</span>
              <span class="node-state">{{ vaultState.backendOnline ? "已连接" : "离线" }}</span>
              <span class="node-edit">{{ serverEditing ? "收起" : "切换节点" }}</span>
            </button>
            <span class="crypto-tag kv-mono">Argon2id · AES-256-GCM</span>
          </div>

          <div v-if="serverEditing" class="node-editor">
            <input
              v-model="serverUrlDraft"
              type="url"
              class="node-input kv-mono"
              placeholder="https://your-api.vercel.app"
              aria-label="同步服务器地址"
              @keydown.enter.prevent="saveServerUrl"
            />
            <button type="button" class="node-save" :disabled="loading" @click="saveServerUrl">
              连接
            </button>
          </div>
        </footer>
      </section>
    </div>
  </div>
</template>

<style scoped>
.auth-viewport {
  height: 100%;
  width: 100%;
  display: flex;
  flex-direction: column;
  background: transparent;
}

.window-topbar {
  height: max(42px, var(--mygo-titlebar-height, 42px));
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 0 max(14px, calc(var(--mygo-titlebar-inset-right, 0px) + 10px));
  --app-region: drag;
}

.topbar-spacer {
  flex: 1;
}

.chrome-btn {
  --app-region: no-drag;
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-text-muted);
  width: 30px;
  height: 30px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}

.chrome-btn:hover {
  background: var(--kv-surface-hover);
  color: var(--kv-text);
}

.auth-center {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px 24px 36px;
}

.auth-card {
  width: 100%;
  max-width: 440px;
  border-radius: var(--kv-radius-xl);
  background: var(--kv-surface);
  border: 1px solid var(--kv-card-border);
  box-shadow: var(--kv-shadow-modal);
  overflow: hidden;
  transition: max-width 0.18s ease;
}

.auth-card.wide {
  max-width: 510px;
}

.card-head {
  padding: 24px 26px 18px;
  border-bottom: 1px solid var(--kv-divider);
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.brand-lockup {
  display: flex;
  align-items: center;
  gap: 12px;
}

.dial-mark {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--kv-primary);
  color: var(--kv-primary-fg);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.brand-title {
  margin: 0;
  font-size: 18px;
  font-weight: 680;
  letter-spacing: -0.02em;
  line-height: 1.2;
  color: var(--kv-text);
}

.brand-sub {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: var(--kv-text-muted);
}

.seg-control {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  padding: 3px;
  border-radius: 9px;
  background: var(--kv-chip);
}

.seg-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-text-muted);
  height: 30px;
  font-size: 12.5px;
  font-weight: 550;
  border-radius: 7px;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}

.seg-btn:hover {
  color: var(--kv-text);
}

.seg-btn.active {
  background: var(--kv-surface);
  color: var(--kv-text);
  box-shadow: var(--kv-shadow-pill);
}

.card-body {
  padding: 22px 26px 24px;
}

.step-bar {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11.5px;
  color: var(--kv-text-faint);
  margin-bottom: 16px;
}

.step-item.current {
  color: var(--kv-text);
  font-weight: 600;
}

.step-item.done {
  color: var(--kv-success);
}

.step-slash {
  opacity: 0.35;
}

.step-note {
  margin: 0 0 14px;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--kv-text-muted);
}

.field-stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.field-stack.compact {
  gap: 12px;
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

.muted-link {
  appearance: none;
  border: none;
  background: transparent;
  padding: 0;
  font-size: 12px;
  color: var(--kv-text-muted);
  cursor: pointer;
  transition: color 0.14s ease;
}

.muted-link:hover {
  color: var(--kv-text);
  text-decoration: underline;
}

.strength-tag {
  font-size: 11.5px;
  font-weight: 600;
}

.strength-bars {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
  margin-top: 2px;
}

.strength-bars span {
  height: 3px;
  border-radius: 999px;
  transition: background 0.18s ease;
}

.word-counter {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--kv-chip);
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

.mnemonic-tray {
  padding: 11px;
  border-radius: 11px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
}

.mnemonic-matrix {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.word-cell {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 9px;
  border-radius: 7px;
  background: var(--kv-surface);
  border: 1px solid var(--kv-border);
  font-size: 12.5px;
}

.word-idx {
  font-size: 10.5px;
  color: var(--kv-text-faint);
  user-select: none;
  min-width: 15px;
}

.word-val {
  font-weight: 600;
  color: var(--kv-text);
}

.mnemonic-toolbar {
  display: flex;
  gap: 6px;
  margin-top: 9px;
}

.mini-btn {
  appearance: none;
  border: 1px solid var(--kv-border);
  background: var(--kv-surface);
  color: var(--kv-text-secondary);
  border-radius: 7px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}

.mini-btn:hover {
  background: var(--kv-surface-hover);
  color: var(--kv-text);
}

.mini-btn.active {
  background: var(--kv-success-soft);
  border-color: transparent;
  color: var(--kv-success);
}

.ack-row {
  display: block;
  margin-top: 12px;
  font-size: 12.5px;
  color: var(--kv-text-secondary);
}

.card-cta {
  margin-top: 20px;
}

.row-actions {
  margin-top: 18px;
  display: flex;
  gap: 8px;
}

.card-foot {
  padding: 12px 26px 14px;
  background: var(--kv-surface-subtle);
  border-top: 1px solid var(--kv-divider);
}

.foot-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.node-trigger {
  appearance: none;
  border: none;
  background: transparent;
  padding: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  cursor: pointer;
  font-size: 11.5px;
  color: var(--kv-text-secondary);
  min-width: 0;
}

.node-trigger:hover .node-edit {
  color: var(--kv-text);
  text-decoration: underline;
}

.node-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--kv-warning);
  flex-shrink: 0;
}

.node-dot.online {
  background: var(--kv-success);
}

.node-host {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 150px;
  color: var(--kv-text-secondary);
}

.node-state {
  color: var(--kv-text-faint);
}

.node-edit {
  color: var(--kv-text-muted);
  font-weight: 500;
}

.crypto-tag {
  font-size: 10.5px;
  color: var(--kv-text-faint);
  flex-shrink: 0;
}

.node-editor {
  margin-top: 10px;
  display: flex;
  gap: 6px;
}

.node-input {
  flex: 1;
  min-width: 0;
  background: var(--kv-surface);
  border: 1px solid var(--kv-border-strong);
  border-radius: 7px;
  color: var(--kv-text);
  font-size: 12px;
  padding: 6px 9px;
  outline: none;
}

.node-input:focus {
  border-color: var(--kv-text-muted);
}

.node-save {
  appearance: none;
  border: none;
  background: var(--kv-primary);
  color: var(--kv-primary-fg);
  border-radius: 7px;
  padding: 0 12px;
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
}

.node-save:hover {
  background: var(--kv-primary-hover);
}
</style>
