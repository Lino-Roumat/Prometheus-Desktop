import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";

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
      if (it === "divider") return <div key={k} className="my-1 h-px bg-zinc-200 dark:bg-zinc-700/70" />;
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
            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm ${
              it.danger ? "text-red-500 hover:bg-red-500/10" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
            style={{ paddingLeft: 10 + depth * 12 }}
          >
            <span className="flex w-4 justify-center text-zinc-500">{it.icon}</span>
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.checked && <Check size={14} className="text-ember-400" />}
            {it.sub && (open[k] ? <ChevronDown size={13} className="text-zinc-500" /> : <ChevronRight size={13} className="text-zinc-500" />)}
          </button>
          {it.sub && open[k] && <div>{render(it.sub, depth + 1, k + 1)}</div>}
        </div>
      );
    });

  return (
    <div
      ref={ref}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-[60] max-h-[80vh] w-56 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-1 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
    >
      {render(items, 0, 0)}
    </div>
  );
}
