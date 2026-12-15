import { useEffect, useState } from "react";
import { Copy, Minus, PanelLeft, Square, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** Window buttons (minimize, maximize, close), since the app draws its own title bar. */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const w = getCurrentWindow();
    const sync = () => w.isMaximized().then(setMaximized).catch(() => {});
    sync();
    let un: (() => void) | undefined;
    w.onResized(sync).then((f) => (un = f)).catch(() => {});
    return () => un?.();
  }, []);
  const w = () => getCurrentWindow();
  const btn = "flex h-full w-11 items-center justify-center text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";
  return (
    <div className="flex h-full shrink-0">
      <button aria-label="Minimize" className={btn} onClick={() => w().minimize()}>
        <Minus size={15} />
      </button>
      <button aria-label={maximized ? "Restore" : "Maximize"} className={btn} onClick={() => w().toggleMaximize()}>
        {maximized ? <Copy size={12} className="-scale-x-100" /> : <Square size={12} />}
      </button>
      <button aria-label="Close" className={`${btn} hover:!bg-red-600 hover:!text-white`} onClick={() => w().close()}>
        <X size={16} />
      </button>
    </div>
  );
}

/** The bar across the top of the main area. Drag it to move the window. */
export function TopBar({ children, onShowSidebar }: { children?: React.ReactNode; onShowSidebar?: () => void }) {
  return (
    <header data-tauri-drag-region className="flex h-11 shrink-0 items-center gap-2 pl-3">
      {onShowSidebar && (
        <button
          title="Show sidebar (Ctrl+B)"
          onClick={onShowSidebar}
          className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <PanelLeft size={17} />
        </button>
      )}
      <div data-tauri-drag-region className="flex min-w-0 flex-1 items-center gap-2">
        {children}
      </div>
      <WindowControls />
    </header>
  );
}
