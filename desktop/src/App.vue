<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { message, theme } from "antdv-next";
import { events, Service, type LiveTOTP, type VaultItemView, type VaultState } from "./mygo";
import { formatError } from "./utils/clipboard";
import AuthView from "./components/AuthView.vue";
import VaultWorkspace from "./components/VaultWorkspace.vue";

const storedTheme = localStorage.getItem("kv-theme");
const systemQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
const userOverrodeTheme = ref<boolean>(storedTheme === "dark" || storedTheme === "light");
const darkMode = ref<boolean>(
  storedTheme === "dark" || (storedTheme === null && Boolean(systemQuery?.matches)),
);

function setDarkMode(val: boolean) {
  userOverrodeTheme.value = true;
  darkMode.value = val;
  localStorage.setItem("kv-theme", val ? "dark" : "light");
}

function handleSystemThemeChange(e: MediaQueryListEvent) {
  if (!userOverrodeTheme.value) {
    darkMode.value = e.matches;
  }
}

watch(
  darkMode,
  (isDark) => {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  },
  { immediate: true },
);

const themeConfig = computed(() => ({
  algorithm: darkMode.value ? theme.darkAlgorithm : theme.defaultAlgorithm,
  token: {
    colorPrimary: darkMode.value ? "#e6e7eb" : "#1c1d21",
    colorInfo: darkMode.value ? "#7b9bff" : "#3454d1",
    colorSuccess: darkMode.value ? "#34c788" : "#16794f",
    colorWarning: darkMode.value ? "#e5a63e" : "#ad6407",
    colorError: darkMode.value ? "#f0655d" : "#c8322d",
    colorBgElevated: darkMode.value ? "#232429" : "#ffffff",
    colorBgContainer: darkMode.value ? "#191a1e" : "#ffffff",
    colorBorder: darkMode.value ? "rgba(255,255,255,0.11)" : "rgba(0,0,0,0.11)",
    colorBorderSecondary: darkMode.value ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.06)",
    colorText: darkMode.value ? "#ededf0" : "#18191c",
    colorTextSecondary: darkMode.value ? "#b5b7c0" : "#4e5058",
    colorTextTertiary: darkMode.value ? "#868994" : "#6b6e78",
    borderRadius: 8,
    borderRadiusLG: 12,
    controlHeight: 36,
    controlHeightLG: 40,
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "PingFang SC", sans-serif',
  },
}));

const vaultState = ref<VaultState>({
  unlocked: false,
  email: "",
  serverUrl: "http://127.0.0.1:8787",
  backendOnline: false,
  backendStore: "",
  itemCount: 0,
  lastSyncedAt: 0,
  offlineCached: false,
});

const items = ref<VaultItemView[]>([]);
const liveTotps = ref<Record<string, LiveTOTP>>({});
let stopTick: (() => void) | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;

async function loadState() {
  try {
    vaultState.value = await Service.getState();
    if (vaultState.value.unlocked) {
      await loadItems();
    }
  } catch (err) {
    message.error(formatError(err));
  }
}

async function loadItems() {
  try {
    items.value = await Service.listItems("", "all");
    liveTotps.value = await Service.getLiveTOTPs();
  } catch (err) {
    message.error(formatError(err));
  }
}

async function refreshLiveTotps() {
  if (!vaultState.value.unlocked) return;
  try {
    liveTotps.value = await Service.getLiveTOTPs();
  } catch {
    // Ignore tick errors if vault just locked.
  }
}

async function handleAuthenticated(nextState: VaultState) {
  vaultState.value = nextState;
  await loadItems();
}

async function handleSync() {
  try {
    vaultState.value = await Service.syncNow();
    await loadItems();
    message.success("已与云端完成密文同步");
  } catch (err) {
    message.error(formatError(err));
  }
}

function handleLocked(nextState: VaultState) {
  vaultState.value = nextState;
  items.value = [];
  liveTotps.value = {};
}

onMounted(async () => {
  systemQuery?.addEventListener?.("change", handleSystemThemeChange);
  await loadState();
  try {
    stopTick = events.totpTick.on(() => {
      void refreshLiveTotps();
    });
  } catch {
    fallbackTimer = setInterval(() => {
      void refreshLiveTotps();
    }, 1000);
  }
});

onUnmounted(() => {
  systemQuery?.removeEventListener?.("change", handleSystemThemeChange);
  stopTick?.();
  if (fallbackTimer) clearInterval(fallbackTimer);
});
</script>

<template>
  <a-config-provider :theme="themeConfig">
    <div id="kv-live-region" class="kv-sr-only" role="status" aria-live="polite" />
    <AuthView
      v-if="!vaultState.unlocked"
      :dark-mode="darkMode"
      :vault-state="vaultState"
      @update:dark-mode="setDarkMode"
      @authenticated="handleAuthenticated"
      @state-updated="(s: VaultState) => (vaultState = s)"
    />
    <VaultWorkspace
      v-else
      :dark-mode="darkMode"
      :vault-state="vaultState"
      :items="items"
      :live-totps="liveTotps"
      @update:dark-mode="setDarkMode"
      @refresh="loadItems"
      @sync="handleSync"
      @locked="handleLocked"
      @state-updated="(s: VaultState) => (vaultState = s)"
    />
  </a-config-provider>
</template>
