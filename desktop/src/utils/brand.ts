export function monogramLetter(title: string, url?: string): string {
  const cleanTitle = (title || "").trim();
  let source = cleanTitle;
  if (!source && url) {
    try {
      source = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      source = url;
    }
  }
  const first = Array.from(source)[0] || "?";
  return /[a-z]/.test(first) ? first.toUpperCase() : first;
}
