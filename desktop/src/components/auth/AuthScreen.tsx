import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  Loader2Icon,
  MoonIcon,
  RefreshCwIcon,
  SunIcon,
} from "lucide-react";

import { Service, type VaultState } from "@/mygo";
import { copySecret, formatError } from "@/utils/clipboard";
import { saveTextFile } from "@/utils/saveFile";
import { WindowControls } from "@/components/WindowControls";
import { BrandLogo } from "@/components/BrandLogo";
import { PasswordInput } from "@/components/PasswordInput";
import { StrengthBars } from "@/components/StrengthBars";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { GlassActionButton } from "@/components/liquid-glass/glass-action-button";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type AuthTab = "login" | "register" | "recover";

interface AuthScreenProps {
  vaultState: VaultState;
  darkMode: boolean;
  onDarkModeChange: (val: boolean) => void;
  onAuthenticated: (state: VaultState) => void;
  onStateUpdated: (state: VaultState) => void;
}

export function AuthScreen({
  vaultState,
  darkMode,
  onDarkModeChange,
  onAuthenticated,
  onStateUpdated,
}: AuthScreenProps) {
  const [activeTab, setActiveTab] = useState<AuthTab>("login");
  const [loading, setLoading] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(
    vaultState.serverUrl || "http://127.0.0.1:8787",
  );
  const [nodePopoverOpen, setNodePopoverOpen] = useState(false);
  const [copiedMnemonic, setCopiedMnemonic] = useState(false);
  const [exportingCard, setExportingCard] = useState(false);

  useEffect(() => {
    if (vaultState.serverUrl) setServerUrlDraft(vaultState.serverUrl);
  }, [vaultState.serverUrl]);

  const [loginEmail, setLoginEmail] = useState(vaultState.email || "");
  const [loginPassword, setLoginPassword] = useState("");

  useEffect(() => {
    if (vaultState.email) {
      setLoginEmail((prev) => prev || vaultState.email);
      setRecoverEmail((prev) => prev || vaultState.email);
    }
  }, [vaultState.email]);

  const [registerStep, setRegisterStep] = useState<0 | 1 | 2>(0);
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");
  const [mnemonicPhrase, setMnemonicPhrase] = useState("");
  const [mnemonicWords, setMnemonicWords] = useState<string[]>([]);
  const [checkIndices, setCheckIndices] = useState<[number, number]>([2, 8]);
  const [checkFirst, setCheckFirst] = useState("");
  const [checkSecond, setCheckSecond] = useState("");
  const [savedAck, setSavedAck] = useState(false);

  const [recoverEmail, setRecoverEmail] = useState(vaultState.email || "");
  const [recoverMnemonic, setRecoverMnemonic] = useState("");
  const [recoverNewPw, setRecoverNewPw] = useState("");
  const [recoverConfirmPw, setRecoverConfirmPw] = useState("");

  const recoverWordCount = recoverMnemonic.trim()
    ? recoverMnemonic.trim().split(/\s+/).filter(Boolean).length
    : 0;

  const serverHostLabel = (() => {
    try {
      return new URL(vaultState.serverUrl).host;
    } catch {
      return vaultState.serverUrl || "127.0.0.1:8787";
    }
  })();

  async function saveServerUrl(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const next = await Service.setServerURL(serverUrlDraft.trim());
      onStateUpdated(next);
      setNodePopoverOpen(false);
      if (next.backendOnline) {
        toast.success("已连接到云端节点");
      } else {
        toast.warning("已保存地址，但暂未检测到在线服务");
      }
    } catch (err) {
      toast.error(formatError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin() {
    if (!loginEmail.trim() || !loginPassword) {
      toast.warning("请输入邮箱与主密码");
      throw new Error("missing credentials");
    }
    setLoading(true);
    try {
      const state = await Service.login({
        email: loginEmail.trim(),
        masterPassword: loginPassword,
      });
      setLoginPassword("");
      onAuthenticated(state);
    } catch (err) {
      toast.error(formatError(err));
      throw err;
    } finally {
      setLoading(false);
    }
  }

  async function regenerateMnemonic() {
    setLoading(true);
    try {
      const preview = await Service.generateMnemonic();
      setMnemonicPhrase(preview.phrase);
      setMnemonicWords(preview.words);
      setSavedAck(false);
      const i1 = Math.floor(Math.random() * 6);
      const i2 = 6 + Math.floor(Math.random() * 6);
      setCheckIndices([i1, i2]);
      setCheckFirst("");
      setCheckSecond("");
    } catch (err) {
      toast.error(formatError(err));
      throw err;
    } finally {
      setLoading(false);
    }
  }

  async function startRegisterStep1() {
    if (!regEmail.trim() || !regEmail.includes("@")) {
      toast.warning("请输入有效的邮箱地址");
      throw new Error("invalid email");
    }
    if (regPassword.length < 8) {
      toast.warning("主密码长度至少 8 位");
      throw new Error("short password");
    }
    if (regPassword !== regConfirm) {
      toast.warning("两次输入的主密码不一致");
      throw new Error("password mismatch");
    }
    await regenerateMnemonic();
    setRegisterStep(1);
  }

  async function copyMnemonicNow() {
    const ok = await copySecret(mnemonicPhrase, "12 词助记词", 30);
    if (ok) {
      setCopiedMnemonic(true);
      setTimeout(() => setCopiedMnemonic(false), 1800);
    }
  }

  async function downloadRecoveryCard() {
    setExportingCard(true);
    try {
      const content = [
        "Dial Recovery Kit (BIP-39 12-Word Key)",
        "==========================================",
        `Account:   ${regEmail.trim()}`,
        `Created:   ${new Date().toISOString()}`,
        "",
        mnemonicWords
          .map((w, idx) => `${String(idx + 1).padStart(2, "0")}. ${w}`)
          .join("\n"),
        "",
        "Keep this key offline. Your vault uses zero-knowledge encryption;",
        "these 12 words are the sole key to recover your DEK if you forget your master password.",
      ].join("\n");

      const path = await saveTextFile({
        content,
        defaultName: `dial-recovery-kit-${regEmail.split("@")[0] || "vault"}.txt`,
        filterName: "文本文件",
        extensions: ["txt"],
        mimeType: "text/plain;charset=utf-8",
      });
      if (path) {
        toast.success("已保存应急恢复文件", { description: path });
      }
    } catch (err) {
      toast.error(formatError(err));
    } finally {
      setExportingCard(false);
    }
  }

  function proceedToMnemonicVerify() {
    if (!savedAck) {
      toast.warning("请先确认已离线保存好 12 词恢复钥匙");
      return;
    }
    setRegisterStep(2);
  }

  async function completeRegister() {
    const [i1, i2] = checkIndices;
    const expected1 = (mnemonicWords[i1] || "").toLowerCase();
    const expected2 = (mnemonicWords[i2] || "").toLowerCase();
    if (
      checkFirst.trim().toLowerCase() !== expected1 ||
      checkSecond.trim().toLowerCase() !== expected2
    ) {
      toast.error("抽查助记词不匹配，请核对抄写顺序");
      throw new Error("mnemonic check mismatch");
    }

    setLoading(true);
    try {
      const state = await Service.register({
        email: regEmail.trim(),
        masterPassword: regPassword,
        mnemonic: mnemonicPhrase,
      });
      setRegPassword("");
      setRegConfirm("");
      setMnemonicPhrase("");
      setMnemonicWords([]);
      setRegisterStep(0);
      toast.success("保险库已创建并完成零知识初始化");
      onAuthenticated(state);
    } catch (err) {
      toast.error(formatError(err));
      throw err;
    } finally {
      setLoading(false);
    }
  }

  async function handleRecover() {
    if (!recoverEmail.trim() || recoverWordCount !== 12) {
      toast.warning("请输入邮箱与完整的 12 个英文单词");
      throw new Error("invalid recover inputs");
    }
    if (recoverNewPw.length < 8) {
      toast.warning("新主密码长度至少 8 位");
      throw new Error("short password");
    }
    if (recoverNewPw !== recoverConfirmPw) {
      toast.warning("两次输入的新主密码不一致");
      throw new Error("password mismatch");
    }

    setLoading(true);
    try {
      const state = await Service.recover({
        email: recoverEmail.trim(),
        mnemonic: recoverMnemonic.trim(),
        newMasterPassword: recoverNewPw,
      });
      setRecoverMnemonic("");
      setRecoverNewPw("");
      setRecoverConfirmPw("");
      toast.success("已用助记词还原数据密钥并更新主密码");
      onAuthenticated(state);
    } catch (err) {
      toast.error(formatError(err));
      throw err;
    } finally {
      setLoading(false);
    }
  }

  const heading = (() => {
    if (activeTab === "login") {
      return {
        title: "解锁保险库",
        desc: "输入主密码以访问你的凭据",
      };
    }
    if (activeTab === "recover") {
      return {
        title: "助记词恢复",
        desc: "用 12 词助记词重设主密码",
      };
    }
    if (registerStep === 0) {
      return {
        title: "创建保险库",
        desc: "主密码在本地派生密钥，无法找回",
      };
    }
    if (registerStep === 1) {
      return {
        title: "备份助记词",
        desc: "离线抄写并妥善保管这 12 个单词",
      };
    }
    return {
      title: "确认备份",
      desc: "输入指定位置的单词以完成验证",
    };
  })();

  return (
    <div className="app-drag relative flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground select-none">
      <header className="app-drag flex h-[max(46px,var(--mygo-titlebar-height,42px))] shrink-0 items-center justify-end pr-3.5">
        <div className="flex items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="app-no-drag text-muted-foreground"
                aria-label={darkMode ? "切换到浅色模式" : "切换到深色模式"}
                onClick={() => onDarkModeChange(!darkMode)}
              >
                {darkMode ? (
                  <SunIcon className="size-4" />
                ) : (
                  <MoonIcon className="size-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {darkMode ? "切换到浅色模式" : "切换到深色模式"}
            </TooltipContent>
          </Tooltip>
          <WindowControls />
        </div>
      </header>

      <main className="app-no-drag flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-5 pt-[7vh] pb-10 max-[680px]:pt-2">
        <section className="w-full max-w-[420px] shrink-0 rounded-2xl border border-black/[0.07] bg-card px-7 pt-6 pb-5 text-card-foreground shadow-[0_12px_32px_-16px_rgba(0,0,0,0.12)] dark:border-white/[0.08] dark:shadow-[0_20px_48px_-20px_rgba(0,0,0,0.55)]">
          <div className="mb-5 flex items-center gap-2.5">
            <BrandLogo size={24} radius={6} shadow={false} />
            <span className="text-[14px] font-semibold tracking-tight">Dial</span>
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as AuthTab)}
            className="gap-0"
          >
            <TabsList
              className="grid h-9 w-full grid-cols-3"
              aria-label="身份验证模式"
            >
              <TabsTrigger value="login" className="text-xs">
                解锁
              </TabsTrigger>
              <TabsTrigger value="register" className="text-xs">
                创建保险库
              </TabsTrigger>
              <TabsTrigger value="recover" className="text-xs">
                助记词恢复
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="mt-5">
            <h2 className="text-[18px] font-semibold leading-6 tracking-tight">
              {heading.title}
            </h2>
            <p className="mt-1 truncate text-xs leading-4 text-muted-foreground">
              {heading.desc}
            </p>
          </div>

          {activeTab === "register" && (
            <div
              className="mt-4 flex items-center"
              aria-label="创建步骤"
            >
              {["设置密码", "备份助记词", "校验抄写"].map((label, idx) => {
                const current = registerStep === idx;
                const done = registerStep > idx;
                return (
                  <div
                    key={label}
                    className={cn("flex items-center", idx < 2 && "flex-1")}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "flex size-5 items-center justify-center rounded-full text-[10.5px] font-medium transition-colors",
                          current && "bg-foreground text-background",
                          done && "bg-foreground/12 text-foreground",
                          !current &&
                            !done &&
                            "border border-border text-muted-foreground",
                        )}
                      >
                        {done ? (
                          <CheckIcon className="size-3 stroke-[2.5]" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <span
                        className={cn(
                          "text-xs whitespace-nowrap",
                          current
                            ? "font-medium text-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {label}
                      </span>
                    </div>
                    {idx < 2 && (
                      <div
                        className={cn(
                          "mx-2.5 h-px flex-1",
                          done ? "bg-foreground/30" : "bg-border",
                        )}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-5">
            {activeTab === "login" && (
              <form
                onSubmit={(e) => e.preventDefault()}
                noValidate
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="login-email">邮箱</Label>
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@example.com"
                    className="h-10 text-[13.5px]"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="login-pw">主密码</Label>
                  <PasswordInput
                    id="login-pw"
                    inputSize="lg"
                    autoComplete="current-password"
                    placeholder="输入主密码"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                  />
                </div>
                <GlassActionButton
                  type="submit"
                  size="md"
                  onAction={handleLogin}
                  pendingLabel="正在解锁"
                  successLabel="已解锁"
                  errorLabel="解锁失败 · 点击重试"
                  className="mt-1 w-full"
                >
                  解锁
                </GlassActionButton>
              </form>
            )}

            {activeTab === "register" && registerStep === 0 && (
              <form
                onSubmit={(e) => e.preventDefault()}
                noValidate
                className="space-y-3.5"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="reg-email">邮箱</Label>
                  <Input
                    id="reg-email"
                    type="email"
                    placeholder="name@example.com"
                    className="h-10 text-[13.5px]"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reg-pw">主密码</Label>
                  <PasswordInput
                    id="reg-pw"
                    inputSize="lg"
                    placeholder="至少 8 位"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                  />
                  <StrengthBars password={regPassword} className="pt-0.5" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reg-confirm">确认主密码</Label>
                  <PasswordInput
                    id="reg-confirm"
                    inputSize="lg"
                    placeholder="再次输入主密码"
                    value={regConfirm}
                    onChange={(e) => setRegConfirm(e.target.value)}
                  />
                </div>
                <GlassActionButton
                  type="submit"
                  size="md"
                  onAction={startRegisterStep1}
                  pendingLabel="正在生成"
                  successLabel="已生成"
                  errorLabel="生成失败 · 点击重试"
                  className="mt-1 w-full"
                >
                  生成恢复钥匙
                </GlassActionButton>
              </form>
            )}

            {activeTab === "register" && registerStep === 1 && (
              <div>
                <div className="grid grid-cols-3 gap-2">
                  {mnemonicWords.map((word, idx) => (
                    <div
                      key={`${word}-${idx}`}
                      className="flex items-baseline gap-1.5 rounded-md bg-muted px-2.5 py-1.5"
                    >
                      <span className="w-3.5 shrink-0 text-[10.5px] tabular-nums text-muted-foreground">
                        {idx + 1}
                      </span>
                      <span className="truncate font-mono text-[13px] font-medium text-foreground">
                        {word}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void copyMnemonicNow()}
                    >
                      {copiedMnemonic ? (
                        <CheckIcon className="size-3.5" />
                      ) : (
                        <CopyIcon className="size-3.5" />
                      )}
                      {copiedMnemonic ? "已复制" : "复制"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={exportingCard}
                      onClick={() => void downloadRecoveryCard()}
                    >
                      {exportingCard ? (
                        <Loader2Icon className="size-3.5 animate-spin" />
                      ) : (
                        <DownloadIcon className="size-3.5" />
                      )}
                      导出恢复卡
                    </Button>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={loading}
                    onClick={() => void regenerateMnemonic().catch(() => {})}
                  >
                    <RefreshCwIcon
                      className={cn("size-3.5", loading && "animate-spin")}
                    />
                    换一组
                  </Button>
                </div>

                <label
                  htmlFor="mnemonic-ack"
                  className="mt-3.5 flex cursor-pointer items-center gap-2.5"
                >
                  <Checkbox
                    id="mnemonic-ack"
                    checked={savedAck}
                    onCheckedChange={(c) => setSavedAck(c === true)}
                  />
                  <span className="text-xs leading-relaxed text-muted-foreground">
                    我已离线备份助记词，理解它无法找回
                  </span>
                </label>

                <div className="mt-4 flex items-center gap-2.5">
                  <GlassButton
                    type="button"
                    size="md"
                    icon={<ArrowLeftIcon />}
                    iconPosition="start"
                    disabled={loading}
                    onClick={() => setRegisterStep(0)}
                  >
                    上一步
                  </GlassButton>
                  <GlassButton
                    type="button"
                    size="md"
                    icon={<ArrowRightIcon />}
                    iconPosition="end"
                    className="flex-1"
                    onClick={proceedToMnemonicVerify}
                  >
                    下一步
                  </GlassButton>
                </div>
              </div>
            )}

            {activeTab === "register" && registerStep === 2 && (
              <form
                onSubmit={(e) => e.preventDefault()}
                noValidate
                className="space-y-4"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="check-first" className="gap-1">
                      第
                      <span className="font-num font-semibold text-foreground">
                        {checkIndices[0] + 1}
                      </span>
                      个单词
                    </Label>
                    <Input
                      id="check-first"
                      autoFocus
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      placeholder="英文单词"
                      className="h-10 font-mono text-[13.5px]"
                      value={checkFirst}
                      onChange={(e) => setCheckFirst(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="check-second" className="gap-1">
                      第
                      <span className="font-num font-semibold text-foreground">
                        {checkIndices[1] + 1}
                      </span>
                      个单词
                    </Label>
                    <Input
                      id="check-second"
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      placeholder="英文单词"
                      className="h-10 font-mono text-[13.5px]"
                      value={checkSecond}
                      onChange={(e) => setCheckSecond(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2.5 pt-1">
                  <GlassButton
                    type="button"
                    size="md"
                    icon={<ArrowLeftIcon />}
                    iconPosition="start"
                    disabled={loading}
                    onClick={() => setRegisterStep(1)}
                  >
                    上一步
                  </GlassButton>
                  <GlassActionButton
                    type="submit"
                    size="md"
                    onAction={completeRegister}
                    pendingLabel="正在创建"
                    successLabel="已创建"
                    errorLabel="创建失败 · 点击重试"
                    className="flex-1"
                  >
                    创建保险库
                  </GlassActionButton>
                </div>
              </form>
            )}

            {activeTab === "recover" && (
              <form
                onSubmit={(e) => e.preventDefault()}
                noValidate
                className="space-y-3.5"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="rec-email">邮箱</Label>
                  <Input
                    id="rec-email"
                    type="email"
                    placeholder="name@example.com"
                    className="h-10 text-[13.5px]"
                    value={recoverEmail}
                    onChange={(e) => setRecoverEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="rec-mnemonic">12 词助记词</Label>
                    <span
                      className={cn(
                        "text-[11px] tabular-nums",
                        recoverWordCount === 12
                          ? "font-medium text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {recoverWordCount} / 12
                    </span>
                  </div>
                  <Textarea
                    id="rec-mnemonic"
                    rows={2}
                    spellCheck={false}
                    autoCapitalize="off"
                    placeholder="输入 12 个英文单词，用空格分隔"
                    className="h-[64px] field-sizing-fixed resize-none font-mono text-[12.5px] leading-relaxed"
                    value={recoverMnemonic}
                    onChange={(e) => setRecoverMnemonic(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="rec-new">新主密码</Label>
                    <PasswordInput
                      id="rec-new"
                      inputSize="lg"
                      placeholder="至少 8 位"
                      value={recoverNewPw}
                      onChange={(e) => setRecoverNewPw(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="rec-confirm">确认密码</Label>
                    <PasswordInput
                      id="rec-confirm"
                      inputSize="lg"
                      placeholder="再次输入"
                      value={recoverConfirmPw}
                      onChange={(e) => setRecoverConfirmPw(e.target.value)}
                    />
                  </div>
                </div>
                <StrengthBars password={recoverNewPw} />
                <GlassActionButton
                  type="submit"
                  size="md"
                  onAction={handleRecover}
                  pendingLabel="正在恢复"
                  successLabel="已恢复"
                  errorLabel="恢复失败 · 点击重试"
                  className="mt-1 w-full"
                >
                  恢复并解锁
                </GlassActionButton>
              </form>
            )}
          </div>

          <div className="mt-6 flex items-center border-t border-border pt-3">
            <Popover open={nodePopoverOpen} onOpenChange={setNodePopoverOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="-ml-2 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left transition-colors hover:bg-accent"
                  title="同步服务器地址"
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      vaultState.backendOnline
                        ? "bg-[var(--success)]"
                        : "bg-[var(--warning)]",
                    )}
                  />
                  <span className="max-w-[200px] truncate text-xs text-foreground/80">
                    {serverHostLabel}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {vaultState.backendOnline ? "在线" : "离线"}
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" sideOffset={8} className="w-72 p-3.5">
                <form onSubmit={(e) => void saveServerUrl(e)} className="space-y-3">
                  <div className="text-xs font-medium">同步服务器地址</div>
                  <Input
                    value={serverUrlDraft}
                    onChange={(e) => setServerUrlDraft(e.target.value)}
                    placeholder="http://127.0.0.1:8787"
                    className="font-mono text-xs"
                  />
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={loading}>
                      {loading && (
                        <Loader2Icon className="size-3.5 animate-spin" />
                      )}
                      保存
                    </Button>
                  </div>
                </form>
              </PopoverContent>
            </Popover>
          </div>
        </section>
      </main>
    </div>
  );
}
