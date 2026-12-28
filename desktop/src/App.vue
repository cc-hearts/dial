<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { message, theme } from "antdv-next";
import { events, Service, type LiveTOTP, type VaultItemView, type VaultState } from "./mygo";
import { formatError } from "./utils/clipboard";
import AuthView from "./components/AuthView.vue";
import VaultWorkspace from "./components/VaultWorkspace.vue";

const darkMode = ref<boolean>(
  localStorage.getItem("kv-theme") === "dark" ||
    (localStorage.getItem("kv-theme") === null &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches),
);

watch(
  darkMode,
  (isDark) => {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    localStorage.setItem("kv-theme", isDark ? "dark" : "light");
  },
  { immediate: true },
);

const themeConfig = computed(() => ({
  algorithm: darkMode.value ? theme.darkAlgorithm : theme.defaultAlgorithm,
  token: {
    colorPrimary: darkMode.value ? "#f3f4f6" : "#111318",
    colorBgElevated: darkMode.value ? "#15171c" : "#ffffff",
    colorBgContainer: darkMode.value ? "#15171c" : "#ffffff",
    colorBorder: darkMode.value ? "rgba(255,255,255,0.1)" : "rgba(15,23,42,0.1)",
    borderRadius: 9,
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
  stopTick?.();
  if (fallbackTimer) clearInterval(fallbackTimer);
});
</script>

<template>
  <a-config-provider :theme="themeConfig">
    <div id="kv-live-region" class="kv-sr-only" role="status" aria-live="polite" />
    <AuthView
      v-if="!vaultState.unlocked"
      v-model:dark-mode="darkMode"
      :vault-state="vaultState"
      @authenticated="handleAuthenticated"
      @state-updated="(s: VaultState) => (vaultState = s)"
    />
    <VaultWorkspace
      v-else
      v-model:dark-mode="darkMode"
      :vault-state="vaultState"
      :items="items"
      :live-totps="liveTotps"
      @refresh="loadItems"
      @sync="handleSync"
      @locked="handleLocked"
      @state-updated="(s: VaultState) => (vaultState = s)"
    />
  </a-config-provider>
</template>
