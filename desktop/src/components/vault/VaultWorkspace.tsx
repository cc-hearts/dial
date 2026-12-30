import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  CheckIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  ExternalLinkIcon,
  KeyRoundIcon,
  Loader2Icon,
  LockIcon,
  LogOutIcon,
  MoonIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  SettingsIcon,
  StarIcon,
  SunIcon,
  TimerIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { Service, type LiveTOTP, type VaultItemView, type VaultState } from "@/mygo";
import { copySecret, formatError, formatTotpCode } from "@/utils/clipboard";
import { monogramLetter } from "@/utils/brand";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/BrandLogo";
import { WindowControls } from "@/components/WindowControls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from "@/components/liquid-glass/glass-button-group";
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

const RING_RADIUS = 19;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function displayHost(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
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
    ? activeTag
    : activeFilter === "totp"
      ? "动态密码"
      : activeFilter === "favorite"
        ? "已收藏"
        : "全部条目";

  const lastSyncLabel = (() => {
    if (!vaultState.backendOnline) return "离线缓存";
    const ts = vaultState.lastSyncedAt;
    if (!ts) return "已连接云端";
    const ms = ts < 1e11 ? ts * 1000 : ts;
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 60) return "刚刚同步";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} 分钟前同步`;
    return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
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
      icon: <KeyRoundIcon className="size-[15px]" />,
    },
    {
      id: "totp" as const,
      label: "动态密码",
      count: totpCount,
      icon: <TimerIcon className="size-[15px]" />,
    },
    {
      id: "favorite" as const,
      label: "已收藏",
      count: favoriteCount,
      icon: <StarIcon className="size-[15px]" />,
    },
  ];

  return (
    <div
      className="grid h-screen w-screen overflow-hidden bg-card text-foreground app-no-drag grid-cols-[216px_296px_minmax(0,1fr)] max-[1040px]:grid-cols-[198px_272px_minmax(0,1fr)] max-[930px]:grid-cols-[182px_258px_minmax(0,1fr)]"
    >
      <aside className="native-sidebar flex flex-col border-r border-[var(--sidebar-border)] min-h-0">
        <div
          className="app-drag shrink-0"
          style={{
            height: "max(44px, calc(var(--mygo-titlebar-controls-bottom, 28px) + 12px))",
          }}
        />

        <div className="flex items-center justify-between gap-2 px-3.5 pb-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandLogo size={28} radius={7} shadow={false} />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold leading-tight tracking-tight">
                Dial
              </div>
              <div
                className="mt-0.5 truncate text-[11px] text-muted-foreground max-w-[116px]"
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
          <nav className="space-y-0.5 pt-1" aria-label="主分类">
            {navItems.map((nav) => {
              const active = activeFilter === nav.id && !activeTag;
              return (
                <button
                  key={nav.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => selectCategory(nav.id)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] transition-colors cursor-pointer",
                    active
                      ? "bg-black/[0.065] font-medium text-foreground dark:bg-white/[0.08]"
                      : "text-foreground/75 hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.05] dark:hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex items-center",
                      active ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {nav.icon}
                  </span>
                  <span>{nav.label}</span>
                  <span className="ml-auto text-[11px] tabular-nums text-muted-foreground/80">
                    {nav.count}
                  </span>
                </button>
              );
            })}
          </nav>

          {allTags.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between px-2.5 pb-1.5 text-[11px] font-medium text-muted-foreground/70">
                <span>标签</span>
                {activeTag && (
                  <button
                    type="button"
                    onClick={() => setActiveTag("")}
                    className="text-[11px] font-normal text-muted-foreground hover:text-foreground cursor-pointer"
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
                        "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[12.5px] transition-colors cursor-pointer",
                        active
                          ? "bg-black/[0.065] font-medium text-foreground dark:bg-white/[0.08]"
                          : "text-foreground/75 hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.05]",
                      )}
                    >
                      <span className="truncate">{tg}</span>
                      <span className="ml-auto text-[11px] tabular-nums text-muted-foreground/80">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-[var(--sidebar-border)] px-2.5 py-2.5 space-y-2">
          <div className="flex items-center gap-1.5 px-2 text-[11px] text-muted-foreground">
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

          <GlassButtonGroup
            size="sm"
            aria-label="保险库快捷操作"
            className="app-no-drag w-full"
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <GlassButtonGroupItem
                  onClick={onSync}
                  disabled={syncing}
                  aria-label="立即同步"
                  className="flex-1 !px-0"
                >
                  <RefreshCwIcon
                    className={cn("size-3.5", syncing && "animate-spin")}
                  />
                </GlassButtonGroupItem>
              </TooltipTrigger>
              <TooltipContent>立即与云端同步</TooltipContent>
            </Tooltip>
            <GlassButtonGroupSeparator />
            <Tooltip>
              <TooltipTrigger asChild>
                <GlassButtonGroupItem
                  onClick={() => setSettingsOpen(true)}
                  aria-label="设置"
                  className="flex-1 !px-0"
                >
                  <SettingsIcon className="size-3.5" />
                </GlassButtonGroupItem>
              </TooltipTrigger>
              <TooltipContent>设置</TooltipContent>
            </Tooltip>
            <GlassButtonGroupSeparator />
            <Tooltip>
              <TooltipTrigger asChild>
                <GlassButtonGroupItem
                  onClick={() => void handleLock()}
                  aria-label="锁定保险库"
                  className="flex-1 !px-0"
                >
                  <LockIcon className="size-3.5" />
                </GlassButtonGroupItem>
              </TooltipTrigger>
              <TooltipContent>锁定保险库</TooltipContent>
            </Tooltip>
            <GlassButtonGroupSeparator />
            <Tooltip>
              <TooltipTrigger asChild>
                <GlassButtonGroupItem
                  onClick={() => void handleLogout()}
                  aria-label="退出账号"
                  className="flex-1 !px-0"
                >
                  <LogOutIcon className="size-3.5" />
                </GlassButtonGroupItem>
              </TooltipTrigger>
              <TooltipContent>退出账号</TooltipContent>
            </Tooltip>
          </GlassButtonGroup>
        </div>
      </aside>

      <section className="flex min-h-0 flex-col border-r bg-surface-list" aria-label="凭据列表">
        <div className="app-drag flex h-[60px] shrink-0 items-center border-b border-border px-3">
          <div className="flex w-full items-center gap-2">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索名称、账号"
                aria-label="搜索条目"
                className="h-9 pl-8 pr-10 text-xs max-[960px]:pr-8"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2">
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
                  <kbd className="pointer-events-none text-[11px] text-muted-foreground/60 max-[960px]:hidden">⌘K</kbd>
                )}
              </span>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <GlassButton
                  size="md"
                  icon={<PlusIcon />}
                  onClick={openCreate}
                  aria-label="新增条目"
                  className="app-no-drag h-9 w-9 !px-0 shrink-0"
                />
              </TooltipTrigger>
              <TooltipContent>新建条目 (⌘N)</TooltipContent>
            </Tooltip>
          </div>
        </div>

        <div className="flex items-center justify-between px-3.5 pt-2.5 pb-2">
          <span className="truncate text-xs font-medium text-foreground">
            {activeViewTitle}
          </span>
          <span className="ml-2 shrink-0 text-[11px] tabular-nums text-muted-foreground/80">
            {filteredItems.length} 项
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
          {filteredItems.length === 0 ? (
            <div className="px-3 py-10">
              <p className="text-[13px] font-medium text-foreground">
                {items.length === 0 ? "保险库还是空的" : "没有匹配的条目"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {items.length === 0
                  ? "新建条目，或先导入一条示例看看。"
                  : "换个关键词，或清除筛选条件。"}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {items.length === 0 ? (
                  <>
                    <Button size="sm" onClick={openCreate}>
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
              const selected = item.id === selectedId;
              const totp = getTotp(item);
              const listCopied = copiedField === `list-${item.id}`;
              const pct = Math.max(
                0,
                Math.min(100, (totp.remaining / Math.max(1, totp.period)) * 100),
              );
              const subtitle = item.username || displayHost(item.url);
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
                    "group relative flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors duration-100 outline-none focus-visible:ring-2 focus-visible:ring-ring/20",
                    selected
                      ? "bg-selection-bg"
                      : "hover:bg-black/[0.035] dark:hover:bg-white/[0.045]",
                  )}
                >
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-[7px] border border-black/[0.06] bg-black/[0.035] text-[13px] font-medium text-foreground/80 select-none dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-foreground/85">
                    {monogramLetter(item.title, item.url)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {item.title}
                      </span>
                      {item.favorite && (
                        <StarIcon className="size-3 shrink-0 fill-current text-muted-foreground" />
                      )}
                    </div>
                    {subtitle && (
                      <div className="mt-0.5 truncate text-[11.5px] text-muted-foreground/90">
                        {subtitle}
                      </div>
                    )}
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
                          className="flex w-[64px] shrink-0 flex-col items-center rounded-md px-1 py-1 transition-colors hover:bg-black/[0.05] cursor-pointer dark:hover:bg-white/[0.08]"
                          aria-label="点击直接复制动态码"
                        >
                          {listCopied ? (
                            <CheckIcon className="size-3.5 text-foreground" />
                          ) : (
                            <span className="font-num text-[12px] font-medium text-foreground">
                              {formatTotpCode(totp.code)}
                            </span>
                          )}
                          <span className="mt-1.5 block h-[2px] w-10 overflow-hidden rounded-full bg-foreground/10">
                            <span
                              className={cn(
                                "block h-full rounded-full transition-all duration-500",
                                totp.remaining <= 5
                                  ? "bg-destructive"
                                  : "bg-foreground/35",
                              )}
                              style={{ width: `${pct}%` }}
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
      </section>

      <section className="flex min-w-0 min-h-0 flex-col bg-card">
        {selectedItem ? (
          <>
            <header className="app-drag flex h-[60px] shrink-0 items-center justify-end border-b border-border px-4">
              <div className="flex items-center gap-2">
                <GlassButtonGroup
                  size="md"
                  aria-label="条目操作"
                  className="app-no-drag"
                >
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <GlassButtonGroupItem
                        onClick={() => void handleToggleFavorite(selectedItem)}
                        aria-label={selectedItem.favorite ? "取消收藏" : "收藏"}
                        className="w-9 !px-0"
                      >
                        <StarIcon
                          className={cn(
                            "size-4",
                            selectedItem.favorite &&
                              "fill-current text-foreground",
                          )}
                        />
                      </GlassButtonGroupItem>
                    </TooltipTrigger>
                    <TooltipContent>
                      {selectedItem.favorite ? "取消收藏" : "收藏"}
                    </TooltipContent>
                  </Tooltip>

                  <GlassButtonGroupSeparator />

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <GlassButtonGroupItem
                        onClick={() => openEdit(selectedItem)}
                        aria-label="编辑条目"
                        className="w-9 !px-0"
                      >
                        <PencilIcon />
                      </GlassButtonGroupItem>
                    </TooltipTrigger>
                    <TooltipContent>编辑条目</TooltipContent>
                  </Tooltip>

                  <GlassButtonGroupSeparator />

                  <AlertDialog>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <AlertDialogTrigger asChild>
                          <GlassButtonGroupItem
                            aria-label="删除条目"
                            className="w-9 !px-0 text-muted-foreground"
                          >
                            <Trash2Icon />
                          </GlassButtonGroupItem>
                        </AlertDialogTrigger>
                      </TooltipTrigger>
                      <TooltipContent>删除条目</TooltipContent>
                    </Tooltip>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>删除此条目？</AlertDialogTitle>
                        <AlertDialogDescription>
                          即将删除「{selectedItem.title}」。此操作不可撤销。
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>取消</AlertDialogCancel>
                        <AlertDialogAction
                          variant="destructive"
                          onClick={() => void handleDelete(selectedItem)}
                        >
                          删除
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </GlassButtonGroup>
                <WindowControls />
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto w-full max-w-[600px] px-7 py-7 max-[930px]:px-5 max-[930px]:py-5">
                <div className="flex items-center gap-3.5">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-black/[0.06] bg-black/[0.035] text-[19px] font-medium text-foreground/85 select-none dark:border-white/[0.08] dark:bg-white/[0.06]">
                    {monogramLetter(selectedItem.title, selectedItem.url)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h1 className="truncate text-[20px] font-semibold leading-snug tracking-tight">
                      {selectedItem.title}
                    </h1>
                    {selectedItem.url && (
                      <a
                        href={selectedItem.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex max-w-full items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                      >
                        <span className="truncate">
                          {displayHost(selectedItem.url)}
                        </span>
                        <ExternalLinkIcon className="size-3 shrink-0 opacity-60" />
                      </a>
                    )}
                  </div>
                </div>

                {selectedItem.tags && selectedItem.tags.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-1.5">
                    {selectedItem.tags.map((tg) => (
                      <button
                        key={tg}
                        type="button"
                        onClick={() => selectTag(tg)}
                        className={cn(
                          "rounded-md border border-border px-2 py-0.5 text-[11px] transition-colors cursor-pointer",
                          activeTag === tg
                            ? "border-foreground/30 bg-accent/70 text-foreground"
                            : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                        )}
                      >
                        {tg}
                      </button>
                    ))}
                  </div>
                )}

                {selectedItem.hasTotp && (() => {
                  const totp = getTotp(selectedItem);
                  const [g1, g2] = otpGroups(selectedItem);
                  const ratio = Math.max(
                    0,
                    Math.min(1, totp.remaining / Math.max(1, totp.period)),
                  );
                  const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
                  const otpCopied = copiedField === "otp";
                  return (
                    <div className="mt-6 flex items-center justify-between gap-6 border-t border-border pt-5">
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2 text-xs text-muted-foreground">
                          <span>动态验证码</span>
                          <span className="tabular-nums text-muted-foreground/70">
                            {totp.period || selectedItem.totpPeriod || 30} 秒
                          </span>
                        </div>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() =>
                                void copyField("otp", totp.code, "动态验证码", 20)
                              }
                              className="font-num mt-2.5 flex items-center rounded-md text-left text-[32px] font-medium leading-none text-foreground transition-opacity hover:opacity-70 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring/20 max-[930px]:text-[28px]"
                              aria-label="实时动态验证码，点击复制"
                            >
                              <span>{g1}</span>
                              {g2 && <span className="w-2.5" aria-hidden="true" />}
                              {g2 && <span>{g2}</span>}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {otpCopied ? "已复制" : "点击复制验证码"}
                          </TooltipContent>
                        </Tooltip>
                      </div>

                      <div className="flex shrink-0 items-center gap-3.5">
                        <div
                          className="relative size-11 shrink-0"
                          title={`剩余 ${totp.remaining} 秒`}
                        >
                          <svg viewBox="0 0 44 44" className="size-full -rotate-90">
                            <circle
                              cx="22"
                              cy="22"
                              r={RING_RADIUS}
                              fill="none"
                              stroke="var(--border)"
                              strokeWidth="2.5"
                            />
                            <circle
                              cx="22"
                              cy="22"
                              r={RING_RADIUS}
                              fill="none"
                              stroke={
                                totp.remaining <= 5
                                  ? "var(--destructive)"
                                  : "currentColor"
                              }
                              className="text-foreground/65"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeDasharray={RING_CIRCUMFERENCE}
                              strokeDashoffset={dashOffset}
                              style={{ transition: "stroke-dashoffset 0.45s linear, stroke 0.2s" }}
                            />
                          </svg>
                          <span
                            className={cn(
                              "absolute inset-0 flex items-center justify-center text-[11px] font-medium tabular-nums",
                              totp.remaining <= 5
                                ? "text-destructive"
                                : "text-foreground",
                            )}
                          >
                            {totp.remaining}
                          </span>
                        </div>

                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                void copyField("otp", totp.code, "动态验证码", 20)
                              }
                              aria-label={otpCopied ? "已复制验证码" : "复制验证码"}
                            >
                              {otpCopied ? (
                                <CheckIcon className="size-3.5" />
                              ) : (
                                <CopyIcon className="size-3.5" />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {otpCopied ? "已复制（20 秒后清空剪贴板）" : "复制验证码"}
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                  );
                })()}

                <div className="mt-6 divide-y divide-border border-y border-border">
                  <div className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] text-muted-foreground">
                        用户名
                      </div>
                      <div className="mt-0.5 break-all text-[13.5px] text-foreground">
                        {selectedItem.username || "—"}
                      </div>
                    </div>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() =>
                            void copyField("username", selectedItem.username, "用户名", 20)
                          }
                          disabled={!selectedItem.username}
                          className="shrink-0 text-muted-foreground hover:text-foreground"
                          aria-label="复制用户名"
                        >
                          {copiedField === "username" ? (
                            <CheckIcon className="size-3.5 text-foreground" />
                          ) : (
                            <CopyIcon className="size-3.5" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        {copiedField === "username" ? "已复制" : "复制用户名"}
                      </TooltipContent>
                    </Tooltip>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] text-muted-foreground">
                        密码
                      </div>
                      <div className="mt-1 break-all font-mono text-[13px] leading-relaxed text-foreground">
                        {showPassword && selectedItem.password ? (
                          selectedItem.password
                        ) : selectedItem.password ? (
                          <span className="tracking-[0.16em] text-foreground/75">
                            ••••••••••••
                          </span>
                        ) : (
                          <span className="font-sans text-muted-foreground">—</span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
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
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={!selectedItem.password}
                            onClick={() =>
                              void copyField("password", selectedItem.password, "密码", 20)
                            }
                            className="text-muted-foreground hover:text-foreground"
                            aria-label="复制密码"
                          >
                            {copiedField === "password" ? (
                              <CheckIcon className="size-3.5 text-foreground" />
                            ) : (
                              <CopyIcon className="size-3.5" />
                            )}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {copiedField === "password" ? "已复制（20 秒后清空）" : "复制密码"}
                        </TooltipContent>
                      </Tooltip>
                    </div>
                  </div>

                  {selectedItem.url && (
                    <div className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-muted-foreground">
                          网站
                        </div>
                        <a
                          href={selectedItem.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 block truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
                          title={selectedItem.url}
                        >
                          {selectedItem.url}
                        </a>
                      </div>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() =>
                              void copyField("url", selectedItem.url, "网址", 0)
                            }
                            className="shrink-0 text-muted-foreground hover:text-foreground"
                            aria-label="复制网址"
                          >
                            {copiedField === "url" ? (
                              <CheckIcon className="size-3.5 text-foreground" />
                            ) : (
                              <CopyIcon className="size-3.5" />
                            )}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {copiedField === "url" ? "已复制" : "复制网址"}
                        </TooltipContent>
                      </Tooltip>
                    </div>
                  )}
                </div>

                {selectedItem.notes && (
                  <div className="mt-5 border-t border-border pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">备注</span>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() =>
                              void copyField("notes", selectedItem.notes, "备注", 20)
                            }
                            className="-mr-2 -my-1 text-muted-foreground hover:text-foreground"
                            aria-label="复制备注"
                          >
                            {copiedField === "notes" ? (
                              <CheckIcon className="size-3.5 text-foreground" />
                            ) : (
                              <CopyIcon className="size-3.5" />
                            )}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {copiedField === "notes" ? "已复制" : "复制备注"}
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/85">
                      {selectedItem.notes}
                    </p>
                  </div>
                )}

                {updatedAtLabel && (
                  <div className="mt-6 text-[11px] text-muted-foreground/70">
                    更新于 {updatedAtLabel}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-full flex-col">
            <div className="app-drag flex h-[60px] shrink-0 items-center justify-end px-4">
              <WindowControls />
            </div>
            <div className="flex flex-1 flex-col items-center justify-center px-8 pb-20 text-center">
              <BrandLogo size={44} radius={10} shadow={false} />
              <h2 className="mt-4 text-[14px] font-medium text-foreground">
                {items.length === 0 ? "保险库还是空的" : "选择一项凭据"}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {items.length === 0
                  ? "新建条目开始使用"
                  : "从左侧列表选择要查看的条目"}
              </p>
              {items.length === 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={openCreate}
                >
                  新建凭据
                </Button>
              )}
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
