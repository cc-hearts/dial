import { isMyGo } from "mygo-runtime";
import { FileExport } from "@/mygo";

interface SaveTextOptions {
  content: string;
  defaultName: string;
  filterName: string;
  extensions: string[];
  mimeType?: string;
}

/** Returns the saved file path, or null when the user cancels the dialog. */
export async function saveTextFile({
  content,
  defaultName,
  filterName,
  extensions,
  mimeType = "text/plain;charset=utf-8",
}: SaveTextOptions): Promise<string | null> {
  if (isMyGo()) {
    const path = await FileExport.saveText(
      content,
      defaultName,
      filterName,
      extensions,
    );
    return path || null;
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return defaultName;
}
