<script setup lang="ts">
import { reactive, ref, watch } from "vue";
import { message } from "antdv-next";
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

const serverDraft = ref(props.vaultState.serverUrl);
const savingServer = ref(false);
const changingPwd = ref(false);

const pwdForm = reactive({
  current: "",
  next: "",
  confirm: "",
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
    a.download = `keyvault-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`;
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
    width="520px"
    @cancel="emit('update:open', false)"
  >
    <div class="stack">
      <div class="group">
        <div class="row">
          <div>
            <div class="label">深色外观</div>
            <div class="sub">切换浅色纸面与深空石墨界面</div>
          </div>
          <a-switch :checked="darkMode" @change="(val: boolean) => emit('update:darkMode', val)" />
        </div>
      </div>

      <div class="group">
        <div class="label">云端同步节点（本地 Go / Vercel）</div>
        <div class="sub" style="margin: 2px 0 10px">
          状态：{{ vaultState.backendOnline ? `在线 (${vaultState.backendStore})` : "离线" }}
        </div>
        <div class="inline">
          <a-input
            v-model:value="serverDraft"
            class="kv-mono"
            placeholder="https://your-keyvault.vercel.app"
          />
          <a-button type="primary" :loading="savingServer" @click="saveServer">检测保存</a-button>
        </div>
      </div>

      <div class="group">
        <div class="label" style="margin-bottom: 10px">修改主密码</div>
        <div class="pwd-stack">
          <a-input-password v-model:value="pwdForm.current" placeholder="当前主密码" />
          <div class="inline">
            <a-input-password v-model:value="pwdForm.next" placeholder="新主密码（至少 8 位）" />
            <a-input-password v-model:value="pwdForm.confirm" placeholder="确认新主密码" />
          </div>
          <div>
            <a-button :loading="changingPwd" @click="handleChangePassword">更新主密码</a-button>
          </div>
        </div>
      </div>

      <div class="group">
        <div class="row">
          <div>
            <div class="label">加密密文快照</div>
            <div class="sub">仅含密文与封装密钥，可用于本地冷备份</div>
          </div>
          <a-button @click="handleExportBackup">导出 JSON</a-button>
        </div>
      </div>
    </div>
  </a-modal>
</template>

<style scoped>
.stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 14px;
}

.group {
  padding: 14px;
  border-radius: 12px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
}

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
}

.inline {
  display: flex;
  gap: 8px;
}

.pwd-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
