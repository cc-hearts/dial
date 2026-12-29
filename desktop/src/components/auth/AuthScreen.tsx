import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  KeyRoundIcon,
  Loader2Icon,
  LockIcon,
  MailIcon,
  MoonIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SunIcon,
} from "lucide-react";

import { Service, type VaultState } from "@/mygo";
import { copySecret, formatError } from "@/utils/clipboard";
import { saveTextFile } from "@/utils/saveFile";
import { BrandLogo } from "@/components/BrandLogo";
import { WindowControls } from "@/components/WindowControls";
import { AuthShader } from "@/components/auth/AuthShader";
import { PasswordInput } from "@/components/PasswordInput";
import { StrengthBars } from "@/components/StrengthBars";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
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

  const isWideCard =
    (activeTab === "register" && registerStep === 1) || activeTab === "recover";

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

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      toast.warning("请输入邮箱与主密码");
      return;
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
    } finally {
      setLoading(false);
    }
  }

  async function startRegisterStep1(e: FormEvent) {
    e.preventDefault();
    if (!regEmail.trim() || !regEmail.includes("@")) {
      toast.warning("请输入有效的邮箱地址");
      return;
    }
    if (regPassword.length < 8) {
      toast.warning("主密码长度至少 8 位");
      return;
    }
    if (regPassword !== regConfirm) {
      toast.warning("两次输入的主密码不一致");
      return;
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

  async function completeRegister(e: FormEvent) {
    e.preventDefault();
    const [i1, i2] = checkIndices;
    const expected1 = (mnemonicWords[i1] || "").toLowerCase();
    const expected2 = (mnemonicWords[i2] || "").toLowerCase();
    if (
      checkFirst.trim().toLowerCase() !== expected1 ||
      checkSecond.trim().toLowerCase() !== expected2
    ) {
      toast.error("抽查助记词不匹配，请核对抄写顺序");
      return;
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
    } finally {
      setLoading(false);
    }
  }

  async function handleRecover(e: FormEvent) {
    e.preventDefault();
    if (!recoverEmail.trim() || recoverWordCount !== 12) {
      toast.warning("请输入邮箱与完整的 12 个英文单词");
      return;
    }
    if (recoverNewPw.length < 8) {
      toast.warning("新主密码长度至少 8 位");
      return;
    }
    if (recoverNewPw !== recoverConfirmPw) {
      toast.warning("两次输入的新主密码不一致");
      return;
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
    } finally {
      setLoading(false);
    }
  }

  const heading = (() => {
    if (activeTab === "login") {
      return {
        title: "解锁你的保险库",
        desc: "输入主密码以在本地解封数据密钥，开始安全会话",
      };
    }
    if (activeTab === "recover") {
      return {
        title: "通过助记词恢复",
        desc: "本地解封原数据密钥并重设主密码，云端密文无需重加密",
      };
    }
    if (registerStep === 0) {
      return {
        title: "创建新保险库",
        desc: "主密码用于派生加密密钥，我们无法替你找回",
      };
    }
    if (registerStep === 1) {
      return {
        title: "备份十二词恢复钥匙",
        desc: "忘记主密码时，它是解封云端密文的唯一凭据",
      };
    }
    return {
      title: "校验恢复钥匙抄写",
      desc: "请准确输入指定序号的英文单词以确认已妥善备份",
    };
  })();

  return (
    <div className="app-drag relative flex h-screen w-screen flex-col overflow-hidden bg-[#eae9e5] text-foreground select-none dark:bg-[#131315]">
      {/* Window chrome */}
      <header className="app-drag flex h-[max(46px,var(--mygo-titlebar-height,42px))] shrink-0 items-center justify-between pr-3">
        <div
          className="font-num text-[10.5px] tracking-[0.16em] text-muted-foreground/75 uppercase"
          style={{
            paddingLeft:
              "max(18px, calc(var(--mygo-titlebar-inset-left, 0px) + 6px))",
          }}
        >
          DIAL · ZERO-KNOWLEDGE VAULT
        </div>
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

      {/* Stage */}
      <main className="app-no-drag relative z-10 flex min-h-0 flex-1 items-center justify-center px-7 pb-7 pt-2">
        <div
          className={cn(
            "grid w-full max-h-full overflow-hidden rounded-[18px] border border-black/[0.08] bg-card text-card-foreground shadow-[0_20px_44px_-24px_rgba(18,18,24,0.24),0_2px_6px_rgba(18,18,24,0.04)] transition-[max-width] duration-300 dark:border-white/[0.08] dark:shadow-[0_24px_56px_-20px_rgba(0,0,0,0.6)]",
            isWideCard
              ? "max-w-[960px] grid-cols-[320px_minmax(0,1fr)]"
              : "max-w-[880px] grid-cols-[340px_minmax(0,1fr)]",
          )}
          style={{
            minHeight: `min(${isWideCard ? 540 : 520}px, calc(100vh - 104px))`,
          }}
        >
          {/* Brand panel */}
          <aside
            className="relative flex flex-col justify-between overflow-hidden p-8 text-white"
            style={{ background: "#202232" }}
          >
            <div
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
            >
              <AuthShader variant="brand" darkMode={darkMode} />
            </div>

            <div className="relative z-10">
              <div className="flex items-center gap-3">
                <div className="flex size-12 items-center justify-center rounded-[13px] bg-white shadow-[0_6px_20px_-4px_rgba(20,15,60,0.35)]">
                  <BrandLogo size={32} radius={8} shadow={false} />
                </div>
                <div>
                  <div className="text-[20px] font-bold leading-tight tracking-tight">
                    Dial
                  </div>
                  <div className="font-num text-[9.5px] tracking-[0.14em] text-white/75">
                    PASSWORD &amp; 2FA VAULT
                  </div>
                </div>
              </div>

              <div className="mt-11">
                <h1 className="text-[25px] font-semibold leading-[1.32] tracking-tight">
                  你的密码与动态码，
                  <br />
                  只掌握在你手中。
                </h1>
                <p className="mt-3.5 text-[12.5px] leading-relaxed text-white/80">
                  基于零知识架构设计，所有密钥均在本地派生，云端只保存无法解读的密文。
                </p>
              </div>

              <ul className="mt-9 space-y-4">
                {[
                  {
                    icon: <LockIcon className="size-4" />,
                    title: "Argon2id 内存硬化派生",
                    sub: "主密码与派生密钥永不离开设备",
                  },
                  {
                    icon: <ShieldCheckIcon className="size-4" />,
                    title: "AES-256-GCM 密文同步",
                    sub: "离线缓存可解锁，密文安全上云",
                  },
                  {
                    icon: <KeyRoundIcon className="size-4" />,
                    title: "BIP-39 十二词恢复钥匙",
                    sub: "忘记主密码也能找回数据密钥",
                  },
                ].map((f) => (
                  <li key={f.title} className="flex items-start gap-3">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06]">
                      {f.icon}
                    </span>
                    <div>
                      <div className="text-[12.5px] font-medium leading-snug">
                        {f.title}
                      </div>
                      <div className="feature-sub mt-0.5 text-[11.5px] text-white/70">
                        {f.sub}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="brand-badge relative z-10 mt-8">
              <div className="font-num inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-[10px] tracking-tight text-white/85">
                <span className="size-1.5 rounded-full bg-emerald-400" />
                Argon2id · HKDF-SHA256 · AES-256-GCM
              </div>
            </div>
          </aside>

          {/* Form panel */}
          <section className="relative flex min-w-0 min-h-0 flex-col overflow-hidden border-l border-black/[0.06] bg-[#f4f3f0] dark:border-white/[0.07] dark:bg-[#1f1f23]">
            <div
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
            >
              <AuthShader variant="surface" darkMode={darkMode} />
            </div>
            <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto px-8 py-6">
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as AuthTab)}
              className="shrink-0 gap-0"
            >
              <TabsList
                className="grid h-10 w-full grid-cols-3 rounded-lg bg-[#e6e5e0] p-1 dark:bg-[#2a2a2f]"
                aria-label="身份验证模式"
              >
                <TabsTrigger
                  value="login"
                  className="rounded-md text-[13px] data-[state=active]:bg-white dark:data-[state=active]:bg-[#2d2d33]"
                >
                  解锁
                </TabsTrigger>
                <TabsTrigger
                  value="register"
                  className="rounded-md text-[13px] data-[state=active]:bg-white dark:data-[state=active]:bg-[#2d2d33]"
                >
                  创建保险库
                </TabsTrigger>
                <TabsTrigger
                  value="recover"
                  className="rounded-md text-[13px] data-[state=active]:bg-white dark:data-[state=active]:bg-[#2d2d33]"
                >
                  助记词恢复
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="mt-5 shrink-0" key={`${activeTab}-${registerStep}`}>
              <h2 className="text-[21px] font-semibold tracking-tight">
                {heading.title}
              </h2>
              <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">
                {heading.desc}
              </p>
            </div>

            {activeTab === "register" && (
              <div
                className="mt-4 flex shrink-0 items-center gap-2"
                aria-label="创建步骤"
              >
                {["设置主密码", "备份助记词", "校验抄写"].map((label, idx) => {
                  const current = registerStep === idx;
                  const done = registerStep > idx;
                  return (
                    <div
                      key={label}
                      className={cn(
                        "flex items-center",
                        idx < 2 && "flex-1",
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "flex size-6 items-center justify-center rounded-full text-[11px] font-semibold transition-colors",
                            current &&
                              "bg-primary text-primary-foreground shadow-xs",
                            done && "bg-brand text-white",
                            !current &&
                              !done &&
                              "border bg-white text-muted-foreground dark:bg-[#28282c]",
                          )}
                        >
                          {done ? (
                            <CheckIcon className="size-3.5 stroke-[2.5]" />
                          ) : (
                            idx + 1
                          )}
                        </span>
                        <span
                          className={cn(
                            "text-xs whitespace-nowrap",
                            current
                              ? "font-semibold text-foreground"
                              : "text-muted-foreground",
                          )}
                        >
                          {label}
                        </span>
                      </div>
                      {idx < 2 && (
                        <div
                          className={cn(
                            "mx-3 h-px flex-1",
                            done ? "bg-brand/50" : "bg-border",
                          )}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-5 flex-1">
              {activeTab === "login" && (
                <form
                  onSubmit={(e) => void handleLogin(e)}
                  className="space-y-4"
                >
                  <div className="space-y-2">
                    <Label htmlFor="login-email">邮箱账号</Label>
                    <div className="relative flex items-center">
                      <MailIcon className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
                      <Input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        placeholder="name@example.com"
                        className="h-10 bg-white pl-9 text-[13.5px] dark:bg-[#28282c]"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="login-pw">主密码</Label>
                    <PasswordInput
                      id="login-pw"
                      inputSize="lg"
                      className="[&_input]:bg-white dark:[&_input]:bg-[#28282c]"
                      leadingIcon={<LockIcon />}
                      autoComplete="current-password"
                      placeholder="输入你的专属主密码"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                    />
                  </div>
                  <Button
                    type="submit"
                    size="lg"
                    className="mt-2 h-11 w-full rounded-lg text-[13.5px] font-medium"
                    disabled={loading}
                  >
                    {loading ? (
                      <Loader2Icon className="size-4 animate-spin" />
                    ) : null}
                    解锁进入
                    {!loading && <ArrowRightIcon className="size-4 opacity-80" />}
                  </Button>
                </form>
              )}

              {activeTab === "register" && registerStep === 0 && (
                <form
                  onSubmit={(e) => void startRegisterStep1(e)}
                  className="space-y-3.5"
                >
                  <div className="space-y-2">
                    <Label htmlFor="reg-email">邮箱账号</Label>
                    <div className="relative flex items-center">
                      <MailIcon className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
                      <Input
                        id="reg-email"
                        type="email"
                        placeholder="name@example.com"
                        className="h-10 bg-white pl-9 text-[13.5px] dark:bg-[#28282c]"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reg-pw">主密码（至少 8 位）</Label>
                    <PasswordInput
                      id="reg-pw"
                      inputSize="lg"
                      className="[&_input]:bg-white dark:[&_input]:bg-[#28282c]"
                      leadingIcon={<LockIcon />}
                      placeholder="请设置高强度主密码"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                    />
                    <StrengthBars
                      password={regPassword}
                      className="pt-0.5 [&_.bg-muted]:bg-black/10 dark:[&_.bg-muted]:bg-white/15"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reg-confirm">确认主密码</Label>
                    <PasswordInput
                      id="reg-confirm"
                      inputSize="lg"
                      className="[&_input]:bg-white dark:[&_input]:bg-[#28282c]"
                      leadingIcon={<LockIcon />}
                      placeholder="再次输入主密码"
                      value={regConfirm}
                      onChange={(e) => setRegConfirm(e.target.value)}
                    />
                  </div>
                  <Button
                    type="submit"
                    size="lg"
                    className="mt-2 h-11 w-full rounded-lg text-[13.5px]"
                    disabled={loading}
                  >
                    {loading && (
                      <Loader2Icon className="size-4 animate-spin" />
                    )}
                    生成恢复钥匙
                    {!loading && <ArrowRightIcon className="size-4 opacity-80" />}
                  </Button>
                </form>
              )}

              {activeTab === "register" && registerStep === 1 && (
                <div className="space-y-3">
                  <div className="rounded-xl border bg-[#ebeae5] p-3 dark:bg-[#26262b]">
                    <div className="grid grid-cols-3 gap-2">
                      {mnemonicWords.map((word, idx) => (
                        <div
                          key={`${word}-${idx}`}
                          className="flex items-center gap-2 rounded-lg border bg-background px-2.5 py-[7px] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                        >
                          <span className="font-num w-5 text-right text-[10.5px] text-muted-foreground/80">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <span className="font-mono text-[13px] font-semibold tracking-tight text-foreground">
                            {word}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="bg-background"
                          onClick={() => void copyMnemonicNow()}
                        >
                          {copiedMnemonic ? (
                            <CheckIcon className="size-3.5 text-[var(--success)]" />
                          ) : (
                            <CopyIcon className="size-3.5" />
                          )}
                          {copiedMnemonic ? "已复制" : "复制"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="bg-background"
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
                        onClick={() => void regenerateMnemonic()}
                      >
                        <RefreshCwIcon
                          className={cn(
                            "size-3.5",
                            loading && "animate-spin",
                          )}
                        />
                        换一组
                      </Button>
                    </div>
                  </div>

                  <label
                    htmlFor="mnemonic-ack"
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg border bg-background px-3 py-2"
                  >
                    <Checkbox
                      id="mnemonic-ack"
                      checked={savedAck}
                      onCheckedChange={(c) => setSavedAck(c === true)}
                    />
                    <span className="text-xs leading-relaxed text-muted-foreground">
                      我已将 12 词恢复钥匙离线抄写或保存到安全位置，理解它无法由 Dial 找回。
                    </span>
                  </label>

                  <div className="flex items-center gap-2.5 pt-0.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      className="h-10"
                      onClick={() => setRegisterStep(0)}
                    >
                      <ArrowLeftIcon className="size-4" />
                      上一步
                    </Button>
                    <Button
                      type="button"
                      size="lg"
                      className="h-10 flex-1"
                      onClick={proceedToMnemonicVerify}
                    >
                      下一步：校验抄写
                      <ArrowRightIcon className="size-4" />
                    </Button>
                  </div>
                </div>
              )}

              {activeTab === "register" && registerStep === 2 && (
                <form
                  onSubmit={(e) => void completeRegister(e)}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-2 gap-3.5">
                    <div className="space-y-2">
                      <Label htmlFor="check-first" className="gap-1.5">
                        第
                        <Badge
                          variant="brand"
                          className="font-num rounded-md px-1.5 text-xs"
                        >
                          {checkIndices[0] + 1}
                        </Badge>
                        个单词
                      </Label>
                      <Input
                        id="check-first"
                        autoFocus
                        autoComplete="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        placeholder="英文单词"
                        className="font-mono h-10 bg-white text-sm dark:bg-[#28282c]"
                        value={checkFirst}
                        onChange={(e) => setCheckFirst(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="check-second" className="gap-1.5">
                        第
                        <Badge
                          variant="brand"
                          className="font-num rounded-md px-1.5 text-xs"
                        >
                          {checkIndices[1] + 1}
                        </Badge>
                        个单词
                      </Label>
                      <Input
                        id="check-second"
                        autoComplete="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        placeholder="英文单词"
                        className="font-mono h-10 bg-white text-sm dark:bg-[#28282c]"
                        value={checkSecond}
                        onChange={(e) => setCheckSecond(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      className="h-10"
                      onClick={() => setRegisterStep(1)}
                    >
                      <ArrowLeftIcon className="size-4" />
                      返回查看
                    </Button>
                    <Button
                      type="submit"
                      size="lg"
                      className="h-10 flex-1"
                      disabled={loading}
                    >
                      {loading && (
                        <Loader2Icon className="size-4 animate-spin" />
                      )}
                      确认并创建保险库
                      {!loading && <CheckIcon className="size-4" />}
                    </Button>
                  </div>
                </form>
              )}

              {activeTab === "recover" && (
                <form
                  onSubmit={(e) => void handleRecover(e)}
                  className="space-y-3.5"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="rec-email">邮箱账号</Label>
                    <Input
                      id="rec-email"
                      type="email"
                      placeholder="name@example.com"
                      className="h-10 bg-white dark:bg-[#28282c]"
                      value={recoverEmail}
                      onChange={(e) => setRecoverEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="rec-mnemonic">12 词 BIP-39 助记词</Label>
                      <span
                        className={cn(
                          "font-num rounded-md px-2 py-0.5 text-[11px] font-medium",
                          recoverWordCount === 12
                            ? "bg-[var(--success-soft)] text-[var(--success)]"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {recoverWordCount} / 12
                      </span>
                    </div>
                    <Textarea
                      id="rec-mnemonic"
                      rows={3}
                      spellCheck={false}
                      autoCapitalize="off"
                      placeholder="用空格分隔输入 12 个英文单词"
                      className="font-mono field-sizing-fixed resize-none bg-white text-[12.5px] leading-relaxed dark:bg-[#28282c]"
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
                        className="[&_input]:bg-white dark:[&_input]:bg-[#28282c]"
                        placeholder="至少 8 位"
                        value={recoverNewPw}
                        onChange={(e) => setRecoverNewPw(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="rec-confirm">确认新密码</Label>
                      <PasswordInput
                        id="rec-confirm"
                        inputSize="lg"
                        className="[&_input]:bg-white dark:[&_input]:bg-[#28282c]"
                        placeholder="再次输入"
                        value={recoverConfirmPw}
                        onChange={(e) => setRecoverConfirmPw(e.target.value)}
                      />
                    </div>
                  </div>
                  {recoverNewPw && (
                    <StrengthBars
                      password={recoverNewPw}
                      className="[&_.bg-muted]:bg-black/10 dark:[&_.bg-muted]:bg-white/15"
                    />
                  )}
                  <Button
                    type="submit"
                    size="lg"
                    className="h-10 w-full"
                    disabled={loading}
                  >
                    {loading && (
                      <Loader2Icon className="size-4 animate-spin" />
                    )}
                    恢复密钥并解锁
                    {!loading && <ArrowRightIcon className="size-4 opacity-80" />}
                  </Button>
                </form>
              )}
            </div>

            {/* Node footer */}
            <div className="mt-5 flex shrink-0 items-center justify-between gap-3 border-t border-border/80 pt-3.5">
              <Popover open={nodePopoverOpen} onOpenChange={setNodePopoverOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="group flex items-center gap-2 rounded-lg px-2 py-1.5 -ml-2 text-left transition-colors hover:bg-accent cursor-pointer"
                    title="同步服务器地址"
                  >
                    <span
                      className={cn(
                        "size-2 rounded-full",
                        vaultState.backendOnline
                          ? "bg-[var(--success)] shadow-[0_0_0_3px_var(--success-soft)]"
                          : "bg-[var(--warning)] shadow-[0_0_0_3px_var(--warning-soft)]",
                      )}
                    />
                    <span className="font-num max-w-[180px] truncate text-xs font-medium text-foreground/85">
                      {serverHostLabel}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {vaultState.backendOnline ? "在线" : "离线"}
                    </span>
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" sideOffset={8} className="w-80 p-4">
                  <form onSubmit={(e) => void saveServerUrl(e)} className="space-y-3">
                    <div>
                      <div className="text-sm font-semibold">同步服务器地址</div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        支持本地 Go 服务或 Vercel Serverless 部署地址
                      </p>
                    </div>
                    <Input
                      value={serverUrlDraft}
                      onChange={(e) => setServerUrlDraft(e.target.value)}
                      placeholder="https://your-api.vercel.app"
                      className="font-mono text-xs"
                    />
                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        size="sm"
                        disabled={loading}
                      >
                        {loading && (
                          <Loader2Icon className="size-3.5 animate-spin" />
                        )}
                        保存并检测
                      </Button>
                    </div>
                  </form>
                </PopoverContent>
              </Popover>
              <span className="flex items-center gap-1 text-[11px] text-muted-foreground/85">
                <ShieldCheckIcon className="size-3.5" />
                本地端到端加密
              </span>
            </div>
            </div>
          </section>
        </div>
      </main>

      <style>{`
        @media (max-height: 660px) {
          .feature-sub, .brand-badge { display: none !important; }
        }
      `}</style>
    </div>
  );
}
