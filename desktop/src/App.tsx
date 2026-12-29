import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { events, Service, type LiveTOTP, type VaultItemView, type VaultState } from "./mygo";
import { formatError } from "./utils/clipboard";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { AuthScreen } from "@/components/auth/AuthScreen";
import { VaultWorkspace } from "@/components/vault/VaultWorkspace";

export function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const stored = localStorage.getItem("kv-theme");
    if (stored === "dark") return true;
    if (stored === "light") return false;
    return Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  });
  const overrodeRef = useRef(
    (() => {
      const stored = localStorage.getItem("kv-theme");
      return stored === "dark" || stored === "light";
    })(),
  );

  const setThemeMode = useCallback((isDark: boolean) => {
    overrodeRef.current = true;
    setDarkMode(isDark);
    localStorage.setItem("kv-theme", isDark ? "dark" : "light");
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", darkMode);
    root.setAttribute("data-theme", darkMode ? "dark" : "light");
    root.style.colorScheme = darkMode ? "dark" : "light";
  }, [darkMode]);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const handler = (e: MediaQueryListEvent) => {
      if (!overrodeRef.current) setDarkMode(e.matches);
    };
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const [vaultState, setVaultState] = useState<VaultState>({
    unlocked: false,
    email: "",
    serverUrl: "http://127.0.0.1:8787",
    backendOnline: false,
    backendStore: "",
    itemCount: 0,
    lastSyncedAt: 0,
    offlineCached: false,
  });

  const [items, setItems] = useState<VaultItemView[]>([]);
  const [liveTotps, setLiveTotps] = useState<Record<string, LiveTOTP>>({});
  const [syncing, setSyncing] = useState(false);

  const loadItems = useCallback(async () => {
    try {
      const [list, totps] = await Promise.all([
        Service.listItems("", "all"),
        Service.getLiveTOTPs(),
      ]);
      setItems(list ?? []);
      setLiveTotps(totps ?? {});
    } catch (err) {
      toast.error(formatError(err));
    }
  }, []);

  const loadState = useCallback(async () => {
    try {
      const state = await Service.getState();
      setVaultState(state);
      if (state.unlocked) {
        await loadItems();
      }
    } catch (err) {
      toast.error(formatError(err));
    }
  }, [loadItems]);

  const refreshLiveTotps = useCallback(async () => {
    if (!vaultState.unlocked) return;
    try {
      const totps = await Service.getLiveTOTPs();
      setLiveTotps(totps ?? {});
    } catch {
      // Ignore tick errors if vault just locked.
    }
  }, [vaultState.unlocked]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  useEffect(() => {
    if (!vaultState.unlocked) return;
    let stopTick: (() => void) | null = null;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;
    try {
      stopTick = events.totpTick.on(() => {
        void refreshLiveTotps();
      });
    } catch {
      fallbackTimer = setInterval(() => {
        void refreshLiveTotps();
      }, 1000);
    }

    return () => {
      stopTick?.();
      if (fallbackTimer) clearInterval(fallbackTimer);
    };
  }, [vaultState.unlocked, refreshLiveTotps]);

  const handleAuthenticated = useCallback(
    async (state: VaultState) => {
      setVaultState(state);
      await loadItems();
    },
    [loadItems],
  );

  const handleSync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const next = await Service.syncNow();
      setVaultState(next);
      await loadItems();
      toast.success("已与云端完成密文同步");
    } catch (err) {
      toast.error(formatError(err));
    } finally {
      setSyncing(false);
    }
  }, [syncing, loadItems]);

  const handleLocked = useCallback((state: VaultState) => {
    setVaultState(state);
    setItems([]);
    setLiveTotps({});
  }, []);

  return (
    <TooltipProvider delayDuration={300}>
      <div id="kv-live-region" className="sr-only-focusable" role="status" aria-live="polite" />
      {vaultState.unlocked ? (
        <VaultWorkspace
          vaultState={vaultState}
          items={items}
          liveTotps={liveTotps}
          darkMode={darkMode}
          syncing={syncing}
          onDarkModeChange={setThemeMode}
          onRefresh={loadItems}
          onSync={handleSync}
          onLocked={handleLocked}
          onStateUpdated={setVaultState}
        />
      ) : (
        <AuthScreen
          vaultState={vaultState}
          darkMode={darkMode}
          onDarkModeChange={setThemeMode}
          onAuthenticated={handleAuthenticated}
          onStateUpdated={setVaultState}
        />
      )}
      <Toaster theme={darkMode ? "dark" : "light"} />
    </TooltipProvider>
  );
}

export default App;
