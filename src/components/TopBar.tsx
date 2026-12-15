import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Copy, Minus, PanelLeft, PanelLeftClose, Square, X } from "lucide-react";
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

export interface NavProps {
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
}

/** Sidebar toggle plus back and forward arrows. */
export function NavButtons({ nav, sidebarOpen, onToggle }: { nav: NavProps; sidebarOpen: boolean; onToggle: () => void }) {
  const b = "rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-zinc-800 dark:hover:text-zinc-100";
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button title={sidebarOpen ? "Hide sidebar (Ctrl+B)" : "Show sidebar (Ctrl+B)"} onClick={onToggle} className={b}>
        {sidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeft size={17} />}
      </button>
      <button title="Back" disabled={!nav.canBack} onClick={nav.onBack} className={b}>
        <ArrowLeft size={17} />
      </button>
      <button title="Forward" disabled={!nav.canForward} onClick={nav.onForward} className={b}>
        <ArrowRight size={17} />
      </button>
    </div>
  );
}

/** The bar across the top of the main area. Drag it to move the window. */
export function TopBar({ children, nav, onShowSidebar }: { children?: React.ReactNode; nav?: NavProps; onShowSidebar?: () => void }) {
  return (
    <header data-tauri-drag-region className="flex h-11 shrink-0 items-center gap-2 pl-3">
      {onShowSidebar && nav && <NavButtons nav={nav} sidebarOpen={false} onToggle={onShowSidebar} />}
      <div data-tauri-drag-region className="flex min-w-0 flex-1 items-center gap-2">
        {children}
      </div>
      <WindowControls />
    </header>
  );
}
