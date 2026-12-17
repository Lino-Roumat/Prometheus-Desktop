import { useEffect, useState } from "react";
import { ExpandIcon } from "./comet";
import { ArrowLeft, ArrowRight } from "./icons";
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

/** Back and forward arrows. The sidebar's own « / » button collapses and expands it. */
export function NavButtons({ nav }: { nav: NavProps }) {
  const b = "press flex h-8 w-8 items-center justify-center rounded-btn text-mu hover:bg-hover hover:text-tx disabled:pointer-events-none disabled:opacity-30";
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button title="Back" aria-label="Back" disabled={!nav.canBack} onClick={nav.onBack} className={b}>
        <ArrowLeft size={17} />
      </button>
      <button title="Forward" aria-label="Forward" disabled={!nav.canForward} onClick={nav.onForward} className={b}>
        <ArrowRight size={17} />
      </button>
    </div>
  );
}

/** The one header row of the main area: back/forward, an optional title (the chat's), drag space, window buttons.
 *  Comet keeps a single row: no separate window strip above a page header. */
export function WindowStrip({ nav, children, onExpand }: { onExpand?: () => void; nav: NavProps; children?: React.ReactNode }) {
  return (
    <div data-tauri-drag-region data-testid="window-strip" className="relative flex h-12 shrink-0 select-none items-center gap-2 bg-bg pl-3">
      {onExpand && <button className="press flex h-8 w-8 items-center justify-center rounded-btn text-mu hover:bg-hover hover:text-tx" data-testid="sidebar-expand" title="Expand sidebar (Ctrl B)" aria-label="Expand sidebar" onClick={onExpand}><ExpandIcon size={17} /></button>}
      <NavButtons nav={nav} />
      <div data-tauri-drag-region className="flex min-w-0 flex-1 items-center gap-2 self-stretch">
        {children}
      </div>
      <WindowControls />
    </div>
  );
}
