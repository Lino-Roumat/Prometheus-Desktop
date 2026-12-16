import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronRight } from "./icons";

export type CtxItem =
  | "divider"
  | {
      label: string;
      icon?: React.ReactNode;
      onClick?: () => void;
      danger?: boolean;
      checked?: boolean;
      sub?: CtxItem[];
    };

/** A right-click menu placed at the mouse position. */
export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: CtxItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [open, setOpen] = useState<Record<number, boolean>>({});

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)),
      y: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)),
    });
  }, [x, y, open]);

  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  const render = (list: CtxItem[], depth: number, base: number) =>
    list.map((it, i) => {
      const k = base * 100 + i;
      if (it === "divider") return <div key={k} className="-mx-1.5 my-1.5 h-px bg-line" />;
      return (
        <div key={k}>
          <button
            onClick={() => {
              if (it.sub) setOpen((o) => ({ ...o, [k]: !o[k] }));
              else {
                onClose();
                it.onClick?.();
              }
            }}
            className={`flex h-8 w-full items-center gap-2.5 rounded-item pr-2 text-left text-[13.5px] transition-colors duration-100 ${
              it.danger ? "text-err hover:bg-errs" : "text-tx hover:bg-hover"
            }`}
            style={{ paddingLeft: 10 + depth * 14 }}
          >
            <span className={`flex h-4 w-4 shrink-0 items-center justify-center ${it.danger ? "text-err" : "text-mu"}`}>{it.icon}</span>
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.checked && <Check size={15} className="shrink-0 text-ac" />}
            {it.sub && <ChevronRight size={14} className={`shrink-0 text-fa transition-transform duration-200 ${open[k] ? "rotate-90" : ""}`} />}
          </button>
          {it.sub && open[k] && <div className="animate-fade-in">{render(it.sub, depth + 1, k + 1)}</div>}
        </div>
      );
    });

  return (
    <div
      ref={ref}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.x, top: pos.y }}
      role="menu"
      className="fixed z-[60] max-h-[80vh] w-60 origin-top-left animate-pop-in overflow-y-auto rounded-menu border border-line bg-el p-1.5 shadow-pop"
    >
      {render(items, 0, 0)}
    </div>
  );
}
