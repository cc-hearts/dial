import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  CheckIcon,
  CloudIcon,
  DownloadIcon,
  Loader2Icon,
  MailIcon,
  SettingsIcon,
  ShieldCheckIcon,
} from "lucide-react";

import { Service, type VaultState } from "@/mygo";
import { formatError } from "@/utils/clipboard";
import { saveTextFile } from "@/utils/saveFile";
import { cn } from "@/lib/utils";
import { PasswordInput } from "@/components/PasswordInput";
import { StrengthBars } from "@/components/StrengthBars";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vaultState: VaultState;
  darkMode: boolean;
  onDarkModeChange: (val: boolean) => void;
  onStateUpdated: (state: VaultState) => void;
}

function ThemePreview({ dark }: { dark: boolean }) {
  return (
    <div
      className={cn(
        "flex h-[92px] overflow-hidden rounded-lg border",
        dark
          ? "border-white/10 bg-[#131318]"
          : "border-black/10 bg-[#f6f7fa]",
      )}
    >
      {/* Mini sidebar */}
      <div
        className={cn(
          "w-[28%] space-y-2 border-r p-2",
          dark ? "border-white/10 bg-white/[0.03]" : "border-black/5 bg-[#eeeff5]",
        )}
      >
        <div className="brand-gradient size-3.5 rounded-[4px]" />
        <div className="h-1.5 w-4/5 rounded-full bg-brand/60" />
        <div
          className={cn(
            "h-1.5 w-3/5 rounded-full",
            dark ? "bg-white/15" : "bg-black/15",
          )}
        />
        <div
          className={cn(
            "h-1.5 w-2/3 rounded-full",
            dark ? "bg-white/15" : "bg-black/15",
          )}
        />
      </div>
      {/* Mini list */}
      <div
        className={cn(
          "w-[32%] space-y-1.5 border-r p-2",
          dark ? "border-white/10 bg-[#1a1a20]" : "border-black/5 bg-white",
        )}
      >
        <div
          className={cn(
            "h-4 rounded border",
            dark
              ? "border-white/15 bg-white/5"
              : "border-brand/40 bg-brand/5",
          )}
        />
        <div
          className={cn(
            "h-1.5 w-full rounded-full",
            dark ? "bg-white/12" : "bg-black/10",
          )}
        />
        <div
          className={cn(
            "h-1.5 w-4/5 rounded-full",
            dark ? "bg-white/12" : "bg-black/10",
          )}
        />
      </div>
      {/* Mini detail */}
      <div className="flex-1 space-y-2 p-2.5">
        <div
          className={cn(
            "h-2 w-2/3 rounded-full",
            dark ? "bg-white/80" : "bg-zinc-800",
          )}
        />
        <div
          className={cn(
            "h-6 rounded border",
            dark
              ? "border-brand/40 bg-brand/15"
              : "border-brand/30 bg-brand/10",
          )}
        />
        <div
          className={cn(
            "h-1.5 w-full rounded-full",
            dark ? "bg-white/12" : "bg-black/10",
          )}
        />
      </div>
    </div>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
  vaultState,
  darkMode,
  onDarkModeChange,
  onStateUpdated,
}: SettingsDialogProps) {
  const [activeSection, setActiveSection] = useState<"general" | "security">("general");
  const [serverDraft, setServerDraft] = useState(vaultState.serverUrl);
  const [savingServer, setSavingServer] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pwdCurrent, setPwdCurrent] = useState("");
  const [pwdNext, setPwdNext] = useState("");
  const [pwdConfirm, setPwdConfirm] = useState("");

  useEffect(() => {
    if (!open) return;
    setServerDraft(vaultState.serverUrl);
    setPwdCurrent("");
    setPwdNext("");
    setPwdConfirm("");
  }, [open, vaultState.serverUrl]);

  async function saveServer() {
    setSavingServer(true);
    try {
      const state = await Service.setServerURL(serverDraft.trim());
      onStateUpdated(state);
      if (state.backendOnline) {
        toast.success("云端节点已连接");
      } else {
        toast.warning("已保存地址，但当前节点未响应");
      }
    } catch (err) {
      toast.error(formatError(err));
    } finally {
      setSavingServer(false);
    }
  }

  async function handleChangePassword() {
    if (!pwdCurrent || pwdNext.length < 8) {
      toast.warning("请输入当前主密码，且新主密码至少 8 位");
      return;
    }
    if (pwdNext !== pwdConfirm) {
      toast.warning("两次输入的新主密码不一致");
      return;
    }
    setChangingPwd(true);
    try {
      await Service.changeMasterPassword({
        currentMasterPassword: pwdCurrent,
        newMasterPassword: pwdNext,
      });
      setPwdCurrent("");
      setPwdNext("");
      setPwdConfirm("");
      toast.success("主密码已更新（助记词依然有效）");
    } catch (err) {
      toast.error(formatError(err));
    } finally {
      setChangingPwd(false);
    }
  }

  async function handleExportBackup() {
    setExporting(true);
    try {
      const json = await Service.exportEncryptedBackup();
      const path = await saveTextFile({
        content: json,
        defaultName: `dial-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`,
        filterName: "JSON",
        extensions: ["json"],
        mimeType: "application/json;charset=utf-8",
      });
      if (path) {
        toast.success("已导出密文快照（不包含任何明文）", {
          description: path,
        });
      }
    } catch (err) {
      toast.error(formatError(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="gap-0 p-0 sm:max-w-[560px]"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="px-6 pt-5 pb-4 pr-14">
          <DialogHeader className="flex-row items-center gap-3 space-y-0">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <SettingsIcon className="size-[18px]" />
            </div>
            <div className="space-y-1 text-left">
              <DialogTitle className="text-[16px]">设置与安全</DialogTitle>
              <DialogDescription className="text-[11.5px]">
                外观主题、云端同步节点与密钥保护
              </DialogDescription>
            </div>
          </DialogHeader>
        </div>

        <div className="px-6 pb-6">
          <Tabs
            value={activeSection}
            onValueChange={(v) => setActiveSection(v as "general" | "security")}
            className="gap-5"
          >
            <TabsList
              className="grid h-10 w-full grid-cols-2 rounded-xl bg-muted/80 p-1"
              aria-label="设置分类"
            >
              <TabsTrigger value="general" className="rounded-lg text-xs">
                <CloudIcon className="size-3.5" />
                外观与同步
              </TabsTrigger>
              <TabsTrigger value="security" className="rounded-lg text-xs">
                <ShieldCheckIcon className="size-3.5" />
                安全与备份
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {activeSection === "general" ? (
            <div className="mt-5 space-y-4">
              <div className="space-y-2.5">
                <div className="text-xs font-semibold">界面主题</div>
                <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="外观模式">
                  {[
                    { dark: false, name: "浅色纸面" },
                    { dark: true, name: "深空石墨" },
                  ].map((t) => {
                    const active = darkMode === t.dark;
                    return (
                      <button
                        key={t.name}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onDarkModeChange(t.dark)}
                        className={cn(
                          "rounded-xl border bg-background p-2.5 text-left transition-all cursor-pointer",
                          active
                            ? "border-brand ring-2 ring-brand/20 shadow-xs"
                            : "hover:border-border hover:bg-accent/40",
                        )}
                      >
                        <ThemePreview dark={t.dark} />
                        <div className="mt-2.5 flex items-center justify-between px-0.5">
                          <span className="text-xs font-medium">{t.name}</span>
                          <span
                            className={cn(
                              "flex size-4 items-center justify-center rounded-full border",
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-input",
                            )}
                          >
                            {active && <CheckIcon className="size-2.5 stroke-[3]" />}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3.5 rounded-xl border bg-muted/30 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold">云端同步节点</div>
                    <p className="mt-1 text-[11.5px] text-muted-foreground">
                      支持本地 Go 服务或 Vercel Serverless 部署地址
                    </p>
                  </div>
                  <Badge
                    variant="secondary"
                    className={cn(
                      "gap-1.5 border-transparent",
                      vaultState.backendOnline
                        ? "bg-[var(--success-soft)] text-[var(--success)]"
                        : "bg-[var(--warning-soft)] text-[var(--warning)]",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        vaultState.backendOnline
                          ? "bg-[var(--success)]"
                          : "bg-[var(--warning)]",
                      )}
                    />
                    {vaultState.backendOnline ? "在线" : "离线"}
                  </Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={serverDraft}
                    onChange={(e) => setServerDraft(e.target.value)}
                    placeholder="https://your-dial-api.vercel.app"
                    className="font-num h-10 bg-background text-xs"
                    aria-label="同步服务器地址"
                  />
                  <Button
                    type="button"
                    className="h-10 shrink-0"
                    disabled={savingServer}
                    onClick={() => void saveServer()}
                  >
                    {savingServer && (
                      <Loader2Icon className="size-3.5 animate-spin" />
                    )}
                    检测保存
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  <span>
                    存储引擎{" "}
                    <span className="font-medium text-foreground">
                      {vaultState.backendStore || "本地离线存储"}
                    </span>
                  </span>
                  <span className="text-border">·</span>
                  <span>
                    密文条目{" "}
                    <span className="font-num font-medium text-foreground">
                      {vaultState.itemCount}
                    </span>{" "}
                    项
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border px-4 py-3 text-xs">
                <span className="flex min-w-0 items-center gap-2">
                  <MailIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{vaultState.email}</span>
                </span>
                <span className="font-num shrink-0 text-[11px] text-muted-foreground">
                  Argon2id · AES-256-GCM
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="space-y-3.5 rounded-xl border bg-muted/30 p-4">
                <div>
                  <div className="text-xs font-semibold">修改主密码</div>
                  <p className="mt-1 text-[11.5px] text-muted-foreground">
                    仅重封本地数据密钥 DEK，原有 12 词助记词依然有效
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pwd-current">当前主密码</Label>
                  <PasswordInput
                    id="pwd-current"
                    inputSize="lg"
                    placeholder="输入当前正在使用的主密码"
                    value={pwdCurrent}
                    onChange={(e) => setPwdCurrent(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="pwd-next">新主密码</Label>
                    <PasswordInput
                      id="pwd-next"
                      inputSize="lg"
                      placeholder="至少 8 位"
                      value={pwdNext}
                      onChange={(e) => setPwdNext(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pwd-confirm">确认新主密码</Label>
                    <PasswordInput
                      id="pwd-confirm"
                      inputSize="lg"
                      placeholder="再次输入新密码"
                      value={pwdConfirm}
                      onChange={(e) => setPwdConfirm(e.target.value)}
                    />
                  </div>
                </div>
                <StrengthBars password={pwdNext} />
                <div className="flex justify-end pt-1">
                  <Button
                    type="button"
                    disabled={changingPwd}
                    onClick={() => void handleChangePassword()}
                  >
                    {changingPwd && (
                      <Loader2Icon className="size-3.5 animate-spin" />
                    )}
                    更新主密码
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border bg-muted/30 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background border text-brand">
                    <DownloadIcon className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">导出加密密文快照</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      仅含密文与封装密钥，零明文风险，适合离线冷备
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0 bg-background"
                  disabled={exporting}
                  onClick={() => void handleExportBackup()}
                >
                  {exporting ? (
                    <Loader2Icon className="size-3.5 animate-spin" />
                  ) : (
                    <DownloadIcon className="size-3.5" />
                  )}
                  导出 JSON
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
