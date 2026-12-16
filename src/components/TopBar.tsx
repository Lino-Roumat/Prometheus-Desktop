import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, PanelLeft, PanelLeftClose } from "./icons";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** Window buttons drawn like Windows 11's own (thin glyphs), since the app draws its own title bar. */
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
  const btn = "flex h-full w-[46px] items-center justify-center text-mu transition-colors duration-100 hover:bg-hover hover:text-tx";
  const glyph = { width: 10, height: 10, viewBox: "0 0 10 10", fill: "none", stroke: "currentColor", strokeWidth: 1, shapeRendering: "crispEdges" as const };
  return (
    <div className="flex h-full shrink-0">
      <button aria-label="Minimize" className={btn} onClick={() => w().minimize()}>
        <svg {...glyph}><path d="M0 5.5h10" /></svg>
      </button>
      <button aria-label={maximized ? "Restore" : "Maximize"} className={btn} onClick={() => w().toggleMaximize()}>
        {maximized ? (
          <svg {...glyph}><path d="M2.5 2.5V.5h7v7h-2" /><rect x=".5" y="2.5" width="7" height="7" /></svg>
        ) : (
          <svg {...glyph}><rect x=".5" y=".5" width="9" height="9" /></svg>
        )}
      </button>
      <button aria-label="Close" className={`${btn} hover:!bg-[#c42b1c] hover:!text-white`} onClick={() => w().close()}>
        <svg {...glyph} shapeRendering="geometricPrecision"><path d="M.5.5l9 9M9.5.5l-9 9" /></svg>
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
  const b = "press flex h-7 w-7 items-center justify-center rounded-pill text-mu hover:bg-hover hover:text-tx disabled:pointer-events-none disabled:opacity-30";
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button title={sidebarOpen ? "Hide sidebar (Ctrl+B)" : "Show sidebar (Ctrl+B)"} aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"} onClick={onToggle} className={b}>
        {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeft size={16} />}
      </button>
      <button title="Back" aria-label="Back" disabled={!nav.canBack} onClick={nav.onBack} className={b}>
        <ArrowLeft size={16} />
      </button>
      <button title="Forward" aria-label="Forward" disabled={!nav.canForward} onClick={nav.onForward} className={b}>
        <ArrowRight size={16} />
      </button>
    </div>
  );
}

/** Top of the sidebar column: back/forward and the sidebar toggle sit here, the sidebar runs the full window height. */
export function SidebarHeader({ nav, onToggle }: { nav: NavProps; onToggle: () => void }) {
  return (
    <div data-tauri-drag-region className="flex h-10 shrink-0 select-none items-center bg-side pl-2" data-testid="sidebar-header">
      <NavButtons nav={nav} sidebarOpen onToggle={onToggle} />
    </div>
  );
}

/** Window strip above the main area: drag to move, window buttons on the right. Holds the nav buttons while the sidebar is hidden. */
export function WindowStrip({ nav, sidebarOpen, onToggle }: { nav: NavProps; sidebarOpen: boolean; onToggle: () => void }) {
  return (
    <div data-tauri-drag-region data-testid="window-strip" className="relative flex h-10 shrink-0 select-none items-center bg-bg pl-2">
      {!sidebarOpen && <NavButtons nav={nav} sidebarOpen={false} onToggle={onToggle} />}
      <div className="flex-1 self-stretch" data-tauri-drag-region />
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
