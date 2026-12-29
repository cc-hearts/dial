export interface MonogramStyle {
  text: string;
  bg: string;
  fg: string;
  border: string;
}

interface BrandEntry {
  match: RegExp;
  color: string;
  text?: string;
}

const KNOWN_BRANDS: BrandEntry[] = [
  { match: /github/i, color: "#2b3137", text: "GH" },
  { match: /gitlab/i, color: "#e24329", text: "GL" },
  { match: /bitbucket/i, color: "#205081", text: "BB" },
  { match: /google|gmail|chrome/i, color: "#4285f4", text: "G" },
  { match: /youtube/i, color: "#ff0033", text: "Yt" },
  { match: /aws|amazon/i, color: "#e58a1f", text: "a" },
  { match: /azure|microsoft|outlook|hotmail/i, color: "#0078d4", text: "M" },
  { match: /apple|icloud/i, color: "#4b5563", text: "A" },
  { match: /notion/i, color: "#1f2328", text: "N" },
  { match: /figma/i, color: "#a259ff", text: "F" },
  { match: /stripe/i, color: "#635bff", text: "S" },
  { match: /cloudflare/i, color: "#f48120", text: "C" },
  { match: /vercel/i, color: "#111827", text: "V" },
  { match: /openai|chatgpt/i, color: "#10a37f", text: "AI" },
  { match: /anthropic|claude/i, color: "#d97757", text: "Cl" },
  { match: /slack/i, color: "#4a154b", text: "Sl" },
  { match: /discord/i, color: "#5865f2", text: "D" },
  { match: /telegram/i, color: "#2aabee", text: "T" },
  { match: /twitter|x\.com|\bx\b/i, color: "#1f2937", text: "X" },
  { match: /spotify/i, color: "#1db954", text: "S" },
  { match: /netflix/i, color: "#e50914", text: "N" },
  { match: /docker/i, color: "#2496ed", text: "D" },
  { match: /npm/i, color: "#cb3837", text: "npm" },
  { match: /linear/i, color: "#5e6ad2", text: "L" },
  { match: /jira|atlassian/i, color: "#0052cc", text: "J" },
  { match: /dropbox/i, color: "#0061ff", text: "D" },
  { match: /1password/i, color: "#0572ec", text: "1P" },
  { match: /bitwarden/i, color: "#175ddc", text: "B" },
  { match: /微信|wechat/i, color: "#07c160", text: "微" },
  { match: /支付宝|alipay/i, color: "#1677ff", text: "支" },
  { match: /淘宝|taobao|天猫|tmall/i, color: "#ff5000", text: "淘" },
  { match: /京东|\bjd\b/i, color: "#e1251b", text: "京" },
  { match: /bilibili|哔哩/i, color: "#fb7299", text: "B" },
  { match: /知乎|zhihu/i, color: "#0084ff", text: "知" },
  { match: /百度|baidu/i, color: "#2932e1", text: "度" },
  { match: /qq/i, color: "#12b7f5", text: "Q" },
];

const FALLBACK_PALETTE = [
  "#5b5bd6",
  "#0d8a72",
  "#d14d86",
  "#2b74de",
  "#c26a12",
  "#7a4de8",
  "#0e9488",
  "#d6453d",
  "#2e7fd9",
  "#9c47d6",
  "#d96d1f",
  "#4664e8",
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return [r, g, b];
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
}

function mixHex(a: string, b: string, ratioB: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return `#${toHex(ar + (br - ar) * ratioB)}${toHex(ag + (bg - ag) * ratioB)}${toHex(ab + (bb - ab) * ratioB)}`;
}

function luminance(hex: string): number {
  const channels = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

function hashString(str: string): number {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  }
  return h >>> 0;
}

export function getMonogram(
  title: string,
  url: string,
  darkMode: boolean,
): MonogramStyle {
  const raw = `${title || ""} ${url || ""}`.trim();
  let matched: BrandEntry | undefined;
  for (const entry of KNOWN_BRANDS) {
    if (entry.match.test(title || "") || (url && entry.match.test(url))) {
      matched = entry;
      break;
    }
  }

  const cleanTitle = (title || "").trim();
  const firstChar = Array.from(cleanTitle)[0] || "?";
  const fallbackText = /[\x00-\x7F]/.test(firstChar) ? firstChar.toUpperCase() : firstChar;
  const color =
    matched?.color || (FALLBACK_PALETTE[hashString(cleanTitle || url || "?") % FALLBACK_PALETTE.length] ?? "#5b5bd6");
  const text = (matched?.text || fallbackText).slice(0, 3);

  const lum = luminance(color);

  if (darkMode) {
    if (lum < 0.05) {
      return {
        text,
        bg: "rgba(255, 255, 255, 0.11)",
        fg: "#eceef5",
        border: "rgba(255, 255, 255, 0.16)",
      };
    }
    return {
      text,
      bg: mixHex(color, "#20222b", 0.8),
      fg: mixHex(color, "#ffffff", lum > 0.3 ? 0.3 : 0.52),
      border: mixHex(color, "#20222b", 0.62),
    };
  }

  return {
    text,
    bg: mixHex(color, "#ffffff", 0.89),
    fg: lum > 0.18 ? mixHex(color, "#000000", 0.28) : color,
    border: mixHex(color, "#ffffff", 0.72),
  };
}
