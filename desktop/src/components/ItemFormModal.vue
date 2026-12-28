<script setup lang="ts">
import { reactive, ref, watch } from "vue";
import { message } from "antdv-next";
import { QrcodeOutlined, ReloadOutlined } from "@antdv-next/icons";
import { Service, type VaultItemView } from "../mygo";
import { formatError } from "../utils/clipboard";

const props = defineProps<{
  open: boolean;
  editingItem: VaultItemView | null;
}>();

const emit = defineEmits<{
  (e: "update:open", val: boolean): void;
  (e: "saved", item: VaultItemView): void;
}>();

const saving = ref(false);
const otpUriInput = ref("");
const showGenerator = ref(false);

const form = reactive({
  id: "",
  title: "",
  url: "",
  username: "",
  password: "",
  totpSecret: "",
  totpDigits: 6,
  totpPeriod: 30,
  totpAlgorithm: "SHA1",
  notes: "",
  tagsText: "",
  favorite: false,
});

const genOpts = reactive({
  length: 20,
  upper: true,
  lower: true,
  digits: true,
  symbols: true,
});

watch(
  () => [props.open, props.editingItem] as const,
  ([isOpen, item]) => {
    if (!isOpen) return;
    otpUriInput.value = "";
    showGenerator.value = false;
    if (item) {
      form.id = item.id;
      form.title = item.title;
      form.url = item.url;
      form.username = item.username;
      form.password = item.password;
      form.totpSecret = item.totpSecret || "";
      form.totpDigits = item.totpDigits || 6;
      form.totpPeriod = item.totpPeriod || 30;
      form.totpAlgorithm = item.totpAlgorithm || "SHA1";
      form.notes = item.notes || "";
      form.tagsText = (item.tags || []).join(", ");
      form.favorite = item.favorite;
    } else {
      form.id = "";
      form.title = "";
      form.url = "";
      form.username = "";
      form.password = "";
      form.totpSecret = "";
      form.totpDigits = 6;
      form.totpPeriod = 30;
      form.totpAlgorithm = "SHA1";
      form.notes = "";
      form.tagsText = "";
      form.favorite = false;
    }
  },
  { immediate: true },
);

async function handleGeneratePassword() {
  try {
    form.password = await Service.generatePassword({
      length: genOpts.length,
      upper: genOpts.upper,
      lower: genOpts.lower,
      digits: genOpts.digits,
      symbols: genOpts.symbols,
    });
  } catch (err) {
    message.error(formatError(err));
  }
}

async function handleParseOtpUri() {
  if (!otpUriInput.value.trim()) {
    message.warning("请先粘贴 otpauth://totp/... 链接");
    return;
  }
  try {
    const parsed = await Service.parseOTPAuthURI(otpUriInput.value.trim());
    form.totpSecret = parsed.secret;
    form.totpDigits = parsed.digits;
    form.totpPeriod = parsed.period;
    form.totpAlgorithm = parsed.algorithm;
    if (!form.title && parsed.issuer) form.title = parsed.issuer;
    if (!form.username && parsed.account) form.username = parsed.account;
    otpUriInput.value = "";
    message.success("已自动识别动态密码配置");
  } catch (err) {
    message.error(formatError(err));
  }
}

async function handleSubmit() {
  if (!form.title.trim()) {
    message.warning("请输入条目名称");
    return;
  }
  saving.value = true;
  try {
    const tags = form.tagsText
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const saved = await Service.saveItem({
      id: form.id,
      title: form.title.trim(),
      url: form.url.trim(),
      username: form.username.trim(),
      password: form.password,
      totpSecret: form.totpSecret.trim(),
      totpDigits: form.totpDigits,
      totpPeriod: form.totpPeriod,
      totpAlgorithm: form.totpAlgorithm,
      notes: form.notes,
      tags,
      favorite: form.favorite,
    });
    message.success(form.id ? "已加密更新并同步" : "已加密保存并同步");
    emit("saved", saved);
    emit("update:open", false);
  } catch (err) {
    message.error(formatError(err));
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <a-modal
    :open="open"
    :title="editingItem ? '编辑凭据' : '新建密码与动态码'"
    :confirm-loading="saving"
    ok-text="加密并同步"
    cancel-text="取消"
    width="540px"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <div class="modal-body">
      <div class="section-card">
        <div class="grid-2">
          <label class="field">
            <span>名称 <em>*</em></span>
            <a-input v-model:value="form.title" placeholder="GitHub、AWS、邮箱" />
          </label>
          <label class="field">
            <span>网站地址</span>
            <a-input v-model:value="form.url" placeholder="https://github.com" />
          </label>
        </div>

        <label class="field">
          <span>用户名 / 邮箱</span>
          <a-input v-model:value="form.username" placeholder="name@example.com" autocomplete="off" />
        </label>

        <div class="field">
          <div class="field-top">
            <span>登录密码</span>
            <button type="button" class="link-btn" @click="showGenerator = !showGenerator">
              {{ showGenerator ? "收起生成规则" : "密码生成规则" }}
            </button>
          </div>
          <div class="inline-row">
            <a-input-password
              v-model:value="form.password"
              class="kv-mono"
              placeholder="输入密码或点击随机生成"
              autocomplete="new-password"
            />
            <a-button @click="handleGeneratePassword">
              <template #icon><ReloadOutlined /></template>
              生成
            </a-button>
          </div>
        </div>

        <div v-if="showGenerator" class="gen-drawer">
          <div class="gen-top">
            <span>长度 <strong class="kv-mono">{{ genOpts.length }}</strong></span>
            <a-slider
              v-model:value="genOpts.length"
              :min="10"
              :max="48"
              style="flex: 1; margin: 0 4px"
              @after-change="handleGeneratePassword"
            />
          </div>
          <div class="gen-flags">
            <a-checkbox v-model:checked="genOpts.upper" @change="handleGeneratePassword">A-Z</a-checkbox>
            <a-checkbox v-model:checked="genOpts.lower" @change="handleGeneratePassword">a-z</a-checkbox>
            <a-checkbox v-model:checked="genOpts.digits" @change="handleGeneratePassword">0-9</a-checkbox>
            <a-checkbox v-model:checked="genOpts.symbols" @change="handleGeneratePassword">!@#</a-checkbox>
          </div>
        </div>
      </div>

      <div class="section-card">
        <div class="section-head">
          <span>动态密码 2FA（TOTP）</span>
          <span class="optional-tag">可选</span>
        </div>

        <div class="field">
          <span>粘贴 otpauth:// 链接快速识别</span>
          <div class="inline-row">
            <a-input
              v-model:value="otpUriInput"
              class="kv-mono"
              placeholder="otpauth://totp/GitHub:user?secret=..."
            />
            <a-button @click="handleParseOtpUri">
              <template #icon><QrcodeOutlined /></template>
              解析
            </a-button>
          </div>
        </div>

        <label class="field">
          <span>Base32 密钥</span>
          <a-input
            v-model:value="form.totpSecret"
            class="kv-mono"
            placeholder="例如：JBSWY3DPEHPK3PXP"
          />
        </label>

        <div class="grid-3">
          <label class="field">
            <span>位数</span>
            <a-select
              v-model:value="form.totpDigits"
              :options="[
                { label: '6 位', value: 6 },
                { label: '8 位', value: 8 },
              ]"
            />
          </label>
          <label class="field">
            <span>周期（秒）</span>
            <a-input-number v-model:value="form.totpPeriod" :min="15" :max="120" style="width: 100%" />
          </label>
          <label class="field">
            <span>算法</span>
            <a-select
              v-model:value="form.totpAlgorithm"
              :options="[
                { label: 'SHA1', value: 'SHA1' },
                { label: 'SHA256', value: 'SHA256' },
                { label: 'SHA512', value: 'SHA512' },
              ]"
            />
          </label>
        </div>
      </div>

      <div class="section-card">
        <div class="grid-meta">
          <label class="field" style="flex: 1">
            <span>标签（逗号分隔）</span>
            <a-input v-model:value="form.tagsText" placeholder="工作, 服务器, 常用" />
          </label>
          <div class="fav-switch">
            <span>收藏</span>
            <a-switch v-model:checked="form.favorite" size="small" />
          </div>
        </div>

        <label class="field">
          <span>备注</span>
          <a-textarea v-model:value="form.notes" :rows="2" placeholder="密保信息或恢复说明" />
        </label>
      </div>
    </div>
  </a-modal>
</template>

<style scoped>
.modal-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 14px;
}

.section-card {
  padding: 14px;
  border-radius: 12px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--kv-text);
}

.optional-tag {
  font-size: 11px;
  font-weight: 500;
  color: var(--kv-text-faint);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field > span,
.field-top {
  font-size: 12px;
  font-weight: 500;
  color: var(--kv-text-secondary);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.field em {
  color: var(--kv-danger);
  font-style: normal;
}

.link-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-accent);
  font-size: 11.5px;
  cursor: pointer;
  padding: 0;
}

.inline-row {
  display: flex;
  gap: 8px;
}

.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.grid-3 {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 10px;
}

.grid-meta {
  display: flex;
  align-items: flex-end;
  gap: 14px;
}

.fav-switch {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  font-size: 12px;
  color: var(--kv-text-secondary);
}

.gen-drawer {
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--kv-surface);
  border: 1px solid var(--kv-border);
}

.gen-top {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--kv-text-secondary);
}

.gen-flags {
  display: flex;
  gap: 12px;
  margin-top: 6px;
}
</style>
