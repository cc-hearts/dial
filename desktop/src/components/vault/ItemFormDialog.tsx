import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  CheckIcon,
  HashIcon,
  KeyRoundIcon,
  Loader2Icon,
  LockIcon,
  PlusIcon,
  QrCodeIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  StarIcon,
  TagsIcon,
} from "lucide-react";

import { Service, type PasswordOptions, type VaultItemView } from "@/mygo";
import { formatError } from "@/utils/clipboard";
import { evaluatePasswordStrength } from "@/lib/strength";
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
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ItemFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingItem: VaultItemView | null;
  onSaved: (item: VaultItemView) => void;
}

interface FormState {
  id: string;
  title: string;
  url: string;
  username: string;
  password: string;
  totpSecret: string;
  totpDigits: number;
  totpPeriod: number;
  totpAlgorithm: string;
  notes: string;
  tagsText: string;
  favorite: boolean;
}

const DEFAULT_GEN: PasswordOptions = {
  length: 20,
  upper: true,
  lower: true,
  digits: true,
  symbols: true,
};

export function ItemFormDialog({
  open,
  onOpenChange,
  editingItem,
  onSaved,
}: ItemFormDialogProps) {
  const [saving, setSaving] = useState(false);
  const [otpUriInput, setOtpUriInput] = useState("");
  const [showGenerator, setShowGenerator] = useState(false);
  const [genOpts, setGenOpts] = useState<PasswordOptions>(DEFAULT_GEN);
  const [form, setForm] = useState<FormState>({
    id: "",
    title: "",
    url: "",
    username: "",
    password: "",
    totpSecret: "",
    totpDigits: 6,
    totpPeriod: 30,
    totpAlgorithm: "SHA1",
    notes: "",
    tagsText: "",
    favorite: false,
  });

  async function generateWith(opts: PasswordOptions) {
    const safe: PasswordOptions = {
      ...opts,
      lower:
        !opts.upper && !opts.lower && !opts.digits && !opts.symbols
          ? true
          : opts.lower,
    };
    try {
      const pw = await Service.generatePassword(safe);
      setForm((prev) => ({ ...prev, password: pw }));
    } catch (err) {
      toast.error(formatError(err));
    }
  }

  useEffect(() => {
    if (!open) return;
    setOtpUriInput("");
    setShowGenerator(!editingItem);
    if (editingItem) {
      setForm({
        id: editingItem.id,
        title: editingItem.title,
        url: editingItem.url,
        username: editingItem.username,
        password: editingItem.password,
        totpSecret: editingItem.totpSecret || "",
        totpDigits: editingItem.totpDigits || 6,
        totpPeriod: editingItem.totpPeriod || 30,
        totpAlgorithm: editingItem.totpAlgorithm || "SHA1",
        notes: editingItem.notes || "",
        tagsText: (editingItem.tags || []).join(", "),
        favorite: editingItem.favorite,
      });
    } else {
      setForm({
        id: "",
        title: "",
        url: "",
        username: "",
        password: "",
        totpSecret: "",
        totpDigits: 6,
        totpPeriod: 30,
        totpAlgorithm: "SHA1",
        notes: "",
        tagsText: "",
        favorite: false,
      });
      void generateWith(genOpts);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingItem]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function toggleGenFlag(key: "upper" | "lower" | "digits" | "symbols") {
    const next = { ...genOpts, [key]: !genOpts[key] };
    const activeCount =
      Number(next.upper) +
      Number(next.lower) +
      Number(next.digits) +
      Number(next.symbols);
    if (activeCount === 0) return;
    setGenOpts(next);
    void generateWith(next);
  }

  async function handleParseOtpUri() {
    if (!otpUriInput.trim()) {
      toast.warning("请先粘贴 otpauth://totp/... 链接");
      return;
    }
    try {
      const parsed = await Service.parseOTPAuthURI(otpUriInput.trim());
      setForm((prev) => ({
        ...prev,
        totpSecret: parsed.secret,
        totpDigits: parsed.digits,
        totpPeriod: parsed.period,
        totpAlgorithm: parsed.algorithm,
        title: prev.title || parsed.issuer || prev.title,
        username: prev.username || parsed.account || prev.username,
      }));
      setOtpUriInput("");
      toast.success("已自动识别动态密码配置");
    } catch (err) {
      toast.error(formatError(err));
    }
  }

  const parsedTags = form.tagsText
    .split(/[,，]/)
    .map((t) => t.trim())
    .filter(Boolean);

  const pwStrength = evaluatePasswordStrength(form.password, 14);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.warning("请输入条目名称");
      return;
    }
    setSaving(true);
    try {
      const saved = await Service.saveItem({
        id: form.id,
        title: form.title.trim(),
        url: form.url.trim(),
        username: form.username.trim(),
        password: form.password,
        totpSecret: form.totpSecret.trim(),
        totpDigits: form.totpDigits,
        totpPeriod: form.totpPeriod,
        totpAlgorithm: form.totpAlgorithm,
        notes: form.notes,
        tags: parsedTags,
        favorite: form.favorite,
      });
      toast.success(form.id ? "已加密更新并同步" : "已加密保存并同步");
      onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      toast.error(formatError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[calc(100vh-40px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[600px]"
        aria-describedby={undefined}
      >
        <div className="px-6 pt-5 pb-4 pr-14">
          <DialogHeader className="flex-row items-center gap-3 space-y-0">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
              {form.id ? (
                <KeyRoundIcon className="size-[18px]" />
              ) : (
                <PlusIcon className="size-5" />
              )}
            </div>
            <div className="space-y-1 text-left">
              <DialogTitle className="text-[16px]">
                {editingItem ? "编辑凭据" : "新建凭据"}
              </DialogTitle>
              <DialogDescription className="text-[11.5px]">
                所有敏感字段将在本地通过 AES-256-GCM 加密后同步
              </DialogDescription>
            </div>
          </DialogHeader>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5">
            {/* Section 1 */}
            <section className="space-y-3.5 rounded-xl border bg-muted/30 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <KeyRoundIcon className="size-3.5 text-brand" />
                  基础凭据
                </div>
                <button
                  type="button"
                  onClick={() => update("favorite", !form.favorite)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                    form.favorite
                      ? "border-[var(--star)]/30 bg-[var(--warning-soft)] text-[var(--star)]"
                      : "bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  <StarIcon
                    className={cn(
                      "size-3",
                      form.favorite && "fill-[var(--star)] text-[var(--star)]",
                    )}
                  />
                  {form.favorite ? "已收藏" : "加入收藏"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="if-title">
                    名称<span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="if-title"
                    placeholder="如 GitHub、AWS、邮箱"
                    className="h-10 bg-background"
                    value={form.title}
                    onChange={(e) => update("title", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="if-url">网站地址</Label>
                  <Input
                    id="if-url"
                    placeholder="https://github.com"
                    className="h-10 bg-background"
                    value={form.url}
                    onChange={(e) => update("url", e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="if-username">用户名 / 邮箱</Label>
                <Input
                  id="if-username"
                  placeholder="name@example.com"
                  className="h-10 bg-background"
                  value={form.username}
                  onChange={(e) => update("username", e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="if-password" className="gap-2">
                    登录密码
                    {form.password && (
                      <span
                        className="text-[11px] font-semibold"
                        style={{ color: pwStrength.color }}
                      >
                        {pwStrength.label}
                      </span>
                    )}
                  </Label>
                  <button
                    type="button"
                    onClick={() => setShowGenerator((s) => !s)}
                    className="text-xs text-brand hover:underline cursor-pointer"
                  >
                    {showGenerator ? "收起生成规则" : "自定义生成规则"}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <PasswordInput
                    id="if-password"
                    className="flex-1"
                    inputSize="lg"
                    placeholder="输入密码，或点击右侧随机生成"
                    value={form.password}
                    onChange={(e) => update("password", e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 shrink-0 bg-background"
                    onClick={() => void generateWith(genOpts)}
                  >
                    <RefreshCwIcon className="size-3.5" />
                    生成
                  </Button>
                </div>
                <StrengthBars password={form.password} mediumMinLength={14} />

                {showGenerator && (
                  <div className="space-y-3 rounded-xl border bg-background p-3.5">
                    <div className="flex items-center gap-3">
                      <span className="shrink-0 text-xs font-medium text-muted-foreground">
                        密码长度
                      </span>
                      <Slider
                        value={[genOpts.length]}
                        min={10}
                        max={48}
                        step={1}
                        onValueChange={([v]) => {
                          if (typeof v !== "number") return;
                          const next = { ...genOpts, length: v };
                          setGenOpts(next);
                          void generateWith(next);
                        }}
                        className="flex-1"
                        aria-label="密码长度"
                      />
                      <span className="font-num w-12 rounded-md bg-brand-soft py-0.5 text-center text-[11px] font-semibold text-brand">
                        {genOpts.length} 位
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {(
                        [
                          ["upper", "A-Z"],
                          ["lower", "a-z"],
                          ["digits", "0-9"],
                          ["symbols", "!@#"],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => toggleGenFlag(key)}
                          className={cn(
                            "font-num flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-medium transition-colors cursor-pointer",
                            genOpts[key]
                              ? "border-foreground/25 bg-accent text-foreground shadow-xs"
                              : "bg-background text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Section 2 */}
            <section className="space-y-3.5 rounded-xl border bg-muted/30 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <ShieldCheckIcon className="size-3.5 text-brand" />
                  动态密码 2FA（TOTP）
                </div>
                {form.totpSecret.trim() ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--success)]">
                    <span className="size-1.5 rounded-full bg-[var(--success)]" />
                    已配置
                  </span>
                ) : (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                    可选
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="if-otpuri">粘贴 otpauth:// 链接快速识别</Label>
                <div className="flex gap-2">
                  <Input
                    id="if-otpuri"
                    placeholder="otpauth://totp/GitHub:user?secret=..."
                    className="font-num h-10 bg-background text-xs"
                    value={otpUriInput}
                    onChange={(e) => setOtpUriInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleParseOtpUri();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 shrink-0 bg-background"
                    onClick={() => void handleParseOtpUri()}
                  >
                    <QrCodeIcon className="size-4" />
                    解析
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="if-secret">Base32 密钥</Label>
                <Input
                  id="if-secret"
                  placeholder="例如：JBSWY3DPEHPK3PXP"
                  autoCapitalize="characters"
                  spellCheck={false}
                  className="font-num h-10 bg-background text-[13px] tracking-wide"
                  value={form.totpSecret}
                  onChange={(e) => update("totpSecret", e.target.value)}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label>位数</Label>
                  <Select
                    value={String(form.totpDigits)}
                    onValueChange={(v) => update("totpDigits", Number(v))}
                  >
                    <SelectTrigger className="h-10 w-full bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="6">6 位</SelectItem>
                      <SelectItem value="8">8 位</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="if-period">周期（秒）</Label>
                  <Input
                    id="if-period"
                    type="number"
                    min={5}
                    max={600}
                    className="font-num h-10 bg-background"
                    value={form.totpPeriod}
                    onChange={(e) =>
                      update(
                        "totpPeriod",
                        Math.max(5, Number(e.target.value) || 30),
                      )
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>算法</Label>
                  <Select
                    value={form.totpAlgorithm}
                    onValueChange={(v) => update("totpAlgorithm", v)}
                  >
                    <SelectTrigger className="h-10 w-full bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SHA1">SHA1</SelectItem>
                      <SelectItem value="SHA256">SHA256</SelectItem>
                      <SelectItem value="SHA512">SHA512</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </section>

            {/* Section 3 */}
            <section className="space-y-3.5 rounded-xl border bg-muted/30 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <TagsIcon className="size-3.5 text-brand" />
                标签与备注
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="if-tags">标签（逗号分隔）</Label>
                <Input
                  id="if-tags"
                  placeholder="工作, 服务器, 常用"
                  className="h-10 bg-background"
                  value={form.tagsText}
                  onChange={(e) => update("tagsText", e.target.value)}
                />
                {parsedTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {parsedTags.map((tag) => (
                      <Badge
                        key={tag}
                        variant="secondary"
                        className="font-normal gap-0.5"
                      >
                        <HashIcon className="size-3 text-muted-foreground" />
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="if-notes">安全备注</Label>
                <Textarea
                  id="if-notes"
                  rows={3}
                  placeholder="密保问题、恢复码或其他说明（将一并加密保存）"
                  className="field-sizing-fixed resize-none bg-background text-[13px] leading-relaxed"
                  value={form.notes}
                  onChange={(e) => update("notes", e.target.value)}
                />
              </div>
            </section>
          </div>

          <div className="flex shrink-0 items-center justify-between border-t bg-popover px-6 py-3.5">
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <LockIcon className="size-3" />
              本地加密 · 零知识同步
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                取消
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <Loader2Icon className="size-4 animate-spin" />
                ) : (
                  <CheckIcon className="size-4" />
                )}
                {editingItem ? "保存更改" : "加密并保存"}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
