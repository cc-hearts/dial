<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { message } from "antdv-next";
import {
  CheckOutlined,
  CloseCircleFilled,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  LockOutlined,
  LogoutOutlined,
  PlusOutlined,
  SearchOutlined,
  SettingOutlined,
  StarFilled,
  StarOutlined,
  SyncOutlined,
} from "@antdv-next/icons";
import { Service, type LiveTOTP, type VaultItemView, type VaultState } from "../mygo";
import { copySecret, formatError, formatTotpCode } from "../utils/clipboard";
import ItemFormModal from "./ItemFormModal.vue";
import SettingsModal from "./SettingsModal.vue";

const props = defineProps<{
  vaultState: VaultState;
  items: VaultItemView[];
  liveTotps: Record<string, LiveTOTP>;
  darkMode: boolean;
}>();

const emit = defineEmits<{
  (e: "refresh"): void;
  (e: "sync"): void;
  (e: "locked", state: VaultState): void;
  (e: "stateUpdated", state: VaultState): void;
  (e: "update:darkMode", val: boolean): void;
}>();

const activeFilter = ref<"all" | "totp" | "favorite">("all");
const activeTag = ref<string>("");
const searchQuery = ref("");
const searchInputRef = ref<HTMLInputElement | null>(null);
const selectedId = ref<string>("");
const showPassword = ref(false);
const syncing = ref(false);
const modalOpen = ref(false);
const editingItem = ref<VaultItemView | null>(null);
const settingsOpen = ref(false);
const copiedField = ref<string>("");
const creatingDemo = ref(false);

let copiedTimer: ReturnType<typeof setTimeout> | null = null;

function handleGlobalKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    searchInputRef.value?.focus();
    searchInputRef.value?.select();
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
    e.preventDefault();
    openCreate();
    return;
  }

  if (modalOpen.value || settingsOpen.value) return;
  const tag = (document.activeElement?.tagName || "").toLowerCase();
  const isSearchFocused = document.activeElement === searchInputRef.value;
  if ((tag === "input" && !isSearchFocused) || tag === "textarea") return;

  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const list = filteredItems.value;
    if (list.length === 0) return;
    e.preventDefault();
    const curIdx = list.findIndex((it) => it.id === selectedId.value);
    const delta = e.key === "ArrowDown" ? 1 : -1;
    const nextIdx = curIdx === -1 ? 0 : (curIdx + delta + list.length) % list.length;
    selectedId.value = list[nextIdx]?.id || "";
  }
}

onMounted(() => window.addEventListener("keydown", handleGlobalKeydown));
onUnmounted(() => {
  window.removeEventListener("keydown", handleGlobalKeydown);
  if (copiedTimer) clearTimeout(copiedTimer);
});

const allTags = computed(() => {
  const counts = new Map<string, number>();
  for (const item of props.items) {
    for (const tg of item.tags || []) {
      counts.set(tg, (counts.get(tg) || 0) + 1);
    }
  }
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
});

const filteredItems = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return props.items.filter((item) => {
    if (activeFilter.value === "totp" && !item.hasTotp) return false;
    if (activeFilter.value === "favorite" && !item.favorite) return false;
    if (activeTag.value && !(item.tags || []).includes(activeTag.value)) return false;
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.username.toLowerCase().includes(q) ||
      item.url.toLowerCase().includes(q) ||
      item.notes.toLowerCase().includes(q) ||
      (item.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  });
});

watch(
  filteredItems,
  (list) => {
    if (list.length === 0) {
      selectedId.value = "";
      return;
    }
    if (!list.some((it) => it.id === selectedId.value)) {
      selectedId.value = list[0]?.id || "";
    }
  },
  { immediate: true },
);

watch(selectedId, () => {
  showPassword.value = false;
  copiedField.value = "";
});

const selectedItem = computed(
  () => filteredItems.value.find((it) => it.id === selectedId.value) || null,
);

const totpCount = computed(() => props.items.filter((i) => i.hasTotp).length);
const favoriteCount = computed(() => props.items.filter((i) => i.favorite).length);

const activeViewTitle = computed(() => {
  if (activeTag.value) return `#${activeTag.value}`;
  if (activeFilter.value === "totp") return "动态密码";
  if (activeFilter.value === "favorite") return "已收藏";
  return "全部条目";
});

const lastSyncLabel = computed(() => {
  if (!props.vaultState.backendOnline) return "离线缓存";
  const ts = props.vaultState.lastSyncedAt;
  if (!ts) return "已连接";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "刚刚同步";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
});

function selectCategory(cat: "all" | "totp" | "favorite") {
  activeFilter.value = cat;
  activeTag.value = "";
}

function selectTag(tag: string) {
  activeTag.value = activeTag.value === tag ? "" : tag;
  activeFilter.value = "all";
}

function getTotp(item: VaultItemView): LiveTOTP {
  const live = props.liveTotps[item.id];
  if (live) return live;
  return {
    code: item.totpCode,
    remaining: item.totpRemaining || item.totpPeriod || 30,
    period: item.totpPeriod || 30,
  };
}

const DIAL_RING_RADIUS = 18;
const DIAL_RING_CIRCUMFERENCE = 2 * Math.PI * DIAL_RING_RADIUS;

function totpRingOffset(remaining: number, period: number): number {
  const ratio = Math.max(0, Math.min(1, remaining / Math.max(1, period)));
  return DIAL_RING_CIRCUMFERENCE * (1 - ratio);
}

function totpProgressPercent(remaining: number, period: number): number {
  return Math.max(0, Math.min(100, (remaining / Math.max(1, period)) * 100));
}

function totpRingColor(remaining: number): string {
  if (remaining <= 5) return "var(--kv-danger)";
  if (remaining <= 10) return "var(--kv-warning)";
  return "var(--kv-text)";
}

function displayHost(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

interface PwToken {
  ch: string;
  kind: "alpha" | "digit" | "symbol";
}

function tokenizePassword(pw: string): PwToken[] {
  return Array.from(pw).map((ch) => {
    if (/[0-9]/.test(ch)) return { ch, kind: "digit" };
    if (/[a-zA-Z]/.test(ch)) return { ch, kind: "alpha" };
    return { ch, kind: "symbol" };
  });
}

function passwordStrength(pw: string): { label: string; score: number; color: string } {
  if (!pw) return { label: "未设置", score: 0, color: "var(--kv-text-faint)" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 14) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) && /[^a-zA-Z0-9]/.test(pw)) score++;
  if (score <= 1) return { label: "较弱", score: 1, color: "var(--kv-danger)" };
  if (score === 2) return { label: "一般", score: 2, color: "var(--kv-warning)" };
  if (score === 3) return { label: "强", score: 3, color: "var(--kv-text)" };
  return { label: "极强", score: 4, color: "var(--kv-success)" };
}

async function copyField(key: string, value: string, label: string, clearSeconds: number) {
  const ok = await copySecret(value, label, clearSeconds);
  if (!ok) return;
  copiedField.value = key;
  if (copiedTimer) clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => {
    copiedField.value = "";
  }, 1800);
}

function openCreate() {
  editingItem.value = null;
  modalOpen.value = true;
}

function openEdit(item: VaultItemView) {
  editingItem.value = item;
  modalOpen.value = true;
}

function onItemSaved(saved: VaultItemView) {
  selectedId.value = saved.id;
  emit("refresh");
}

async function createSampleEntry() {
  creatingDemo.value = true;
  try {
    const pw = await Service.generatePassword({
      length: 20,
      upper: true,
      lower: true,
      digits: true,
      symbols: true,
    });
    const saved = await Service.saveItem({
      id: "",
      title: "GitHub",
      url: "https://github.com",
      username: props.vaultState.email || "demo@example.com",
      password: pw,
      totpSecret: "JBSWY3DPEHPK3PXP",
      totpDigits: 6,
      totpPeriod: 30,
      totpAlgorithm: "SHA1",
      notes: "示例条目，包含自动生成的 20 位强密码与 30 秒动态验证码。",
      tags: ["开发", "常用"],
      favorite: true,
    });
    selectedId.value = saved.id;
    emit("refresh");
    message.success("已创建示例条目（含动态验证码）");
  } catch (err) {
    message.error(formatError(err));
  } finally {
    creatingDemo.value = false;
  }
}

async function handleDelete(item: VaultItemView) {
  try {
    await Service.deleteItem(item.id);
    message.success(`已删除「${item.title}」`);
    emit("refresh");
  } catch (err) {
    message.error(formatError(err));
  }
}

async function handleToggleFavorite(item: VaultItemView) {
  try {
    await Service.saveItem({
      id: item.id,
      title: item.title,
      url: item.url,
      username: item.username,
      password: item.password,
      totpSecret: item.totpSecret,
      totpDigits: item.totpDigits,
      totpPeriod: item.totpPeriod,
      totpAlgorithm: item.totpAlgorithm,
      notes: item.notes,
      tags: item.tags,
      favorite: !item.favorite,
    });
    emit("refresh");
  } catch (err) {
    message.error(formatError(err));
  }
}

async function handleSync() {
  syncing.value = true;
  try {
    emit("sync");
  } finally {
    setTimeout(() => {
      syncing.value = false;
    }, 450);
  }
}

async function handleLock() {
  const state = await Service.lock();
  message.info("已锁定，内存密钥已清除");
  emit("locked", state);
}

async function handleLogout() {
  const state = await Service.logout();
  emit("locked", state);
}
</script>

<template>
  <div class="shell">
    <!-- Left Navigation Rail -->
    <aside class="rail">
      <div class="rail-drag-zone" aria-hidden="true" />

      <div class="rail-header">
        <div class="rail-mark" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 28 28" fill="none">
            <circle cx="14" cy="14" r="10.5" stroke="currentColor" stroke-width="2" />
            <circle cx="14" cy="14" r="2.8" fill="currentColor" />
            <path d="M14 3.5V6.2M14 21.8V24.5M3.5 14H6.2M21.8 14H24.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            <path d="M16.2 11.8L19.4 8.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </div>
        <div class="rail-identity">
          <div class="rail-title">Dial</div>
          <div class="rail-user" :title="vaultState.email">{{ vaultState.email }}</div>
        </div>
        <button
          type="button"
          class="icon-btn subtle"
          :title="darkMode ? '切换浅色外观' : '切换深色外观'"
          :aria-label="darkMode ? '切换浅色模式' : '切换深色模式'"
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
      </div>

      <div class="rail-section-label">保险库</div>
      <nav class="rail-nav" aria-label="主分类">
        <button
          type="button"
          class="nav-row"
          :class="{ active: activeFilter === 'all' && !activeTag }"
          @click="selectCategory('all')"
        >
          <span class="nav-label">
            <svg class="nav-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <circle cx="9.5" cy="12" r="2.1" />
              <path d="M11.6 12H17.5M15.5 12v2.1" />
            </svg>
            <span>全部条目</span>
          </span>
          <span class="nav-badge kv-mono">{{ items.length }}</span>
        </button>

        <button
          type="button"
          class="nav-row"
          :class="{ active: activeFilter === 'totp' }"
          @click="selectCategory('totp')"
        >
          <span class="nav-label">
            <svg class="nav-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span>动态密码</span>
          </span>
          <span class="nav-badge kv-mono">{{ totpCount }}</span>
        </button>

        <button
          type="button"
          class="nav-row"
          :class="{ active: activeFilter === 'favorite' }"
          @click="selectCategory('favorite')"
        >
          <span class="nav-label">
            <svg class="nav-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polygon points="12 3.5 14.8 9.2 21 10.1 16.5 14.5 17.6 20.7 12 17.7 6.4 20.7 7.5 14.5 3 10.1 9.2 9.2 12 3.5" />
            </svg>
            <span>已收藏</span>
          </span>
          <span class="nav-badge kv-mono">{{ favoriteCount }}</span>
        </button>
      </nav>

      <template v-if="allTags.length > 0">
        <div class="rail-section-label" style="margin-top: 18px">标签</div>
        <div class="tag-nav">
          <button
            v-for="[tg, count] in allTags"
            :key="tg"
            type="button"
            class="nav-row"
            :class="{ active: activeTag === tg }"
            @click="selectTag(tg)"
          >
            <span class="nav-label">
              <span class="hash kv-mono">#</span>
              <span>{{ tg }}</span>
            </span>
            <span class="nav-badge kv-mono">{{ count }}</span>
          </button>
        </div>
      </template>

      <div class="rail-spacer" />

      <div class="rail-footer">
        <div class="sync-status-row">
          <div class="sync-info">
            <span class="cloud-dot" :class="{ online: vaultState.backendOnline }" />
            <span class="sync-text">{{ lastSyncLabel }}</span>
          </div>
          <button
            type="button"
            class="sync-trigger"
            :disabled="syncing"
            title="立即同步"
            aria-label="立即与云端同步"
            @click="handleSync"
          >
            <SyncOutlined :spin="syncing" />
          </button>
        </div>

        <div class="rail-tool-grid">
          <button type="button" class="tool-cell" @click="settingsOpen = true">
            <SettingOutlined />
            <span>设置</span>
          </button>
          <button type="button" class="tool-cell" title="锁定保险库" @click="handleLock">
            <LockOutlined />
            <span>锁定</span>
          </button>
          <button type="button" class="tool-cell danger" title="退出账号" @click="handleLogout">
            <LogoutOutlined />
            <span>退出</span>
          </button>
        </div>
      </div>
    </aside>

    <!-- Middle List Card -->
    <section class="panel list-panel">
      <div class="list-topbar">
        <label class="search-box">
          <SearchOutlined class="search-ico" />
          <input
            ref="searchInputRef"
            v-model="searchQuery"
            type="text"
            placeholder="搜索账号、网站、标签"
            aria-label="搜索条目"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="search-clear"
            aria-label="清除搜索"
            @click="searchQuery = ''"
          >
            <CloseCircleFilled />
          </button>
          <kbd v-else class="kbd-hint kv-mono">⌘K</kbd>
        </label>

        <button
          type="button"
          class="add-btn"
          title="新增密码或动态码 (⌘N)"
          aria-label="新增条目"
          @click="openCreate"
        >
          <PlusOutlined />
        </button>
      </div>

      <div class="list-subheader">
        <span class="list-context">{{ activeViewTitle }}</span>
        <span class="list-count kv-mono">{{ filteredItems.length }}</span>
      </div>

      <div class="list-scroll" role="listbox" aria-label="凭据列表">
        <div v-if="filteredItems.length === 0" class="list-empty">
          <p class="empty-title">{{ items.length === 0 ? "保险库还是空的" : "没有找到匹配条目" }}</p>
          <p class="empty-sub">
            {{ items.length === 0 ? "添加你的第一个密码或 2FA 动态码" : "尝试换个关键词或切换左侧分类" }}
          </p>
          <div v-if="items.length === 0" class="empty-actions">
            <a-button type="primary" size="small" @click="openCreate">
              <template #icon><PlusOutlined /></template>
              新建条目
            </a-button>
            <a-button size="small" :loading="creatingDemo" @click="createSampleEntry">
              导入示例
            </a-button>
          </div>
        </div>

        <div
          v-for="item in filteredItems"
          :key="item.id"
          role="option"
          :aria-selected="item.id === selectedId"
          tabindex="0"
          class="item-row"
          :class="{ selected: item.id === selectedId }"
          @click="selectedId = item.id"
          @keydown.enter.prevent="selectedId = item.id"
        >
          <div class="item-monogram">
            {{ (item.title || "?").slice(0, 1).toUpperCase() }}
          </div>
          <div class="item-text">
            <div class="item-top">
              <span class="item-name">{{ item.title }}</span>
              <StarFilled v-if="item.favorite" class="item-star" />
            </div>
            <div class="item-meta">{{ item.username || displayHost(item.url) || "未填写账号" }}</div>
          </div>
          <button
            v-if="item.hasTotp"
            type="button"
            class="item-otp-chip kv-mono"
            :class="{
              expiring: getTotp(item).remaining <= 5,
              copied: copiedField === `list-${item.id}`,
            }"
            title="点击直接复制动态码"
            @click.stop="copyField(`list-${item.id}`, getTotp(item).code, `${item.title} 动态码`, 20)"
          >
            <span v-if="copiedField === `list-${item.id}`" class="otp-chip-copied">已复制</span>
            <span v-else>{{ formatTotpCode(getTotp(item).code) }}</span>
            <span
              class="otp-mini-bar"
              :style="{
                width: `${totpProgressPercent(getTotp(item).remaining, getTotp(item).period)}%`,
                background: totpRingColor(getTotp(item).remaining),
              }"
            />
          </button>
        </div>
      </div>

      <footer class="list-footer kv-mono">
        <span>{{ items.length }} 项</span>
        <span class="foot-dot">·</span>
        <span>{{ totpCount }} 项 2FA</span>
      </footer>
    </section>

    <!-- Right Detail Card -->
    <main class="panel detail-panel">
      <div v-if="!selectedItem" class="detail-placeholder">
        <div class="placeholder-glyph" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 28 28" fill="none">
            <circle cx="14" cy="14" r="10.5" stroke="currentColor" stroke-width="1.6" />
            <circle cx="14" cy="14" r="2.8" fill="currentColor" />
            <path d="M14 3.5V6.2M14 21.8V24.5M3.5 14H6.2M21.8 14H24.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </div>
        <h3>选择或新增一条凭据</h3>
        <p>所有密码与 TOTP 密钥均在本地用 AES-256-GCM 加密后同步。</p>
        <div class="placeholder-hints kv-mono">
          <span><kbd>⌘N</kbd> 新建</span>
          <span><kbd>⌘K</kbd> 搜索</span>
          <span><kbd>↑↓</kbd> 切换</span>
        </div>
      </div>

      <div v-else class="detail-wrap">
        <div class="detail-drag-bar">
          <div class="detail-actions">
            <button
              type="button"
              class="icon-btn"
              :class="{ starred: selectedItem.favorite }"
              :title="selectedItem.favorite ? '取消收藏' : '收藏'"
              :aria-label="selectedItem.favorite ? '取消收藏' : '收藏'"
              @click="handleToggleFavorite(selectedItem)"
            >
              <StarFilled v-if="selectedItem.favorite" />
              <StarOutlined v-else />
            </button>
            <button type="button" class="action-btn" @click="openEdit(selectedItem)">
              <EditOutlined />
              <span>编辑</span>
            </button>
            <a-popconfirm
              title="删除此条目？"
              description="删除记录将同步到云端密文库。"
              ok-text="删除"
              cancel-text="取消"
              @confirm="handleDelete(selectedItem)"
            >
              <button type="button" class="icon-btn danger" title="删除条目" aria-label="删除条目">
                <DeleteOutlined />
              </button>
            </a-popconfirm>
          </div>
        </div>

        <div class="detail-scroll">
          <div class="detail-inner">
            <!-- Hero Identity -->
            <section class="detail-hero">
              <div class="hero-monogram">
                {{ (selectedItem.title || "?").slice(0, 1).toUpperCase() }}
              </div>
              <div class="hero-meta">
                <div class="hero-title-row">
                  <h1>{{ selectedItem.title }}</h1>
                  <span v-if="selectedItem.hasTotp" class="badge-2fa kv-mono">2FA</span>
                </div>
                <div class="hero-sub">
                  <a
                    v-if="selectedItem.url"
                    :href="selectedItem.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="domain-link"
                  >
                    {{ displayHost(selectedItem.url) }} ↗
                  </a>
                  <span v-else class="domain-muted">个人条目</span>
                  <template v-if="selectedItem.tags?.length">
                    <span class="sub-dot">·</span>
                    <span v-for="tg in selectedItem.tags" :key="tg" class="tag-pill">#{{ tg }}</span>
                  </template>
                </div>
              </div>
            </section>

            <!-- Quiet Precision TOTP Module (No gradients, no glow) -->
            <section
              v-if="selectedItem.hasTotp"
              class="otp-module"
              :class="{ expiring: getTotp(selectedItem).remaining <= 5 }"
              aria-label="实时动态验证码"
            >
              <div class="otp-left">
                <div class="otp-caption">
                  <span>动态验证码</span>
                  <span class="kv-mono otp-spec">
                    {{ selectedItem.totpAlgorithm }} · {{ getTotp(selectedItem).period }}s
                  </span>
                </div>
                <button
                  type="button"
                  class="otp-digits kv-mono"
                  :class="{ expiring: getTotp(selectedItem).remaining <= 5 }"
                  title="点击复制动态码"
                  @click="copyField('totp', getTotp(selectedItem).code, '动态验证码', 20)"
                >
                  {{ formatTotpCode(getTotp(selectedItem).code) }}
                </button>
              </div>

              <div class="otp-right">
                <div class="ring-wrap" :title="`剩余 ${getTotp(selectedItem).remaining} 秒`">
                  <svg width="42" height="42" viewBox="0 0 42 42" aria-hidden="true">
                    <circle
                      cx="21"
                      cy="21"
                      :r="DIAL_RING_RADIUS"
                      fill="none"
                      stroke="var(--kv-border-strong)"
                      stroke-opacity="0.5"
                      stroke-width="2.2"
                    />
                    <circle
                      cx="21"
                      cy="21"
                      :r="DIAL_RING_RADIUS"
                      fill="none"
                      :stroke="totpRingColor(getTotp(selectedItem).remaining)"
                      stroke-width="2.4"
                      stroke-linecap="round"
                      :stroke-dasharray="DIAL_RING_CIRCUMFERENCE"
                      :stroke-dashoffset="totpRingOffset(getTotp(selectedItem).remaining, getTotp(selectedItem).period)"
                      transform="rotate(-90 21 21)"
                      style="transition: stroke-dashoffset 0.35s linear, stroke 0.2s ease"
                    />
                  </svg>
                  <span
                    class="ring-sec kv-mono"
                    :style="{ color: getTotp(selectedItem).remaining <= 5 ? 'var(--kv-danger)' : undefined }"
                  >
                    {{ getTotp(selectedItem).remaining }}
                  </span>
                </div>

                <button
                  type="button"
                  class="copy-primary"
                  :class="{ copied: copiedField === 'totp' }"
                  @click="copyField('totp', getTotp(selectedItem).code, '动态验证码', 20)"
                >
                  <CheckOutlined v-if="copiedField === 'totp'" />
                  <CopyOutlined v-else />
                  <span>{{ copiedField === "totp" ? "已复制" : "复制" }}</span>
                </button>
              </div>
            </section>

            <!-- Credential Rows -->
            <section class="cred-card">
              <div class="cred-row">
                <div class="cred-body">
                  <div class="cred-label">用户名 / 邮箱</div>
                  <div class="cred-val kv-mono">{{ selectedItem.username || "—" }}</div>
                </div>
                <div v-if="selectedItem.username" class="cred-tools">
                  <button
                    type="button"
                    class="row-action-btn"
                    :class="{ copied: copiedField === 'user' }"
                    aria-label="复制用户名"
                    @click="copyField('user', selectedItem.username, '用户名', 0)"
                  >
                    <CheckOutlined v-if="copiedField === 'user'" />
                    <CopyOutlined v-else />
                    <span>{{ copiedField === "user" ? "已复制" : "复制" }}</span>
                  </button>
                </div>
              </div>

              <div class="cred-row">
                <div class="cred-body">
                  <div class="cred-label-row">
                    <span class="cred-label">登录密码</span>
                    <div v-if="selectedItem.password" class="strength-inline">
                      <div class="strength-mini-bars" aria-hidden="true">
                        <span
                          v-for="n in 4"
                          :key="n"
                          :style="{
                            background:
                              n <= passwordStrength(selectedItem.password).score
                                ? passwordStrength(selectedItem.password).color
                                : 'var(--kv-border-strong)',
                          }"
                        />
                      </div>
                      <span
                        class="strength-pill"
                        :style="{ color: passwordStrength(selectedItem.password).color }"
                      >
                        {{ passwordStrength(selectedItem.password).label }}
                      </span>
                    </div>
                  </div>
                  <div class="cred-val kv-mono">
                    <template v-if="!selectedItem.password">—</template>
                    <template v-else-if="showPassword">
                      <span
                        v-for="(tok, idx) in tokenizePassword(selectedItem.password)"
                        :key="idx"
                        :class="
                          tok.kind === 'digit'
                            ? 'kv-pw-digit'
                            : tok.kind === 'symbol'
                              ? 'kv-pw-symbol'
                              : ''
                        "
                      >{{ tok.ch }}</span>
                    </template>
                    <span v-else class="pw-dots">••••••••••••••••</span>
                  </div>
                  <div v-if="showPassword && selectedItem.password" class="pw-legend">
                    <span><i class="leg-dot alpha" />字母</span>
                    <span><i class="leg-dot digit" />数字</span>
                    <span><i class="leg-dot symbol" />符号</span>
                  </div>
                </div>
                <div v-if="selectedItem.password" class="cred-tools">
                  <button
                    type="button"
                    class="icon-btn subtle"
                    :title="showPassword ? '隐藏密码' : '显示密码'"
                    :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                    @click="showPassword = !showPassword"
                  >
                    <EyeInvisibleOutlined v-if="showPassword" />
                    <EyeOutlined v-else />
                  </button>
                  <button
                    type="button"
                    class="row-action-btn"
                    :class="{ copied: copiedField === 'pwd' }"
                    aria-label="复制密码"
                    @click="copyField('pwd', selectedItem.password, '登录密码', 20)"
                  >
                    <CheckOutlined v-if="copiedField === 'pwd'" />
                    <CopyOutlined v-else />
                    <span>{{ copiedField === "pwd" ? "已复制" : "复制" }}</span>
                  </button>
                </div>
              </div>

              <div v-if="selectedItem.url" class="cred-row">
                <div class="cred-body">
                  <div class="cred-label">网站地址</div>
                  <div class="cred-val">
                    <a
                      :href="selectedItem.url"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="url-link kv-mono"
                    >
                      {{ selectedItem.url }}
                    </a>
                  </div>
                </div>
                <div class="cred-tools">
                  <button
                    type="button"
                    class="row-action-btn"
                    :class="{ copied: copiedField === 'url' }"
                    aria-label="复制网址"
                    @click="copyField('url', selectedItem.url, '网址', 0)"
                  >
                    <CheckOutlined v-if="copiedField === 'url'" />
                    <CopyOutlined v-else />
                    <span>{{ copiedField === "url" ? "已复制" : "复制" }}</span>
                  </button>
                </div>
              </div>

              <div v-if="selectedItem.notes" class="cred-row">
                <div class="cred-body">
                  <div class="cred-label">备注</div>
                  <div class="cred-notes">{{ selectedItem.notes }}</div>
                </div>
                <div class="cred-tools">
                  <button
                    type="button"
                    class="row-action-btn"
                    :class="{ copied: copiedField === 'notes' }"
                    aria-label="复制备注"
                    @click="copyField('notes', selectedItem.notes, '备注', 0)"
                  >
                    <CheckOutlined v-if="copiedField === 'notes'" />
                    <CopyOutlined v-else />
                    <span>{{ copiedField === "notes" ? "已复制" : "复制" }}</span>
                  </button>
                </div>
              </div>
            </section>

            <footer class="detail-foot kv-mono">
              <span>AES-256-GCM</span>
              <span>·</span>
              <span>rev {{ selectedItem.version }}</span>
              <span v-if="selectedItem.updatedAt">
                · {{ new Date(selectedItem.updatedAt).toLocaleString() }}
              </span>
            </footer>
          </div>
        </div>
      </div>
    </main>

    <ItemFormModal
      v-model:open="modalOpen"
      :editing-item="editingItem"
      @saved="onItemSaved"
    />

    <SettingsModal
      v-model:open="settingsOpen"
      :vault-state="vaultState"
      :dark-mode="darkMode"
      @update:dark-mode="(v: boolean) => emit('update:darkMode', v)"
      @state-updated="(s: VaultState) => emit('stateUpdated', s)"
    />
  </div>
</template>

<style scoped>
.shell {
  height: 100%;
  width: 100%;
  display: grid;
  grid-template-columns: 214px 308px 1fr;
  gap: 8px;
  padding: 8px;
  background: transparent;
}

/* ==========================================================================
   Left Navigation Rail
   ========================================================================== */
.rail {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: calc(max(8px, var(--mygo-titlebar-controls-bottom, 0px)) + 8px) 6px 4px;
  min-height: 0;
  user-select: none;
}

.rail-drag-zone {
  position: absolute;
  inset: 0 0 auto 0;
  height: max(38px, calc(var(--mygo-titlebar-controls-bottom, 0px) + 10px));
  --app-region: drag;
}

.rail-header {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 2px 6px 16px;
}

.rail-mark {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: var(--kv-primary);
  color: var(--kv-primary-fg);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.rail-identity {
  flex: 1;
  min-width: 0;
}

.rail-title {
  font-size: 13.5px;
  font-weight: 680;
  letter-spacing: -0.015em;
  line-height: 1.2;
  color: var(--kv-text);
}

.rail-user {
  font-size: 11px;
  color: var(--kv-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-top: 1px;
}

.rail-section-label {
  font-size: 11px;
  font-weight: 550;
  color: var(--kv-text-faint);
  padding: 0 10px 5px;
}

.rail-nav,
.tag-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tag-nav {
  overflow-y: auto;
  max-height: 200px;
}

.nav-row {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-text-secondary);
  width: 100%;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;
}

.nav-row:hover {
  background: var(--kv-surface-hover);
  color: var(--kv-text);
}

.nav-row.active {
  background: var(--kv-surface);
  color: var(--kv-text);
  font-weight: 600;
  box-shadow: var(--kv-shadow-chosen);
}

.nav-row.active .nav-ico {
  color: var(--kv-text);
}

.nav-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-ico {
  color: var(--kv-text-muted);
  flex-shrink: 0;
}

.hash {
  color: var(--kv-text-faint);
}

.nav-badge {
  font-size: 11px;
  color: var(--kv-text-faint);
}

.rail-spacer {
  flex: 1;
}

.rail-footer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--kv-divider);
}

.sync-status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 6px 4px;
}

.sync-info {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.cloud-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--kv-warning);
  flex-shrink: 0;
}

.cloud-dot.online {
  background: var(--kv-success);
}

.sync-text {
  font-size: 11.5px;
  color: var(--kv-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sync-trigger {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-text-muted);
  width: 24px;
  height: 24px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.12s ease, color 0.12s ease;
}

.sync-trigger:hover:not(:disabled) {
  background: var(--kv-surface-hover);
  color: var(--kv-text);
}

.rail-tool-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}

.tool-cell {
  appearance: none;
  border: none;
  background: var(--kv-chip);
  color: var(--kv-text-secondary);
  height: 30px;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;
}

.tool-cell:hover {
  background: var(--kv-surface);
  color: var(--kv-text);
  box-shadow: var(--kv-shadow-control);
}

.tool-cell.danger:hover {
  background: var(--kv-danger-soft);
  color: var(--kv-danger);
  box-shadow: none;
}

/* ==========================================================================
   Floating Cards
   ========================================================================== */
.panel {
  background: var(--kv-surface);
  border-radius: var(--kv-radius-card);
  border: 1px solid var(--kv-card-border);
  box-shadow: var(--kv-shadow-card);
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* ==========================================================================
   Middle List Panel
   ========================================================================== */
.list-topbar {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 10px 10px 9px;
  --app-region: drag;
}

.search-box,
.add-btn {
  --app-region: no-drag;
}

.search-box {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 7px;
  height: 33px;
  padding: 0 9px;
  border-radius: 8px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
  transition: border-color 0.14s ease, background 0.14s ease;
}

.search-box:focus-within {
  background: var(--kv-surface);
  border-color: var(--kv-border-strong);
}

.search-ico {
  color: var(--kv-text-faint);
  font-size: 13px;
  flex-shrink: 0;
}

.search-box input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--kv-text);
  font-size: 13px;
  outline: none;
}

.search-box input::placeholder {
  color: var(--kv-text-faint);
}

.search-clear {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--kv-text-faint);
  padding: 0;
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  font-size: 13px;
}

.search-clear:hover {
  color: var(--kv-text-secondary);
}

.kbd-hint {
  font-size: 10px;
  color: var(--kv-text-faint);
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--kv-border);
  background: var(--kv-surface);
  flex-shrink: 0;
}

.add-btn {
  appearance: none;
  border: none;
  width: 33px;
  height: 33px;
  border-radius: 8px;
  background: var(--kv-primary);
  color: var(--kv-primary-fg);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.14s ease;
}

.add-btn:hover {
  background: var(--kv-primary-hover);
}

.list-subheader {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 13px 7px;
  border-bottom: 1px solid var(--kv-divider);
}

.list-context {
  font-size: 11.5px;
  font-weight: 550;
  color: var(--kv-text-muted);
}

.list-count {
  font-size: 11px;
  color: var(--kv-text-faint);
}

.list-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.list-empty {
  margin: auto;
  padding: 28px 18px;
  text-align: center;
}

.empty-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kv-text);
}

.empty-sub {
  margin: 5px 0 14px;
  font-size: 12.5px;
  color: var(--kv-text-muted);
}

.empty-actions {
  display: flex;
  gap: 8px;
  justify-content: center;
}

.item-row {
  position: relative;
  border: 1px solid transparent;
  background: transparent;
  color: var(--kv-text);
  width: 100%;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 9px;
  border-radius: 8px;
  cursor: pointer;
  outline: none;
  transition: background 0.12s ease;
}

.item-row:hover {
  background: var(--kv-surface-hover);
}

.item-row.selected {
  background: var(--kv-surface-active);
}

.item-row:focus-visible {
  box-shadow: 0 0 0 2px var(--kv-accent);
}

.item-monogram {
  width: 33px;
  height: 33px;
  border-radius: 8px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
  color: var(--kv-text-secondary);
  font-size: 13.5px;
  font-weight: 650;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.item-row.selected .item-monogram {
  background: var(--kv-surface);
  color: var(--kv-text);
}

.item-text {
  flex: 1;
  min-width: 0;
}

.item-top {
  display: flex;
  align-items: center;
  gap: 5px;
}

.item-name {
  font-size: 13.5px;
  font-weight: 580;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-star {
  color: var(--kv-star);
  font-size: 11px;
  flex-shrink: 0;
}

.item-meta {
  font-size: 12px;
  color: var(--kv-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-top: 1px;
}

.item-otp-chip {
  position: relative;
  overflow: hidden;
  appearance: none;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--kv-text-secondary);
  background: var(--kv-surface);
  border: 1px solid var(--kv-border);
  padding: 3px 7px 5px;
  border-radius: 6px;
  flex-shrink: 0;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background 0.14s ease;
}

.item-otp-chip:hover {
  border-color: var(--kv-border-strong);
  color: var(--kv-text);
}

.item-otp-chip.expiring {
  color: var(--kv-danger);
}

.item-otp-chip.copied {
  background: var(--kv-success-soft);
  border-color: transparent;
  color: var(--kv-success);
}

.otp-chip-copied {
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 10.5px;
}

.otp-mini-bar {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 2px;
  transition: width 0.35s linear, background 0.2s ease;
}

.list-footer {
  padding: 7px 13px;
  border-top: 1px solid var(--kv-divider);
  font-size: 11px;
  color: var(--kv-text-faint);
  display: flex;
  align-items: center;
  gap: 6px;
}

.foot-dot {
  opacity: 0.5;
}

/* ==========================================================================
   Right Detail Panel
   ========================================================================== */
.detail-wrap {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.detail-drag-bar {
  height: 46px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 0 max(18px, calc(var(--mygo-titlebar-inset-right, 0px) + 12px)) 0 24px;
  --app-region: drag;
}

.detail-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  --app-region: no-drag;
}

.detail-scroll {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}

.detail-placeholder {
  margin: auto;
  text-align: center;
  padding: 36px;
  max-width: 340px;
}

.placeholder-glyph {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
  color: var(--kv-text-faint);
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 14px;
}

.detail-placeholder h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--kv-text);
}

.detail-placeholder p {
  margin: 6px 0 0;
  font-size: 12.5px;
  color: var(--kv-text-muted);
  line-height: 1.55;
}

.placeholder-hints {
  margin-top: 16px;
  display: inline-flex;
  gap: 12px;
  font-size: 11px;
  color: var(--kv-text-faint);
}

.placeholder-hints kbd {
  display: inline-block;
  padding: 1px 5px;
  margin-right: 3px;
  border-radius: 4px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
  color: var(--kv-text-secondary);
}

.detail-inner {
  padding: 6px 28px 30px;
  max-width: 700px;
  width: 100%;
}

.detail-hero {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 22px;
}

.hero-monogram {
  width: 46px;
  height: 46px;
  border-radius: 11px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
  color: var(--kv-text);
  font-size: 19px;
  font-weight: 680;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.hero-meta {
  min-width: 0;
  flex: 1;
}

.hero-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.hero-title-row h1 {
  margin: 0;
  font-size: 21px;
  font-weight: 680;
  letter-spacing: -0.025em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--kv-text);
}

.badge-2fa {
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.04em;
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--kv-chip);
  color: var(--kv-text-secondary);
  flex-shrink: 0;
}

.hero-sub {
  margin-top: 3px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12.5px;
  color: var(--kv-text-muted);
}

.domain-link {
  color: var(--kv-text-secondary);
  text-decoration: none;
}

.domain-link:hover {
  color: var(--kv-text);
  text-decoration: underline;
}

.domain-muted {
  color: var(--kv-text-faint);
}

.sub-dot {
  opacity: 0.45;
}

.tag-pill {
  font-size: 11.5px;
  color: var(--kv-text-muted);
}

.icon-btn,
.action-btn {
  appearance: none;
  border: 1px solid var(--kv-border);
  background: var(--kv-surface);
  color: var(--kv-text-secondary);
  height: 30px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  font-size: 12.5px;
  font-weight: 500;
  box-shadow: var(--kv-shadow-control);
  transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}

.icon-btn {
  width: 30px;
  padding: 0;
}

.icon-btn.subtle {
  border-color: transparent;
  background: transparent;
  box-shadow: none;
}

.icon-btn.starred {
  color: var(--kv-star);
}

.action-btn {
  padding: 0 11px;
}

.icon-btn:hover,
.action-btn:hover {
  background: var(--kv-surface-hover);
  color: var(--kv-text);
}

.icon-btn.danger:hover {
  color: var(--kv-danger);
  border-color: transparent;
  background: var(--kv-danger-soft);
  box-shadow: none;
}

/* ==========================================================================
   Quiet Precision TOTP Module
   ========================================================================== */
.otp-module {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 18px;
  border-radius: 12px;
  background: var(--kv-surface-subtle);
  border: 1px solid var(--kv-border);
  margin-bottom: 14px;
  transition: border-color 0.2s ease;
}

.otp-module.expiring {
  border-color: var(--kv-danger-soft);
}

.otp-caption {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 550;
  color: var(--kv-text-muted);
  margin-bottom: 5px;
}

.otp-spec {
  font-size: 10.5px;
  color: var(--kv-text-faint);
}

.otp-digits {
  appearance: none;
  border: none;
  background: transparent;
  padding: 0;
  margin: 0;
  font-size: 32px;
  font-weight: 680;
  letter-spacing: 0.13em;
  line-height: 1.1;
  color: var(--kv-text);
  cursor: pointer;
  transition: opacity 0.14s ease, color 0.2s ease;
}

.otp-digits:hover {
  opacity: 0.72;
}

.otp-digits.expiring {
  color: var(--kv-danger);
}

.otp-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.ring-wrap {
  position: relative;
  width: 42px;
  height: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.ring-sec {
  position: absolute;
  font-size: 11.5px;
  font-weight: 650;
  color: var(--kv-text-secondary);
}

.copy-primary {
  appearance: none;
  border: none;
  background: var(--kv-primary);
  color: var(--kv-primary-fg);
  height: 33px;
  padding: 0 13px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 550;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: background 0.14s ease;
}

.copy-primary:hover {
  background: var(--kv-primary-hover);
}

.copy-primary.copied {
  background: var(--kv-success);
  color: #ffffff;
}

/* ==========================================================================
   Credential Card
   ========================================================================== */
.cred-card {
  border-radius: 12px;
  border: 1px solid var(--kv-border);
  background: var(--kv-surface);
  overflow: hidden;
}

.cred-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--kv-divider);
  transition: background 0.12s ease;
}

.cred-row:last-child {
  border-bottom: none;
}

.cred-row:hover {
  background: var(--kv-surface-subtle);
}

.cred-body {
  min-width: 0;
  flex: 1;
}

.cred-label-row {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 3px;
}

.cred-label {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--kv-text-muted);
  margin-bottom: 3px;
}

.cred-label-row .cred-label {
  margin-bottom: 0;
}

.strength-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.strength-mini-bars {
  display: inline-flex;
  gap: 2.5px;
}

.strength-mini-bars span {
  width: 10px;
  height: 3px;
  border-radius: 999px;
}

.strength-pill {
  font-size: 11px;
  font-weight: 600;
}

.cred-val {
  font-size: 14px;
  color: var(--kv-text);
  word-break: break-all;
  line-height: 1.48;
}

.pw-dots {
  letter-spacing: 2px;
  color: var(--kv-text-secondary);
}

.pw-legend {
  margin-top: 6px;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 11px;
  color: var(--kv-text-faint);
}

.pw-legend span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.leg-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  display: inline-block;
}

.leg-dot.alpha {
  background: var(--kv-text);
}

.leg-dot.digit {
  background: var(--kv-pw-digit);
}

.leg-dot.symbol {
  background: var(--kv-pw-symbol);
}

.url-link {
  color: var(--kv-text);
  text-decoration: underline;
  text-decoration-color: var(--kv-border-strong);
  text-underline-offset: 3px;
  font-size: 13px;
}

.url-link:hover {
  text-decoration-color: var(--kv-text);
}

.cred-notes {
  font-size: 13.5px;
  color: var(--kv-text-secondary);
  white-space: pre-wrap;
  line-height: 1.6;
}

.cred-tools {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.row-action-btn {
  appearance: none;
  border: 1px solid var(--kv-border);
  background: var(--kv-surface);
  color: var(--kv-text-secondary);
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  box-shadow: var(--kv-shadow-control);
  transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}

.row-action-btn:hover {
  border-color: var(--kv-border-strong);
  color: var(--kv-text);
}

.row-action-btn.copied {
  border-color: transparent;
  background: var(--kv-success-soft);
  color: var(--kv-success);
  box-shadow: none;
}

.detail-foot {
  margin-top: 14px;
  padding: 0 2px;
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--kv-text-faint);
}
</style>
