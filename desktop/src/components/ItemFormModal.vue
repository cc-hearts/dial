<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { message } from "antdv-next";
import { QrcodeOutlined, ReloadOutlined, StarFilled, StarOutlined } from "@antdv-next/icons";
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

const parsedTags = computed(() =>
  form.tagsText
    .split(/[,，]/)
    .map((t) => t.trim())
    .filter(Boolean),
);

const pwStrength = computed(() => {
  const pw = form.password;
  if (!pw) return { score: 0, label: "", color: "" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 14) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) && /[^a-zA-Z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 1, label: "较弱", color: "var(--kv-danger)" };
  if (score === 2) return { score: 2, label: "一般", color: "var(--kv-warning)" };
  if (score === 3) return { score: 3, label: "强", color: "var(--kv-accent)" };
  return { score: 4, label: "极强", color: "var(--kv-success)" };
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
  if (!genOpts.upper && !genOpts.lower && !genOpts.digits && !genOpts.symbols) {
    genOpts.lower = true;
  }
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

function toggleGenFlag(key: "upper" | "lower" | "digits" | "symbols") {
  const next = !genOpts[key];
  const activeCount =
    Number(genOpts.upper) +
    Number(genOpts.lower) +
    Number(genOpts.digits) +
    Number(genOpts.symbols);
  if (!next && activeCount <= 1) return;
  genOpts[key] = next;
  void handleGeneratePassword();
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
      tags: parsedTags.value,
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
    :title="editingItem ? '编辑加密凭据' : '新建密码与动态码'"
    :confirm-loading="saving"
    ok-text="加密并同步"
    cancel-text="取消"
    width="560px"
    @ok="handleSubmit"
    @cancel="emit('update:open', false)"
  >
    <p class="modal-subtitle">所有敏感字段将在本地通过 AES-256-GCM 加密后同步。</p>

    <div class="modal-body">
      <!-- Basic Credentials -->
      <div class="section-card">
        <div class="section-head">
          <span>基础凭据</span>
          <button
            type="button"
            class="fav-pill"
            :class="{ active: form.favorite }"
            @click="form.favorite = !form.favorite"
          >
            <StarFilled v-if="form.favorite" />
            <StarOutlined v-else />
            <span>{{ form.favorite ? "已收藏" : "收藏" }}</span>
          </button>
        </div>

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
            <span class="pw-head-left">
              <span>登录密码</span>
              <span
                v-if="pwStrength.label"
                class="pw-strength-badge"
                :style="{ color: pwStrength.color }"
              >
                {{ pwStrength.label }}
              </span>
            </span>
            <button type="button" class="link-btn" @click="showGenerator = !showGenerator">
              {{ showGenerator ? "收起生成规则" : "自定义生成规则" }}
            </button>
          </div>

          <div class="inline-row">
            <a-input-password
              v-model:value="form.password"
              class="kv-mono"
              placeholder="输入密码或点击右侧生成"
              autocomplete="new-password"
            />
            <a-button @click="handleGeneratePassword">
              <template #icon><ReloadOutlined /></template>
              随机生成
            </a-button>
          </div>

          <div v-if="form.password" class="strength-bars" aria-hidden="true">
            <span
              v-for="n in 4"
              :key="n"
              :style="{
                background: n <= pwStrength.score ? pwStrength.color : 'var(--kv-border)',
              }"
            />
          </div>
        </div>

        <div v-if="showGenerator" class="gen-drawer">
          <div class="gen-top">
            <span class="gen-label">长度</span>
            <a-slider
              v-model:value="genOpts.length"
              :min="10"
              :max="48"
              style="flex: 1; margin: 0 4px"
              @after-change="handleGeneratePassword"
            />
            <span class="gen-len kv-mono">{{ genOpts.length }} 位</span>
          </div>
          <div class="gen-pills">
            <button
              type="button"
              class="flag-pill kv-mono"
              :class="{ on: genOpts.upper }"
              @click="toggleGenFlag('upper')"
            >
              A-Z
            </button>
            <button
              type="button"
              class="flag-pill kv-mono"
              :class="{ on: genOpts.lower }"
              @click="toggleGenFlag('lower')"
            >
              a-z
            </button>
            <button
              type="button"
              class="flag-pill kv-mono"
              :class="{ on: genOpts.digits }"
              @click="toggleGenFlag('digits')"
            >
              0-9
            </button>
            <button
              type="button"
              class="flag-pill kv-mono"
              :class="{ on: genOpts.symbols }"
              @click="toggleGenFlag('symbols')"
            >
              !@#
            </button>
          </div>
        </div>
      </div>

      <!-- 2FA TOTP Section -->
      <div class="section-card">
        <div class="section-head">
          <span>动态密码 2FA（TOTP）</span>
          <span v-if="form.totpSecret.trim()" class="status-tag ready">已配置</span>
          <span v-else class="status-tag">可选</span>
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

      <!-- Organization & Notes -->
      <div class="section-card">
        <label class="field">
          <span>标签（逗号分隔）</span>
          <a-input v-model:value="form.tagsText" placeholder="工作, 服务器, 常用" />
          <div v-if="parsedTags.length > 0" class="tag-preview">
            <span v-for="tg in parsedTags" :key="tg" class="tag-chip">#{{ tg }}</span>
          </div>
        </label>

        <label class="field">
          <span>备注</span>
          <a-textarea v-model:value="form.notes" :rows="2" placeholder="密保问题、恢复码或其他说明" />
        </label>
      </div>
    </div>
  </a-modal>
</template>

<style scoped>
.modal-subtitle {
  margin: 0 0 14px;
  font-size: 12.5px;
  color: var(--kv-text-muted);
}

.modal-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 64vh;
  overflow-y: auto;
  padding-right: 2px;
}

.section-card {
  padding: 14px 15px;
  border-radius: 13px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
  font-weight: 650;
  color: var(--kv-text);
}

.status-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 1.5px 8px;
  border-radius: 999px;
  background: var(--kv-chip);
  color: var(--kv-text-faint);
}

.status-tag.ready {
  background: var(--kv-success-soft);
  color: var(--kv-success);
}

.fav-pill {
  appearance: none;
  border: 1px solid var(--kv-border);
  background: var(--kv-surface);
  color: var(--kv-text-muted);
  font-size: 11.5px;
  font-weight: 500;
  padding: 3px 9px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: all 0.14s ease;
}

.fav-pill:hover {
  color: var(--kv-text);
}

.fav-pill.active {
  background: var(--kv-warning-soft);
  border-color: transparent;
  color: var(--kv-star);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field > span,
.field-top {
  font-size: 12px;
  font-weight: 550;
  color: var(--kv-text-secondary);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.pw-head-left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.pw-strength-badge {
  font-size: 11px;
  font-weight: 650;
}

.field em {
  color: var(--kv-danger);
  font-style: normal;
}

.link-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-text-muted);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  padding: 0;
}

.link-btn:hover {
  color: var(--kv-text);
  text-decoration: underline;
}

.inline-row {
  display: flex;
  gap: 8px;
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
  transition: background 0.2s ease;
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

.gen-drawer {
  padding: 11px 13px;
  border-radius: 10px;
  background: var(--kv-surface);
  border: 1px solid var(--kv-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gen-top {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--kv-text-secondary);
}

.gen-label {
  font-weight: 550;
}

.gen-len {
  font-size: 11.5px;
  font-weight: 650;
  color: var(--kv-text);
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--kv-chip);
}

.gen-pills {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.flag-pill {
  appearance: none;
  border: 1px solid var(--kv-border);
  background: var(--kv-surface-subtle);
  color: var(--kv-text-muted);
  height: 29px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}

.flag-pill:hover {
  color: var(--kv-text);
}

.flag-pill.on {
  background: var(--kv-primary);
  border-color: var(--kv-primary);
  color: var(--kv-primary-fg);
}

.tag-preview {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 2px;
}

.tag-chip {
  font-size: 11px;
  font-weight: 500;
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--kv-surface);
  border: 1px solid var(--kv-border);
  color: var(--kv-text-secondary);
}
</style>
