import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  CheckIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  ExternalLinkIcon,
  HashIcon,
  KeyRoundIcon,
  LayoutGridIcon,
  Loader2Icon,
  LockIcon,
  LogOutIcon,
  MoonIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StarIcon,
  SunIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { Service, type LiveTOTP, type VaultItemView, type VaultState } from "@/mygo";
import { copySecret, formatError, formatTotpCode } from "@/utils/clipboard";
import { getMonogram } from "@/utils/brand";
import { evaluatePasswordStrength } from "@/lib/strength";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/BrandLogo";
import { WindowControls } from "@/components/WindowControls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ItemFormDialog } from "./ItemFormDialog";
import { SettingsDialog } from "./SettingsDialog";

interface VaultWorkspaceProps {
  vaultState: VaultState;
  items: VaultItemView[];
  liveTotps: Record<string, LiveTOTP>;
  darkMode: boolean;
  syncing?: boolean;
  onDarkModeChange: (val: boolean) => void;
  onRefresh: () => void;
  onSync: () => void;
  onLocked: (state: VaultState) => void;
  onStateUpdated: (state: VaultState) => void;
}

const RING_RADIUS = 24;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function listMonoSize(text: string): string {
  const len = Array.from(text).length;
  if (len <= 1) return "15px";
  if (len === 2) return "12px";
  return "9.5px";
}

function heroMonoSize(text: string): string {
  const len = Array.from(text).length;
  if (len <= 1) return "26px";
  if (len === 2) return "20px";
  return "15px";
}

function displayHost(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

function totpRingColor(remaining: number): string {
  if (remaining <= 5) return "var(--destructive)";
  if (remaining <= 10) return "var(--warning)";
  return "var(--brand)";
}

export function VaultWorkspace({
  vaultState,
  items,
  liveTotps,
  darkMode,
  syncing = false,
  onDarkModeChange,
  onRefresh,
  onSync,
  onLocked,
  onStateUpdated,
}: VaultWorkspaceProps) {
  const [activeFilter, setActiveFilter] = useState<"all" | "totp" | "favorite">("all");
  const [activeTag, setActiveTag] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<VaultItemView | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedField, setCopiedField] = useState("");
  const [creatingDemo, setCreatingDemo] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      for (const tg of item.tags || []) {
        counts.set(tg, (counts.get(tg) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeFilter === "totp" && !item.hasTotp) return false;
      if (activeFilter === "favorite" && !item.favorite) return false;
      if (activeTag && !(item.tags || []).includes(activeTag)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.username.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        (item.notes || "").toLowerCase().includes(q) ||
        (item.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [items, activeFilter, activeTag, searchQuery]);

  useEffect(() => {
    setSelectedId((cur) => {
      if (filteredItems.length === 0) return "";
      return filteredItems.some((it) => it.id === cur)
        ? cur
        : (filteredItems[0]?.id ?? "");
    });
  }, [filteredItems]);

  useEffect(() => {
    setShowPassword(false);
    setCopiedField("");
  }, [selectedId]);

  useEffect(() => {
    return () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    };
  }, []);

  function openCreate() {
    setEditingItem(null);
    setModalOpen(true);
  }

  function openEdit(item: VaultItemView) {
    setEditingItem(item);
    setModalOpen(true);
  }

  useEffect(() => {
    function handleGlobalKeydown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        openCreate();
        return;
      }

      if (modalOpen || settingsOpen) return;
      const tag = (document.activeElement?.tagName || "").toLowerCase();
      const isSearchFocused = document.activeElement === searchInputRef.current;
      if ((tag === "input" && !isSearchFocused) || tag === "textarea") return;

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (filteredItems.length === 0) return;
        e.preventDefault();
        const curIdx = filteredItems.findIndex((it) => it.id === selectedId);
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const nextIdx =
          curIdx === -1
            ? 0
            : (curIdx + delta + filteredItems.length) % filteredItems.length;
        setSelectedId(filteredItems[nextIdx]?.id || "");
      }
    }

    window.addEventListener("keydown", handleGlobalKeydown);
    return () => window.removeEventListener("keydown", handleGlobalKeydown);
  }, [modalOpen, settingsOpen, filteredItems, selectedId]);

  const selectedItem = useMemo(
    () => filteredItems.find((it) => it.id === selectedId) || null,
    [filteredItems, selectedId],
  );

  const totpCount = items.filter((i) => i.hasTotp).length;
  const favoriteCount = items.filter((i) => i.favorite).length;

  const activeViewTitle = activeTag
    ? `#${activeTag}`
    : activeFilter === "totp"
      ? "动态密码"
      : activeFilter === "favorite"
        ? "已收藏"
        : "全部条目";

  const lastSyncLabel = (() => {
    if (!vaultState.backendOnline) return "离线缓存";
    const ts = vaultState.lastSyncedAt;
    if (!ts) return "已连接云端";
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return "刚刚同步";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} 分钟前同步`;
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  })();

  const updatedAtLabel = (() => {
    const ts = selectedItem?.updatedAt;
    if (!ts) return "";
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  })();

  function selectCategory(cat: "all" | "totp" | "favorite") {
    setActiveFilter(cat);
    setActiveTag("");
  }

  function selectTag(tag: string) {
    setActiveTag(activeTag === tag ? "" : tag);
    setActiveFilter("all");
  }

  function getTotp(item: VaultItemView): LiveTOTP {
    const live = liveTotps[item.id];
    if (live) return live;
    return {
      code: item.totpCode,
      remaining: item.totpRemaining || item.totpPeriod || 30,
      period: item.totpPeriod || 30,
    };
  }

  function otpGroups(item: VaultItemView): [string, string] {
    const raw = getTotp(item).code || "";
    if (raw.length === 6) return [raw.slice(0, 3), raw.slice(3)];
    if (raw.length === 8) return [raw.slice(0, 4), raw.slice(4)];
    return [raw || "---", ""];
  }

  async function copyField(key: string, value: string, label: string, clearSeconds: number) {
    const ok = await copySecret(value, label, clearSeconds);
    if (!ok) return;
    setCopiedField(key);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopiedField(""), 1800);
  }

  async function createSampleEntry() {
    setCreatingDemo(true);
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
        username: vaultState.email || "demo@example.com",
        password: pw,
        totpSecret: "JBSWY3DPEHPK3PXP",
        totpDigits: 6,
        totpPeriod: 30,
        totpAlgorithm: "SHA1",
        notes: "示例条目，包含自动生成的 20 位强密码与 30 秒动态验证码。",
        tags: ["开发", "常用"],
        favorite: true,
      });
      setSelectedId(saved.id);
      onRefresh();
      toast.success("已创建示例条目（含动态验证码）");
    } catch (err) {
      toast.error(formatError(err));
    } finally {
      setCreatingDemo(false);
    }
  }

  async function handleDelete(item: VaultItemView) {
    try {
      await Service.deleteItem(item.id);
      toast.success(`已删除「${item.title}」`);
      onRefresh();
    } catch (err) {
      toast.error(formatError(err));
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
      onRefresh();
    } catch (err) {
      toast.error(formatError(err));
    }
  }

  async function handleLock() {
    try {
      const state = await Service.lock();
      toast.info("已锁定，内存密钥已清除");
      onLocked(state);
    } catch (err) {
      toast.error(formatError(err));
    }
  }

  async function handleLogout() {
    try {
      const state = await Service.logout();
      onLocked(state);
    } catch (err) {
      toast.error(formatError(err));
    }
  }

  const navItems = [
    {
      id: "all" as const,
      label: "全部条目",
      count: items.length,
      icon: <LayoutGridIcon className="size-4" />,
    },
    {
      id: "totp" as const,
      label: "动态密码",
      count: totpCount,
      icon: <ShieldCheckIcon className="size-4" />,
    },
    {
      id: "favorite" as const,
      label: "已收藏",
      count: favoriteCount,
      icon: <StarIcon className="size-4" />,
    },
  ];

  return (
    <div
      className="grid h-screen w-screen overflow-hidden bg-background text-foreground app-no-drag grid-cols-[220px_296px_minmax(0,1fr)] max-[1040px]:grid-cols-[198px_272px_minmax(0,1fr)] max-[930px]:grid-cols-[180px_262px_minmax(0,1fr)]"
    >
      {/* Sidebar — native macOS vibrancy */}
      <aside className="native-sidebar flex flex-col border-r border-[var(--sidebar-border)] min-h-0">
        <div
          className="app-drag shrink-0"
          style={{
            height: "max(44px, calc(var(--mygo-titlebar-controls-bottom, 28px) + 12px))",
          }}
        />

        <div className="flex items-center justify-between gap-2 px-3.5 pb-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandLogo size={32} radius={9} shadow={false} />
            <div className="min-w-0">
              <div className="text-[14.5px] font-semibold leading-tight tracking-tight">
                Dial
              </div>
              <div
                className="mt-0.5 truncate text-[10.5px] text-muted-foreground max-w-[104px]"
                title={vaultState.email}
              >
                {vaultState.email}
              </div>
            </div>
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="shrink-0 text-muted-foreground"
                onClick={() => onDarkModeChange(!darkMode)}
                aria-label={darkMode ? "切换浅色模式" : "切换深色模式"}
              >
                {darkMode ? (
                  <SunIcon className="size-4" />
                ) : (
                  <MoonIcon className="size-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {darkMode ? "切换浅色模式" : "切换深色模式"}
            </TooltipContent>
          </Tooltip>
        </div>

        <div className="sidebar-nav-scroll min-h-0 flex-1 overflow-y-auto px-2.5 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1">
          <div className="px-2 pb-1.5 text-[11px] font-medium text-muted-foreground/80">
            保险库
          </div>
          <nav className="space-y-0.5" aria-label="主分类">
            {navItems.map((nav) => {
              const active = activeFilter === nav.id && !activeTag;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => selectCategory(nav.id)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-all cursor-pointer",
                    active
                      ? "bg-background font-medium text-foreground shadow-xs ring-1 ring-border dark:bg-accent dark:ring-border/60"
                      : "text-foreground/80 hover:bg-accent/60 hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      active ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {nav.icon}
                  </span>
                  <span>{nav.label}</span>
                  <span className="font-num ml-auto text-[11px] text-muted-foreground">
                    {nav.count}
                  </span>
                </button>
              );
            })}
          </nav>

          {allTags.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between px-2 pb-1.5 text-[11px] font-medium text-muted-foreground/80">
                <span>标签</span>
                {activeTag && (
                  <button
                    type="button"
                    onClick={() => setActiveTag("")}
                    className="text-[10.5px] text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    清除
                  </button>
                )}
              </div>
              <div className="space-y-0.5" aria-label="标签筛选">
                {allTags.map(([tg, count]) => {
                  const active = activeTag === tg;
                  return (
                    <button
                      key={tg}
                      type="button"
                      onClick={() => selectTag(tg)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] transition-colors cursor-pointer",
                        active
                          ? "bg-background font-medium text-foreground shadow-xs ring-1 ring-border dark:bg-accent dark:ring-border/60"
                          : "text-foreground/75 hover:bg-accent/60 hover:text-foreground",
                      )}
                    >
                      <HashIcon className="size-3.5 shrink-0 text-muted-foreground/80" />
                      <span className="truncate">{tg}</span>
                      <span className="font-num ml-auto text-[11px] text-muted-foreground">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-[var(--sidebar-border)] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 rounded-xl border bg-background/75 px-3 py-2.5 shadow-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <span
                  className={cn(
                    "size-1.5 rounded-full shrink-0",
                    vaultState.backendOnline
                      ? "bg-[var(--success)]"
                      : "bg-[var(--warning)]",
                  )}
                />
                <span className="truncate">{lastSyncLabel}</span>
              </div>
              <div className="mt-1 truncate text-[10.5px] text-muted-foreground">
                {vaultState.backendOnline ? "端到端密文同步" : "使用本地离线缓存"}
              </div>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onSync}
                  disabled={syncing}
                  aria-label="立即同步"
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                >
                  <RefreshCwIcon
                    className={cn("size-3.5", syncing && "animate-spin")}
                  />
                </Button>
              </TooltipTrigger>
              <TooltipContent>立即与云端同步</TooltipContent>
            </Tooltip>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-8 flex-1 justify-start bg-background/75 px-2.5 text-xs"
              onClick={() => setSettingsOpen(true)}
            >
              <SettingsIcon className="size-3.5" />
              设置
            </Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon-sm"
                  className="size-8 bg-background/75 text-muted-foreground hover:text-foreground"
                  onClick={() => void handleLock()}
                  aria-label="锁定保险库"
                >
                  <LockIcon className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>锁定保险库</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon-sm"
                  className="size-8 bg-background/75 text-muted-foreground hover:text-destructive hover:border-destructive/30"
                  onClick={() => void handleLogout()}
                  aria-label="退出账号"
                >
                  <LogOutIcon className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>退出账号</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </aside>

      {/* List column */}
      <section className="flex min-h-0 flex-col border-r bg-muted/25 dark:bg-[#17171a]" aria-label="凭据列表">
        <div className="app-drag border-b border-border/60 px-3 pt-3.5 pb-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索名称、账号或标签"
                aria-label="搜索条目"
                className="h-9 bg-background pl-8 pr-14 text-xs shadow-none"
              />
              <span className="absolute right-2 top-1/2 -translate-y-1/2">
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="清除搜索"
                    className="flex items-center justify-center rounded-sm p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                ) : (
                  <kbd className="kbd pointer-events-none">⌘K</kbd>
                )}
              </span>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  className="size-9 shrink-0"
                  onClick={openCreate}
                  aria-label="新增条目"
                >
                  <PlusIcon className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>新建条目 (⌘N)</TooltipContent>
            </Tooltip>
          </div>
        </div>

        <div className="flex items-center justify-between px-3.5 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate text-xs font-semibold text-foreground/90">
              {activeViewTitle}
            </span>
            {searchQuery.trim() && (
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-normal">
                搜索中
              </Badge>
            )}
          </div>
          <span className="font-num text-[11px] text-muted-foreground shrink-0">
            {filteredItems.length} 项
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3 space-y-1">
          {filteredItems.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-14 text-center">
              <div className="flex size-12 items-center justify-center rounded-2xl border bg-background shadow-xs text-muted-foreground">
                <KeyRoundIcon className="size-5" />
              </div>
              <p className="mt-4 text-sm font-semibold">
                {items.length === 0 ? "保险库还是空的" : "未找到匹配条目"}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {items.length === 0
                  ? "创建第一条密码或导入示例体验完整功能"
                  : "换个关键词，或清除当前分类筛选"}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {items.length === 0 ? (
                  <>
                    <Button size="sm" onClick={openCreate}>
                      <PlusIcon className="size-3.5" />
                      新建条目
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={creatingDemo}
                      onClick={() => void createSampleEntry()}
                    >
                      {creatingDemo && (
                        <Loader2Icon className="size-3.5 animate-spin" />
                      )}
                      导入示例
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSearchQuery("");
                      setActiveTag("");
                      setActiveFilter("all");
                    }}
                  >
                    清除筛选
                  </Button>
                )}
              </div>
            </div>
          ) : (
            filteredItems.map((item) => {
              const mono = getMonogram(item.title, item.url, darkMode);
              const selected = item.id === selectedId;
              const totp = getTotp(item);
              const listCopied = copiedField === `list-${item.id}`;
              const pct = Math.max(
                0,
                Math.min(100, (totp.remaining / Math.max(1, totp.period)) * 100),
              );
              return (
                <div
                  key={item.id}
                  role="option"
                  aria-selected={selected}
                  tabIndex={0}
                  onClick={() => setSelectedId(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(item.id);
                    }
                  }}
                  className={cn(
                    "group flex cursor-pointer items-center gap-2.5 rounded-xl border px-2 py-2.5 transition-[background-color,border-color,box-shadow] duration-150 outline-none",
                    selected
                      ? "border-border bg-card shadow-xs ring-1 ring-brand/25 dark:bg-card"
                      : "border-transparent hover:bg-accent/55",
                  )}
                >
                  <div
                    className="flex size-10 shrink-0 items-center justify-center rounded-[10px] font-semibold select-none"
                    style={{
                      backgroundColor: mono.bg,
                      color: mono.fg,
                      border: `1px solid ${mono.border}`,
                      fontSize: listMonoSize(mono.text),
                    }}
                  >
                    {mono.text}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {item.title}
                      </span>
                      {item.favorite && (
                        <StarIcon className="size-3 shrink-0 fill-[var(--star)] text-[var(--star)]" />
                      )}
                      {item.hasTotp && (
                        <ShieldCheckIcon className="size-3 shrink-0 text-brand/80 max-[1040px]:hidden" aria-label="支持动态验证码" />
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {item.username || displayHost(item.url) || "—"}
                    </div>
                  </div>

                  {item.hasTotp && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void copyField(
                              `list-${item.id}`,
                              totp.code,
                              "动态验证码",
                              20,
                            );
                          }}
                          className="flex w-[68px] shrink-0 flex-col items-center rounded-lg border bg-background/90 px-1 py-1.5 transition-colors hover:border-brand/40 hover:bg-brand-soft/40 cursor-pointer max-[930px]:w-[64px]"
                          aria-label="点击直接复制动态码"
                        >
                          {listCopied ? (
                            <CheckIcon className="size-3.5 text-[var(--success)]" />
                          ) : (
                            <span className="font-num text-[11.5px] font-semibold tracking-tight text-foreground max-[930px]:text-[11px]">
                              {formatTotpCode(totp.code)}
                            </span>
                          )}
                          <span className="mt-1.5 block h-0.5 w-full overflow-hidden rounded-full bg-muted">
                            <span
                              className="block h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: totpRingColor(totp.remaining),
                              }}
                            />
                          </span>
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>点击复制动态码</TooltipContent>
                    </Tooltip>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border/70 px-3.5 py-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-[var(--success)]" />
            本地已解密
          </span>
          <span className="font-num">{totpCount} 项 2FA</span>
        </div>
      </section>

      {/* Detail pane */}
      <section className="flex min-w-0 min-h-0 flex-col bg-background">
        {selectedItem ? (
          <>
            <header className="app-drag flex h-[60px] shrink-0 items-center justify-between border-b border-border/70 pl-5 pr-3">
              <div className="max-[930px]:hidden flex items-center gap-2 text-xs text-muted-foreground">
                <span>保险库</span>
                <span className="text-border">/</span>
                <span className="font-medium text-foreground/85">
                  {activeViewTitle}
                </span>
              </div>
              <div className="flex items-center gap-1.5 ml-auto">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => void handleToggleFavorite(selectedItem)}
                      aria-label={selectedItem.favorite ? "取消收藏" : "收藏"}
                    >
                      <StarIcon
                        className={cn(
                          "size-4",
                          selectedItem.favorite &&
                            "fill-[var(--star)] text-[var(--star)]",
                        )}
                      />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {selectedItem.favorite ? "取消收藏" : "收藏"}
                  </TooltipContent>
                </Tooltip>

                <Button
                  variant="outline"
                  size="sm"
                  className="ml-1"
                  onClick={() => openEdit(selectedItem)}
                >
                  <PencilIcon className="size-3.5" />
                  编辑
                </Button>

                <AlertDialog>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          aria-label="删除条目"
                        >
                          <Trash2Icon className="size-4" />
                        </Button>
                      </AlertDialogTrigger>
                    </TooltipTrigger>
                    <TooltipContent>删除条目</TooltipContent>
                  </Tooltip>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>删除此条目？</AlertDialogTitle>
                      <AlertDialogDescription>
                        即将删除「{selectedItem.title}」。删除记录将同步到云端密文库，此操作不可撤销。
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>取消</AlertDialogCancel>
                      <AlertDialogAction
                        variant="destructive"
                        onClick={() => void handleDelete(selectedItem)}
                      >
                        删除条目
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <WindowControls />
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto">
              <div
                key={selectedItem.id}
                className="mx-auto w-full max-w-[650px] space-y-4 px-6 py-6 animate-in fade-in-0 duration-150 max-[930px]:px-4 max-[930px]:py-5"
              >
                {(() => {
                  const heroMono = getMonogram(selectedItem.title, selectedItem.url, darkMode);
                  return (
                <div className="flex items-start gap-4">
                  <div
                    className="flex size-16 shrink-0 items-center justify-center rounded-2xl font-semibold select-none"
                    style={{
                      backgroundColor: heroMono.bg,
                      color: heroMono.fg,
                      border: `1px solid ${heroMono.border}`,
                      fontSize: heroMonoSize(heroMono.text),
                    }}
                  >
                    {heroMono.text}
                  </div>
                  <div className="min-w-0 flex-1 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="truncate text-[22px] font-semibold tracking-tight leading-tight">
                        {selectedItem.title}
                      </h1>
                      {selectedItem.hasTotp && (
                        <Badge
                          variant="brand"
                          className="rounded-md px-1.5 py-0.5 text-[10px]"
                        >
                          <ShieldCheckIcon className="size-3" />
                          2FA
                        </Badge>
                      )}
                    </div>
                    <div className="mt-1.5">
                      {selectedItem.url ? (
                        <a
                          href={selectedItem.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-full items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline"
                        >
                          <span className="truncate">
                            {displayHost(selectedItem.url)}
                          </span>
                          <ExternalLinkIcon className="size-3 shrink-0 opacity-70" />
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground/70">
                          本地安全条目
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                  );
                })()}

                {selectedItem.tags && selectedItem.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedItem.tags.map((tg) => (
                      <button
                        key={tg}
                        type="button"
                        onClick={() => selectTag(tg)}
                        className={cn(
                          "inline-flex items-center gap-0.5 rounded-md border px-2 py-0.5 text-[11px] transition-colors cursor-pointer",
                          activeTag === tg
                            ? "border-brand-border bg-brand-soft text-brand"
                            : "bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-accent",
                        )}
                      >
                        <HashIcon className="size-2.5" />
                        {tg}
                      </button>
                    ))}
                  </div>
                )}

                {/* TOTP Card */}
                {selectedItem.hasTotp && (() => {
                  const totp = getTotp(selectedItem);
                  const [g1, g2] = otpGroups(selectedItem);
                  const ringColor = totpRingColor(totp.remaining);
                  const ratio = Math.max(
                    0,
                    Math.min(1, totp.remaining / Math.max(1, totp.period)),
                  );
                  const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
                  const otpCopied = copiedField === "otp";
                  return (
                    <div
                      className="flex flex-nowrap items-center justify-between gap-4 rounded-2xl border p-5 max-[930px]:p-4"
                      style={{
                        background:
                          "linear-gradient(135deg, var(--brand-soft) 0%, var(--card) 85%)",
                        borderColor: "var(--brand-border)",
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-muted-foreground shrink-0">
                            动态验证码
                          </span>
                          <span className="font-num rounded border border-border/80 bg-background/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {selectedItem.totpAlgorithm || "SHA1"} ·{" "}
                            {totp.period || selectedItem.totpPeriod || 30}s
                          </span>
                        </div>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() =>
                                void copyField("otp", totp.code, "动态验证码", 20)
                              }
                              className="font-num mt-3 flex items-baseline text-left text-[38px] font-semibold leading-none tracking-[0.05em] text-foreground transition-opacity hover:opacity-80 cursor-pointer focus:outline-none max-[930px]:text-[32px]"
                              aria-label="实时动态验证码，点击复制"
                            >
                              <span>{g1}</span>
                              {g2 && <span className="w-3.5" aria-hidden="true" />}
                              {g2 && <span>{g2}</span>}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>点击复制动态码</TooltipContent>
                        </Tooltip>
                        <p className="mt-3 text-[11px] text-muted-foreground">
                          {otpCopied
                            ? "已复制到剪贴板，20 秒后自动清空"
                            : "点击数字快速复制 · 20 秒后自动清空剪贴板"}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-3 ml-auto">
                        <div className="relative size-[58px] shrink-0" title={`剩余 ${totp.remaining} 秒`}>
                          <svg viewBox="0 0 58 58" className="size-full -rotate-90">
                            <circle
                              cx="29"
                              cy="29"
                              r={RING_RADIUS}
                              fill="none"
                              stroke="var(--border)"
                              strokeWidth="4"
                            />
                            <circle
                              cx="29"
                              cy="29"
                              r={RING_RADIUS}
                              fill="none"
                              stroke={ringColor}
                              strokeWidth="4"
                              strokeLinecap="round"
                              strokeDasharray={RING_CIRCUMFERENCE}
                              strokeDashoffset={dashOffset}
                              style={{ transition: "stroke-dashoffset 0.45s linear, stroke 0.2s" }}
                            />
                          </svg>
                          <span
                            className="font-num absolute inset-0 flex items-center justify-center text-[13px] font-semibold"
                            style={{ color: totp.remaining <= 5 ? "var(--destructive)" : undefined }}
                          >
                            {totp.remaining}
                          </span>
                        </div>

                        <Button
                          variant={otpCopied ? "outline" : "default"}
                          size="sm"
                          onClick={() =>
                            void copyField("otp", totp.code, "动态验证码", 20)
                          }
                          className={cn(
                            "h-9 w-[92px] rounded-lg text-xs max-[930px]:w-[84px]",
                            otpCopied &&
                              "!text-[var(--success)] border-[var(--success)]/35",
                          )}
                        >
                          {otpCopied ? (
                            <>
                              <CheckIcon className="size-3.5" />
                              已复制
                            </>
                          ) : (
                            <>
                              <CopyIcon className="size-3.5" />
                              复制
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  );
                })()}

                {/* Credentials */}
                <div className="space-y-2">
                  <div className="px-0.5 text-xs font-medium text-muted-foreground">
                    登录凭据
                  </div>
                  <div className="divide-y divide-border/70 overflow-hidden rounded-xl border bg-card">
                    {/* Username */}
                    <div className="flex items-center justify-between gap-4 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-muted-foreground">
                          用户名 / 邮箱
                        </div>
                        <div className="mt-1 break-all text-[13.5px] font-medium">
                          {selectedItem.username || "—"}
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void copyField("username", selectedItem.username, "用户名", 20)
                        }
                        disabled={!selectedItem.username}
                        className={cn(
                          "w-[80px] shrink-0",
                          copiedField === "username" &&
                            "text-[var(--success)] border-[var(--success)]/35",
                        )}
                        aria-label="复制用户名"
                      >
                        {copiedField === "username" ? (
                          <>
                            <CheckIcon className="size-3.5" />
                            已复制
                          </>
                        ) : (
                          <>
                            <CopyIcon className="size-3.5" />
                            复制
                          </>
                        )}
                      </Button>
                    </div>

                    {/* Password */}
                    <div className="flex items-center justify-between gap-4 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-muted-foreground">
                            登录密码
                          </span>
                          {selectedItem.password && (() => {
                            const st = evaluatePasswordStrength(selectedItem.password, 14);
                            return (
                              <span className="inline-flex items-center gap-1.5">
                                <span className="flex gap-0.5">
                                  {[1, 2, 3, 4].map((i) => (
                                    <span
                                      key={i}
                                      className="h-1 w-3 rounded-full"
                                      style={{
                                        backgroundColor:
                                          st.score >= i ? st.color : "var(--muted)",
                                      }}
                                    />
                                  ))}
                                </span>
                                <span
                                  className="text-[10.5px] font-medium"
                                  style={{ color: st.color }}
                                >
                                  {st.label}
                                </span>
                              </span>
                            );
                          })()}
                        </div>
                        <div className="mt-1.5 break-all font-mono text-[13.5px] leading-relaxed">
                          {showPassword && selectedItem.password ? (
                            Array.from(selectedItem.password).map((ch, i) => (
                              <span
                                key={i}
                                style={{
                                  color: /[0-9]/.test(ch)
                                    ? "var(--pw-digit)"
                                    : /[a-zA-Z]/.test(ch)
                                      ? undefined
                                      : "var(--pw-symbol)",
                                  fontWeight: /[0-9]/.test(ch) || /[^a-zA-Z0-9]/.test(ch) ? 650 : 500,
                                }}
                              >
                                {ch}
                              </span>
                            ))
                          ) : selectedItem.password ? (
                            <span className="tracking-[0.18em] text-foreground/80">
                              ••••••••••••••
                            </span>
                          ) : (
                            <span className="font-sans text-muted-foreground">—</span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setShowPassword((s) => !s)}
                              aria-label={showPassword ? "隐藏密码" : "显示密码"}
                              className="text-muted-foreground hover:text-foreground"
                            >
                              {showPassword ? (
                                <EyeOffIcon className="size-4" />
                              ) : (
                                <EyeIcon className="size-4" />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {showPassword ? "隐藏密码" : "显示密码"}
                          </TooltipContent>
                        </Tooltip>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!selectedItem.password}
                          onClick={() =>
                            void copyField("password", selectedItem.password, "密码", 20)
                          }
                          className={cn(
                            "w-[80px]",
                            copiedField === "password" &&
                              "text-[var(--success)] border-[var(--success)]/35",
                          )}
                          aria-label="复制密码"
                        >
                          {copiedField === "password" ? (
                            <>
                              <CheckIcon className="size-3.5" />
                              已复制
                            </>
                          ) : (
                            <>
                              <CopyIcon className="size-3.5" />
                              复制
                            </>
                          )}
                        </Button>
                      </div>
                    </div>

                    {/* URL */}
                    {selectedItem.url && (
                      <div className="flex items-center justify-between gap-4 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] text-muted-foreground">
                            网站地址
                          </div>
                          <a
                            href={selectedItem.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-num mt-1 block truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
                            title={selectedItem.url}
                          >
                            {selectedItem.url}
                          </a>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void copyField("url", selectedItem.url, "网址", 0)
                          }
                          className={cn(
                            "w-[80px] shrink-0",
                            copiedField === "url" &&
                              "text-[var(--success)] border-[var(--success)]/35",
                          )}
                          aria-label="复制网址"
                        >
                          {copiedField === "url" ? (
                            <>
                              <CheckIcon className="size-3.5" />
                              已复制
                            </>
                          ) : (
                            <>
                              <CopyIcon className="size-3.5" />
                              复制
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Notes */}
                {selectedItem.notes && (
                  <div className="space-y-2">
                    <div className="px-0.5 text-xs font-medium text-muted-foreground">
                      安全备注
                    </div>
                    <div className="rounded-xl border bg-card p-4">
                      <div className="text-[13px] leading-relaxed whitespace-pre-wrap text-foreground/85">
                        {selectedItem.notes}
                      </div>
                      <Separator className="my-3" />
                      <div className="flex justify-end">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void copyField("notes", selectedItem.notes, "备注", 20)
                          }
                          className={cn(
                            "h-7 text-xs text-muted-foreground",
                            copiedField === "notes" && "text-[var(--success)]",
                          )}
                          aria-label="复制备注"
                        >
                          {copiedField === "notes" ? (
                            <>
                              <CheckIcon className="size-3" />
                              已复制
                            </>
                          ) : (
                            <>
                              <CopyIcon className="size-3" />
                              复制备注
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-muted-foreground/80">
                  <LockIcon className="size-3" />
                  <span className="font-num">AES-256-GCM · rev {selectedItem.version}</span>
                  {updatedAtLabel && (
                    <>
                      <span>·</span>
                      <span className="font-num">更新于 {updatedAtLabel}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-full flex-col">
            <div className="app-drag flex h-14 shrink-0 items-center justify-end pr-3">
              <WindowControls />
            </div>
            <div className="flex flex-1 flex-col items-center justify-center px-8 pb-16 text-center">
              <BrandLogo size={54} radius={15} />
              <h2 className="mt-6 text-lg font-semibold tracking-tight">
                {items.length === 0 ? "开启你的零知识保险库" : "选择一条凭据查看详情"}
              </h2>
              <p className="mt-2 max-w-[360px] text-xs leading-relaxed text-muted-foreground">
                {items.length === 0
                  ? "新建条目或使用左侧「导入示例」快速体验密码与动态码管理。"
                  : "所有密码与 TOTP 密钥仅在本地内存中解密，云端只保存密文。"}
              </p>
              <Button className="mt-6" onClick={openCreate}>
                <PlusIcon className="size-4" />
                新建凭据
              </Button>
              <div className="mt-9 flex flex-wrap items-center justify-center gap-5 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <kbd className="kbd">⌘N</kbd> 新建
                </span>
                <span className="flex items-center gap-1.5">
                  <kbd className="kbd">⌘K</kbd> 搜索
                </span>
                <span className="flex items-center gap-1.5">
                  <kbd className="kbd">↑</kbd>
                  <kbd className="kbd">↓</kbd> 切换
                </span>
              </div>
            </div>
          </div>
        )}
      </section>

      <ItemFormDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        editingItem={editingItem}
        onSaved={(saved) => {
          setSelectedId(saved.id);
          onRefresh();
        }}
      />
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        vaultState={vaultState}
        darkMode={darkMode}
        onDarkModeChange={onDarkModeChange}
        onStateUpdated={onStateUpdated}
      />
    </div>
  );
}
