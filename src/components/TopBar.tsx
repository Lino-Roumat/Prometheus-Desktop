import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Copy, Minus, PanelLeft, PanelLeftClose, Square, X } from "./icons";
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
  const b = "rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-zinc-800 dark:hover:text-zinc-100";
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

/** The window title bar across the whole top: sidebar button, back/forward, app name, window buttons. Drag it to move the window. */
export function TitleBar({ nav, sidebarOpen, onToggle }: { nav: NavProps; sidebarOpen: boolean; onToggle: () => void }) {
  return (
    <div data-tauri-drag-region className="relative flex h-10 shrink-0 items-center border-b border-zinc-200 bg-zinc-50 pl-2 dark:border-zinc-800 dark:bg-zinc-950">
      <img src="/logo.svg" alt="" className="mx-1.5 h-4 w-4" draggable={false} />
      <NavButtons nav={nav} sidebarOpen={sidebarOpen} onToggle={onToggle} />
      <div data-tauri-drag-region className="pointer-events-none absolute inset-x-0 text-center text-[12.5px] font-medium text-zinc-600 dark:text-zinc-300">
        Prometheus
      </div>
      <div className="flex-1" data-tauri-drag-region />
      <WindowControls />
    </div>
  );
}

/** The header of the main area: the chat title on the left, small status chips on the right. */
export function TopBar({ children }: { children?: React.ReactNode }) {
  return (
    <header data-tauri-drag-region className="flex h-14 shrink-0 items-center gap-2 px-5">
      <div data-tauri-drag-region className="flex min-w-0 flex-1 items-center gap-2">
        {children}
      </div>
    </header>
  );
}
