import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  CheckIcon,
  DownloadIcon,
  Loader2Icon,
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
        "flex h-[86px] overflow-hidden rounded-lg border",
        dark
          ? "border-white/10 bg-[#121314]"
          : "border-black/[0.08] bg-[#f3f3f0]",
      )}
    >
      <div
        className={cn(
          "w-[26%] space-y-2 border-r p-2",
          dark ? "border-white/10 bg-white/[0.03]" : "border-black/[0.06] bg-[#ebebe8]",
        )}
      >
        <div
          className={cn(
            "size-2.5 rounded-[3px]",
            dark ? "bg-white/35" : "bg-black/30",
          )}
        />
        <div
          className={cn(
            "h-1.5 w-4/5 rounded-full",
            dark ? "bg-white/40" : "bg-black/40",
          )}
        />
        <div
          className={cn(
            "h-1.5 w-3/5 rounded-full",
            dark ? "bg-white/15" : "bg-black/15",
          )}
        />
      </div>
      <div
        className={cn(
          "w-[30%] space-y-1.5 border-r p-2",
          dark ? "border-white/10 bg-[#1a1b1d]" : "border-black/[0.06] bg-white",
        )}
      >
        <div
          className={cn(
            "h-4 rounded-[3px]",
            dark ? "bg-white/10" : "bg-black/[0.08]",
          )}
        />
        <div
          className={cn(
            "h-1.5 w-full rounded-full",
            dark ? "bg-white/15" : "bg-black/15",
          )}
        />
        <div
          className={cn(
            "h-1.5 w-4/5 rounded-full",
            dark ? "bg-white/15" : "bg-black/15",
          )}
        />
      </div>
      <div className="flex-1 space-y-2 p-2.5">
        <div
          className={cn(
            "h-2 w-2/3 rounded-full",
            dark ? "bg-white/65" : "bg-black/65",
          )}
        />
        <div
          className={cn(
            "h-6 rounded-md border",
            dark
              ? "border-white/10 bg-white/[0.05]"
              : "border-black/[0.07] bg-black/[0.025]",
          )}
        />
        <div
          className={cn(
            "h-1.5 w-full rounded-full",
            dark ? "bg-white/15" : "bg-black/15",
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
        toast.success("同步服务器已连接");
      } else {
        toast.warning("已保存地址，但当前服务未响应");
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
        toast.success("已导出加密备份", {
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
        className="gap-0 p-0 sm:max-w-[540px]"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="px-6 pt-5 pb-4 pr-12">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle className="text-[16px]">设置</DialogTitle>
            <DialogDescription className="text-xs">
              外观、同步与安全
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="px-6 pb-5">
          <Tabs
            value={activeSection}
            onValueChange={(v) => setActiveSection(v as "general" | "security")}
            className="gap-0"
          >
            <TabsList
              className="grid h-9 w-full grid-cols-2"
              aria-label="设置分类"
            >
              <TabsTrigger value="general" className="text-xs">
                外观与同步
              </TabsTrigger>
              <TabsTrigger value="security" className="text-xs">
                安全与备份
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {activeSection === "general" ? (
            <div className="mt-4 space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-medium text-foreground">外观</div>
                <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="外观模式">
                  {[
                    { dark: false, name: "浅色" },
                    { dark: true, name: "深色" },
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
                          "rounded-xl border p-2 text-left transition-colors cursor-pointer",
                          active
                            ? "border-foreground/40"
                            : "border-border hover:border-foreground/20",
                        )}
                      >
                        <ThemePreview dark={t.dark} />
                        <div className="mt-2 flex items-center justify-between px-0.5">
                          <span className="text-xs font-medium">{t.name}</span>
                          <span
                            className={cn(
                              "flex size-3.5 items-center justify-center rounded-full border",
                              active
                                ? "border-foreground bg-foreground text-background"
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

              <div className="space-y-2.5 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground">
                    同步服务器
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        vaultState.backendOnline
                          ? "bg-[var(--success)]"
                          : "bg-[var(--warning)]",
                      )}
                    />
                    {vaultState.backendOnline ? "在线" : "离线"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={serverDraft}
                    onChange={(e) => setServerDraft(e.target.value)}
                    placeholder="http://127.0.0.1:8787"
                    className="font-mono text-xs"
                    aria-label="同步服务器地址"
                  />
                  <Button
                    type="button"
                    className="shrink-0"
                    disabled={savingServer}
                    onClick={() => void saveServer()}
                  >
                    {savingServer && (
                      <Loader2Icon className="size-3.5 animate-spin" />
                    )}
                    保存
                  </Button>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate">
                    {vaultState.backendStore || "本地存储"}
                  </span>
                  <span>·</span>
                  <span className="tabular-nums">{vaultState.itemCount} 项条目</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-border pt-3.5 text-xs">
                <span className="text-muted-foreground">账号</span>
                <span className="truncate text-foreground">{vaultState.email}</span>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="space-y-3">
                <div>
                  <div className="text-xs font-medium text-foreground">
                    修改主密码
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    重设后原有助记词仍然有效
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pwd-current">当前主密码</Label>
                  <PasswordInput
                    id="pwd-current"
                    placeholder="输入当前主密码"
                    value={pwdCurrent}
                    onChange={(e) => setPwdCurrent(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="pwd-next">新主密码</Label>
                    <PasswordInput
                      id="pwd-next"
                      placeholder="至少 8 位"
                      value={pwdNext}
                      onChange={(e) => setPwdNext(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pwd-confirm">确认新密码</Label>
                    <PasswordInput
                      id="pwd-confirm"
                      placeholder="再次输入"
                      value={pwdConfirm}
                      onChange={(e) => setPwdConfirm(e.target.value)}
                    />
                  </div>
                </div>
                <StrengthBars password={pwdNext} />
                <div className="flex justify-end">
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

              <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-foreground">
                    导出加密备份
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    仅包含密文，可用主密码离线解密
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  disabled={exporting}
                  onClick={() => void handleExportBackup()}
                >
                  {exporting ? (
                    <Loader2Icon className="size-3.5 animate-spin" />
                  ) : (
                    <DownloadIcon className="size-3.5" />
                  )}
                  导出
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
