<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { message } from "antdv-next";
import { DownloadOutlined } from "@antdv-next/icons";
import { Service, type VaultState } from "../mygo";
import { formatError } from "../utils/clipboard";

const props = defineProps<{
  open: boolean;
  vaultState: VaultState;
  darkMode: boolean;
}>();

const emit = defineEmits<{
  (e: "update:open", val: boolean): void;
  (e: "update:darkMode", val: boolean): void;
  (e: "stateUpdated", state: VaultState): void;
}>();

const activeSection = ref<"general" | "security">("general");
const serverDraft = ref(props.vaultState.serverUrl);
const savingServer = ref(false);
const changingPwd = ref(false);

const pwdForm = reactive({
  current: "",
  next: "",
  confirm: "",
});

const nextStrength = computed(() => {
  const pw = pwdForm.next;
  if (!pw) return { score: 0, label: "", color: "" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) && /[^a-zA-Z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 1, label: "较弱", color: "var(--kv-danger)" };
  if (score === 2) return { score: 2, label: "一般", color: "var(--kv-warning)" };
  if (score === 3) return { score: 3, label: "强", color: "var(--kv-accent)" };
  return { score: 4, label: "极强", color: "var(--kv-success)" };
});

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      serverDraft.value = props.vaultState.serverUrl;
      pwdForm.current = "";
      pwdForm.next = "";
      pwdForm.confirm = "";
    }
  },
);

async function saveServer() {
  savingServer.value = true;
  try {
    const state = await Service.setServerURL(serverDraft.value);
    emit("stateUpdated", state);
    if (state.backendOnline) {
      message.success("云端节点已连接");
    } else {
      message.warning("已保存地址，但当前节点未响应");
    }
  } catch (err) {
    message.error(formatError(err));
  } finally {
    savingServer.value = false;
  }
}

async function handleChangePassword() {
  if (!pwdForm.current || pwdForm.next.length < 8) {
    message.warning("请输入当前主密码，且新主密码至少 8 位");
    return;
  }
  if (pwdForm.next !== pwdForm.confirm) {
    message.warning("两次输入的新主密码不一致");
    return;
  }
  changingPwd.value = true;
  try {
    await Service.changeMasterPassword({
      currentMasterPassword: pwdForm.current,
      newMasterPassword: pwdForm.next,
    });
    pwdForm.current = "";
    pwdForm.next = "";
    pwdForm.confirm = "";
    message.success("主密码已更新（助记词依然有效）");
  } catch (err) {
    message.error(formatError(err));
  } finally {
    changingPwd.value = false;
  }
}

async function handleExportBackup() {
  try {
    const json = await Service.exportEncryptedBackup();
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dial-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    message.success("已导出密文快照（不包含任何明文）");
  } catch (err) {
    message.error(formatError(err));
  }
}
</script>

<template>
  <a-modal
    :open="open"
    title="设置与安全"
    :footer="null"
    width="540px"
    @cancel="emit('update:open', false)"
  >
    <div class="settings-seg" role="tablist" aria-label="设置分类">
      <button
        type="button"
        role="tab"
        :aria-selected="activeSection === 'general'"
        class="seg-tab"
        :class="{ active: activeSection === 'general' }"
        @click="activeSection = 'general'"
      >
        外观与云端同步
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="activeSection === 'security'"
        class="seg-tab"
        :class="{ active: activeSection === 'security' }"
        @click="activeSection = 'security'"
      >
        安全与离线备份
      </button>
    </div>

    <!-- General & Cloud -->
    <div v-if="activeSection === 'general'" class="stack">
      <div class="group">
        <div class="row">
          <div>
            <div class="label">界面外观</div>
            <div class="sub">切换浅色纸面与深空石墨主题</div>
          </div>
          <div class="theme-picker" role="radiogroup" aria-label="外观模式">
            <button
              type="button"
              role="radio"
              :aria-checked="!darkMode"
              class="theme-opt"
              :class="{ active: !darkMode }"
              @click="emit('update:darkMode', false)"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
              <span>浅色</span>
            </button>
            <button
              type="button"
              role="radio"
              :aria-checked="darkMode"
              class="theme-opt"
              :class="{ active: darkMode }"
              @click="emit('update:darkMode', true)"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
              <span>深色</span>
            </button>
          </div>
        </div>
      </div>

      <div class="group">
        <div class="group-top">
          <div>
            <div class="label">云端同步节点</div>
            <div class="sub">支持本地 Go 服务或 Vercel Serverless 部署地址</div>
          </div>
          <span class="node-pill" :class="{ online: vaultState.backendOnline }">
            <i class="dot" />
            <span>
              {{ vaultState.backendOnline ? `在线 · ${vaultState.backendStore || "cloud"}` : "离线" }}
            </span>
          </span>
        </div>

        <div class="inline" style="margin-top: 12px">
          <a-input
            v-model:value="serverDraft"
            class="kv-mono"
            placeholder="https://your-dial-api.vercel.app"
            @keydown.enter.prevent="saveServer"
          />
          <a-button type="primary" :loading="savingServer" @click="saveServer">检测保存</a-button>
        </div>
      </div>

      <div class="crypto-strip kv-mono">
        <span>Argon2id (64MiB)</span>
        <span>·</span>
        <span>HKDF-SHA256</span>
        <span>·</span>
        <span>AES-256-GCM</span>
        <span>·</span>
        <span>BIP-39</span>
      </div>
    </div>

    <!-- Security & Backup -->
    <div v-else class="stack">
      <div class="group">
        <div class="group-top" style="margin-bottom: 12px">
          <div>
            <div class="label">修改主密码</div>
            <div class="sub">仅重封本地数据密钥 DEK，原有 12 词助记词依然有效</div>
          </div>
          <span
            v-if="nextStrength.label"
            class="strength-label"
            :style="{ color: nextStrength.color }"
          >
            强度：{{ nextStrength.label }}
          </span>
        </div>

        <div class="pwd-stack">
          <a-input-password v-model:value="pwdForm.current" placeholder="当前主密码" />
          <div class="inline">
            <a-input-password v-model:value="pwdForm.next" placeholder="新主密码（至少 8 位）" />
            <a-input-password v-model:value="pwdForm.confirm" placeholder="确认新主密码" />
          </div>
          <div v-if="pwdForm.next" class="strength-bars" aria-hidden="true">
            <span
              v-for="n in 4"
              :key="n"
              :style="{
                background: n <= nextStrength.score ? nextStrength.color : 'var(--kv-border)',
              }"
            />
          </div>
          <div style="margin-top: 4px">
            <a-button type="primary" :loading="changingPwd" @click="handleChangePassword">
              更新主密码
            </a-button>
          </div>
        </div>
      </div>

      <div class="group">
        <div class="row">
          <div>
            <div class="label">导出加密密文快照</div>
            <div class="sub">仅包含密文与封装密钥，零明文泄露风险，适合离线冷备</div>
          </div>
          <a-button @click="handleExportBackup">
            <template #icon><DownloadOutlined /></template>
            导出 JSON
          </a-button>
        </div>
      </div>
    </div>
  </a-modal>
</template>

<style scoped>
.settings-seg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 3px;
  border-radius: 11px;
  background: var(--kv-chip);
  margin-top: 12px;
}

.seg-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-text-muted);
  height: 31px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 550;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
}

.seg-tab:hover {
  color: var(--kv-text);
}

.seg-tab.active {
  background: var(--kv-surface);
  color: var(--kv-text);
  box-shadow: var(--kv-shadow-pill);
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 14px;
}

.group {
  padding: 15px 16px;
  border-radius: 13px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
}

.group-top,
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.label {
  font-size: 13px;
  font-weight: 600;
  color: var(--kv-text);
}

.sub {
  font-size: 12px;
  color: var(--kv-text-muted);
  margin-top: 2px;
}

.theme-picker {
  display: inline-flex;
  padding: 3px;
  border-radius: 9px;
  background: var(--kv-chip);
  flex-shrink: 0;
}

.theme-opt {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-text-muted);
  font-size: 12px;
  font-weight: 550;
  padding: 5px 11px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: all 0.14s ease;
}

.theme-opt:hover {
  color: var(--kv-text);
}

.theme-opt.active {
  background: var(--kv-surface);
  color: var(--kv-text);
  box-shadow: var(--kv-shadow-pill);
}

.node-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 600;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--kv-warning-soft);
  color: var(--kv-warning);
  flex-shrink: 0;
}

.node-pill.online {
  background: var(--kv-success-soft);
  color: var(--kv-success);
}

.node-pill .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.inline {
  display: flex;
  gap: 8px;
}

.pwd-stack {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.strength-label {
  font-size: 11.5px;
  font-weight: 650;
}

.strength-bars {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
}

.strength-bars span {
  height: 3px;
  border-radius: 999px;
  transition: background 0.2s ease;
}

.crypto-strip {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--kv-chip);
  font-size: 11px;
  color: var(--kv-text-muted);
}
</style>
