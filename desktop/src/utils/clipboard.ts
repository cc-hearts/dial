import { message } from "antdv-next";

let clearTimer: ReturnType<typeof setTimeout> | null = null;
let lastAnnouncement = "";

function announce(text: string) {
  const region = document.getElementById("kv-live-region");
  if (!region) return;
  let next = text;
  if (next === lastAnnouncement) {
    next += "\u00A0";
  }
  lastAnnouncement = next;
  region.textContent = "";
  requestAnimationFrame(() => {
    region.textContent = next;
  });
}

function legacyCopy(text: string): boolean {
  const prevFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    prevFocus?.focus?.({ preventScroll: true });
  }
}

export async function copySecret(
  value: string,
  label: string,
  autoClearSeconds = 20,
): Promise<boolean> {
  if (!value) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
    } else if (!legacyCopy(value)) {
      throw new Error("copy failed");
    }
  } catch {
    if (!legacyCopy(value)) {
      message.error(`复制${label}失败`);
      announce(`复制${label}失败`);
      return false;
    }
  }

  if (autoClearSeconds > 0) {
    if (clearTimer) clearTimeout(clearTimer);
    clearTimer = setTimeout(async () => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText("");
        }
      } catch {
        // Ignore clipboard clear failures when window is unfocused.
      }
    }, autoClearSeconds * 1000);
    message.success(`已复制${label}（${autoClearSeconds} 秒后自动清空剪贴板）`);
  } else {
    message.success(`已复制${label}`);
  }
  announce(`已复制${label}`);
  return true;
}

export function formatTotpCode(code: string): string {
  if (!code) return "--- ---";
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`;
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`;
  return code;
}

export function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "操作失败，请稍后重试";
}
