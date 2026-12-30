import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  Loader2Icon,
  RefreshCwIcon,
  StarIcon,
} from "lucide-react";

import { Service, type PasswordOptions, type VaultItemView } from "@/mygo";
import { formatError } from "@/utils/clipboard";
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
import { Slider } from "@/components/ui/slider";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
    setShowGenerator(false);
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
      toast.success(form.id ? "已更新" : "已保存");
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
        className="flex max-h-[calc(100vh-24px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[620px]"
      >
        <div className="border-b border-border px-6 pt-4 pb-3.5 pr-12">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle>{editingItem ? "编辑凭据" : "新建凭据"}</DialogTitle>
            <DialogDescription className="text-xs">
              敏感字段在本地加密后同步
            </DialogDescription>
          </DialogHeader>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-6 py-3.5">
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-foreground">基础信息</h3>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-pressed={form.favorite}
                      aria-label={form.favorite ? "取消收藏" : "加入收藏"}
                      onClick={() => update("favorite", !form.favorite)}
                      className="-mr-1.5 flex size-6 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-accent"
                    >
                      <StarIcon
                        className={cn(
                          "size-3.5",
                          form.favorite
                            ? "fill-foreground text-foreground"
                            : "text-muted-foreground",
                        )}
                      />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {form.favorite ? "取消收藏" : "加入收藏"}
                  </TooltipContent>
                </Tooltip>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="if-title">
                    名称<span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="if-title"
                    placeholder="如 GitHub、邮箱"
                    value={form.title}
                    onChange={(e) => update("title", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="if-url">网站</Label>
                  <Input
                    id="if-url"
                    placeholder="https://github.com"
                    value={form.url}
                    onChange={(e) => update("url", e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-12 items-start gap-3">
                <div className="col-span-5 space-y-1.5">
                  <Label htmlFor="if-username" className="flex h-4 items-center">
                    用户名 / 邮箱
                  </Label>
                  <Input
                    id="if-username"
                    placeholder="name@example.com"
                    value={form.username}
                    onChange={(e) => update("username", e.target.value)}
                  />
                </div>

                <div className="col-span-7 space-y-1.5">
                  <div className="flex h-4 items-center justify-between">
                    <Label htmlFor="if-password">密码</Label>
                    <button
                      type="button"
                      onClick={() => setShowGenerator((s) => !s)}
                      className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showGenerator ? "收起选项" : "生成选项"}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <PasswordInput
                      id="if-password"
                      className="flex-1"
                      placeholder="输入或生成密码"
                      value={form.password}
                      onChange={(e) => update("password", e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="h-9 shrink-0"
                      onClick={() => void generateWith(genOpts)}
                    >
                      <RefreshCwIcon className="size-3.5" />
                      生成
                    </Button>
                  </div>
                  <StrengthBars password={form.password} mediumMinLength={14} />
                </div>
              </div>

              {showGenerator && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 px-3 py-2">
                  <span className="shrink-0 text-xs text-muted-foreground">
                    长度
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
                    className="min-w-16 flex-1"
                    aria-label="密码长度"
                  />
                  <span className="w-11 shrink-0 text-right text-xs font-medium tabular-nums text-foreground">
                    {genOpts.length} 位
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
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
                          "flex h-7 items-center justify-center rounded-md border px-2 font-mono text-[11px] font-medium transition-colors cursor-pointer",
                          genOpts[key]
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-card text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="space-y-2.5 border-t border-border pt-3">
              <h3 className="text-xs font-semibold text-foreground">
                动态密码（TOTP）
              </h3>

              <div className="space-y-1.5">
                <Label htmlFor="if-otpuri">otpauth:// 链接</Label>
                <div className="flex gap-2">
                  <Input
                    id="if-otpuri"
                    placeholder="粘贴 otpauth://totp/... 自动识别"
                    className="font-mono text-xs"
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
                    className="shrink-0"
                    onClick={() => void handleParseOtpUri()}
                  >
                    解析
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-12 items-start gap-3">
                <div className="col-span-5 space-y-1.5">
                  <Label htmlFor="if-secret">密钥（Base32）</Label>
                  <Input
                    id="if-secret"
                    placeholder="JBSWY3DPEHPK3PXP"
                    autoCapitalize="characters"
                    spellCheck={false}
                    className="font-mono text-xs"
                    value={form.totpSecret}
                    onChange={(e) => update("totpSecret", e.target.value)}
                  />
                </div>
                <div className="col-span-2 space-y-1.5">
                  <Label>位数</Label>
                  <Select
                    value={String(form.totpDigits)}
                    onValueChange={(v) => update("totpDigits", Number(v))}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="6">6 位</SelectItem>
                      <SelectItem value="8">8 位</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="if-period">周期</Label>
                  <Input
                    id="if-period"
                    type="number"
                    min={5}
                    max={600}
                    className="tabular-nums"
                    value={form.totpPeriod}
                    onChange={(e) =>
                      update(
                        "totpPeriod",
                        Math.max(5, Number(e.target.value) || 30),
                      )
                    }
                  />
                </div>
                <div className="col-span-3 space-y-1.5">
                  <Label>算法</Label>
                  <Select
                    value={form.totpAlgorithm}
                    onValueChange={(v) => update("totpAlgorithm", v)}
                  >
                    <SelectTrigger className="w-full">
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

            <section className="grid grid-cols-12 items-start gap-3 border-t border-border pt-3">
              <div className="col-span-5 space-y-1.5">
                <Label htmlFor="if-tags">标签</Label>
                <Input
                  id="if-tags"
                  placeholder="工作, 服务器（逗号分隔）"
                  value={form.tagsText}
                  onChange={(e) => update("tagsText", e.target.value)}
                />
              </div>
              <div className="col-span-7 space-y-1.5">
                <Label htmlFor="if-notes">备注</Label>
                <Textarea
                  id="if-notes"
                  rows={2}
                  placeholder="密保问题、恢复码或其他说明"
                  className="field-sizing-fixed h-[54px] min-h-0 resize-none px-3 py-2 text-xs leading-4"
                  value={form.notes}
                  onChange={(e) => update("notes", e.target.value)}
                />
              </div>
            </section>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-6 py-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2Icon className="size-3.5 animate-spin" />}
              {editingItem ? "保存更改" : "保存"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
