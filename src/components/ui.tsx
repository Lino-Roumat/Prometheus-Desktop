import { useEffect, useRef, useState } from "react";

/** Icon button with a dark tooltip above it, like Cherry Studio. */
export function IconBtn({
  label,
  onClick,
  children,
  active,
  disabled,
  className = "",
}: {
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`group/tip relative flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 transition hover:bg-zinc-200 hover:text-zinc-900 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 ${
        active ? "bg-zinc-200 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100" : ""
      } ${className}`}
    >
      {children}
      <span className={`${active ? "hidden" : ""} pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-zinc-800 px-2 py-1 text-xs text-zinc-100 opacity-0 shadow-lg transition group-hover/tip:opacity-100 dark:bg-zinc-100 dark:text-zinc-900`}>
        {label}
      </span>
    </button>
  );
}

/** A small floating menu anchored to its trigger. Closes on outside click or Escape. */
export function Popover({
  trigger,
  children,
  align = "left",
  side = "bottom",
  open,
  onOpenChange,
  className = "",
}: {
  trigger: (toggle: () => void, open: boolean) => React.ReactNode;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  align?: "left" | "right";
  side?: "top" | "bottom";
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  className?: string;
}) {
  const [inner, setInner] = useState(false);
  const isOpen = open ?? inner;
  const set = (o: boolean) => (onOpenChange ? onOpenChange(o) : setInner(o));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) set(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && set(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  });

  return (
    <div ref={ref} className="relative">
      {trigger(() => set(!isOpen), isOpen)}
      {isOpen && (
        <div
          className={`absolute z-50 ${side === "bottom" ? "top-full mt-1" : "bottom-full mb-1"} ${
            align === "left" ? "left-0" : "right-0"
          } rounded-xl border border-zinc-200 bg-white p-1 text-sm shadow-xl dark:border-zinc-700 dark:bg-zinc-800 ${className}`}
        >
          {typeof children === "function" ? children(() => set(false)) : children}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  icon,
  label,
  hint,
  onClick,
  danger,
  checked,
}: {
  icon?: React.ReactNode;
  label: React.ReactNode;
  hint?: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  checked?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-700 ${
        danger ? "text-red-500" : ""
      }`}
    >
      {icon && <span className="text-zinc-500 dark:text-zinc-400">{icon}</span>}
      <span className="flex-1">{label}</span>
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
      {checked && <span className="text-ember-400">✓</span>}
    </button>
  );
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-zinc-500">{children}</div>;
}

export function Divider() {
  return <div className="my-1 h-px bg-zinc-200 dark:bg-zinc-700" />;
}
