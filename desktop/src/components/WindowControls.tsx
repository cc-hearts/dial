import { useEffect, useRef, useState } from "react";
import { currentWindow, isMyGo, runtime } from "mygo-runtime";

export function hasCustomWindowControls(): boolean {
  return isMyGo() && runtime().platform !== "darwin";
}

/** Minimize / maximize / close drawn by the page on Windows and Linux, as Vane does. */
export function WindowControls() {
  const show = hasCustomWindowControls();
  const [maximized, setMaximized] = useState(false);
  const resizeFrame = useRef(0);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!show) return;
    let disposed = false;

    const syncMaximized = () => {
      void currentWindow
        .isMaximized()
        .then((value) => {
          if (!disposed) setMaximized(value);
        })
        .catch(() => {});
    };

    const onResize = () => {
      if (resizeFrame.current) return;
      resizeFrame.current = window.requestAnimationFrame(() => {
        resizeFrame.current = 0;
        syncMaximized();
      });
    };

    syncMaximized();
    window.addEventListener("resize", onResize);

    return () => {
      disposed = true;
      window.removeEventListener("resize", onResize);
      if (resizeFrame.current) window.cancelAnimationFrame(resizeFrame.current);
      if (syncTimer.current) clearTimeout(syncTimer.current);
    };
  }, [show]);

  if (!show) return null;

  async function toggleMaximize() {
    const next = !maximized;
    setMaximized(next);
    try {
      await currentWindow.toggleMaximize();
    } catch {
      setMaximized(!next);
      return;
    }
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => {
      void currentWindow
        .isMaximized()
        .then(setMaximized)
        .catch(() => {});
    }, 120);
  }

  const btnClass =
    "app-no-drag grid h-7 w-8 cursor-pointer place-items-center rounded-[7px] border-0 bg-transparent p-0 text-muted-foreground transition-colors duration-150 hover:bg-black/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 dark:hover:bg-white/10";
  const iconProps = {
    viewBox: "0 0 24 24",
    className: "h-4 w-4 fill-none stroke-current",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  return (
    <div className="app-no-drag ml-1 flex shrink-0 items-center gap-0.5" role="group" aria-label="窗口控制">
      <button
        type="button"
        className={btnClass}
        title="最小化"
        aria-label="最小化"
        onClick={() => void currentWindow.minimize().catch(() => {})}
      >
        <svg {...iconProps}>
          <path d="M5 12h14" />
        </svg>
      </button>
      <button
        type="button"
        className={btnClass}
        title={maximized ? "还原" : "最大化"}
        aria-label={maximized ? "还原窗口" : "最大化窗口"}
        onClick={() => void toggleMaximize()}
      >
        {maximized ? (
          <svg {...iconProps}>
            <rect width="13" height="13" x="9" y="9" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        ) : (
          <svg {...iconProps}>
            <rect x="5" y="5" width="14" height="14" rx="2" />
          </svg>
        )}
      </button>
      <button
        type="button"
        className="app-no-drag grid h-7 w-8 cursor-pointer place-items-center rounded-[7px] border-0 bg-transparent p-0 text-muted-foreground transition-colors duration-150 hover:bg-[#e5484d] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5484d]/50"
        title="关闭"
        aria-label="关闭窗口"
        onClick={() => void currentWindow.close().catch(() => {})}
      >
        <svg {...iconProps}>
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </button>
    </div>
  );
}
