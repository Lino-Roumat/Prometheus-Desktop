import { forwardRef, useEffect, useRef, useState } from "react";
import { Check, Loader2, Search as SearchIcon, X } from "./icons";
import { play } from "../lib/sound";

/*
 * The Prometheus design system: every button, menu, switch, chip and field in the app is built from these.
 * Sizes sit on a 4 px grid: controls are 28 (sm), 32 (md) or 38 (lg) px tall; icons are 14, 16 or 18 px.
 */

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ---------------------------------------------------------------- buttons

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "soft" | "inverse";
type BtnSize = "sm" | "md" | "lg";

const BTN_BASE =
  "pm-btn press relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-pill font-semibold disabled:pointer-events-none disabled:opacity-45";
const BTN_SIZE: Record<BtnSize, string> = {
  sm: "h-7 px-3 text-[12.5px] gap-1.5",
  md: "h-8 px-3.5 text-[13px]",
  lg: "h-[2.375rem] px-5 text-[14px]",
};
const BTN_VARIANT: Record<BtnVariant, string> = {
  primary: "bg-ac text-act hover:bg-ac2 shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]",
  secondary: "border border-line2 bg-el text-tx hover:bg-hover hover:border-line2",
  ghost: "text-mu hover:bg-hover hover:text-tx",
  soft: "bg-acs text-ac hover:bg-ac hover:text-act",
  danger: "bg-err text-white hover:brightness-110",
  inverse: "bg-inv text-invt hover:opacity-90",
};

export function btnClass(variant: BtnVariant = "secondary", size: BtnSize = "md", extra = "") {
  return cx(BTN_BASE, BTN_SIZE[size], BTN_VARIANT[variant], extra);
}

export const Button = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: BtnSize; icon?: React.ReactNode; loading?: boolean }
>(function Button({ variant = "secondary", size = "md", icon, loading, className = "", children, type = "button", ...rest }, ref) {
  return (
    <button ref={ref} type={type} className={btnClass(variant, size, className)} {...rest}>
      {loading ? <Loader2 size={size === "lg" ? 16 : 14} className="animate-spin" /> : icon}
      {children}
    </button>
  );
});

/** Icon button with a tooltip above it (shown after a short pause). */
export function IconBtn({
  label,
  onClick,
  children,
  active,
  disabled,
  className = "",
  size = "md",
  tip = "top",
  variant = "ghost",
  testId,
}: {
  label: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  className?: string;
  size?: "xs" | "sm" | "md" | "lg";
  tip?: "top" | "bottom" | "none";
  variant?: "ghost" | "outline";
  testId?: string;
}) {
  const dim = { xs: "h-6 w-6", sm: "h-7 w-7", md: "h-8 w-8", lg: "h-9 w-9" }[size];
  return (
    <button
      type="button"
      aria-label={label}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "group/tip press relative inline-flex shrink-0 items-center justify-center rounded-pill text-mu hover:bg-hover hover:text-tx disabled:pointer-events-none disabled:opacity-35",
        variant === "outline" && "border border-line2 bg-el",
        active && "bg-active text-tx",
        dim,
        className,
      )}
    >
      {children}
      {tip !== "none" && !active && <Tip side={tip}>{label}</Tip>}
    </button>
  );
}

/** The dark tooltip bubble. Put it inside an element with the group/tip class. */
export function Tip({ children, side = "top" }: { children: React.ReactNode; side?: "top" | "bottom" }) {
  return (
    <span
      role="tooltip"
      className={cx(
        "pointer-events-none absolute left-1/2 z-[70] -translate-x-1/2 whitespace-nowrap rounded-[8px] bg-inv px-2 py-1 text-[11.5px] font-medium leading-none text-invt opacity-0 shadow-pop transition-[opacity,transform] duration-150 group-hover/tip:opacity-100 group-hover/tip:delay-[450ms] group-focus-visible/tip:opacity-100",
        side === "top" ? "bottom-full mb-1.5 translate-y-0.5 group-hover/tip:translate-y-0" : "top-full mt-1.5 -translate-y-0.5 group-hover/tip:translate-y-0",
      )}
    >
      {children}
    </span>
  );
}

// ---------------------------------------------------------------- menus

export const menuPanel = "rounded-menu border border-line bg-el p-1.5 text-[13.5px] text-tx shadow-pop";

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
          className={cx(
            "absolute z-50",
            side === "bottom" ? "top-full mt-1.5 animate-pop-in origin-top" : "bottom-full mb-1.5 animate-pop-up origin-bottom",
            align === "left" ? "left-0" : "right-0",
            menuPanel,
            className,
          )}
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
  disabled,
}: {
  icon?: React.ReactNode;
  label: React.ReactNode;
  hint?: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  checked?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "flex min-h-8 w-full items-center gap-2.5 rounded-item px-2.5 py-1.5 text-left transition-colors duration-100 disabled:opacity-40",
        danger ? "text-err hover:bg-errs" : "hover:bg-hover",
      )}
    >
      {icon && <span className={cx("flex h-4 w-4 shrink-0 items-center justify-center", danger ? "text-err" : "text-mu")}>{icon}</span>}
      <span className="min-w-0 flex-1">{label}</span>
      {hint && <span className="shrink-0 text-xs text-fa">{hint}</span>}
      {checked && <Check size={15} className="shrink-0 text-ac" />}
    </button>
  );
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-2.5 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-fa">{children}</div>;
}

export function Divider() {
  return <div className="-mx-1.5 my-1.5 h-px bg-line" />;
}

// ---------------------------------------------------------------- form controls

export function Switch({ on, onChange, disabled, label }: { on: boolean; onChange?: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        play(on ? "toggleOff" : "toggleOn");
        onChange?.(!on);
      }}
      className={cx(
        "relative inline-flex h-6 w-[2.625rem] shrink-0 items-center rounded-pill transition-colors duration-200 disabled:opacity-45",
        on ? "bg-ac" : "bg-line2",
      )}
    >
      <span
        className={cx(
          "absolute left-[3px] h-[18px] w-[18px] rounded-pill bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-200 ease-[var(--ease-spring)]",
          on ? "translate-x-[18px]" : "translate-x-0",
        )}
      />
    </button>
  );
}

/** Pill tabs (Light / Dark / System, Chats / Files / Instructions...). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
  testIdPrefix,
}: {
  value: T;
  options: { value: T; label: React.ReactNode }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
  testIdPrefix?: string;
}) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div role="tablist" className="relative inline-grid rounded-pill bg-track p-[3px] shadow-[inset_0_0_0_1px_var(--pm-line)]" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      <span
        aria-hidden
        className="absolute bottom-[3px] top-[3px] rounded-pill bg-raise shadow-[0_1px_3px_rgb(0_0_0/0.12),0_0_0_1px_var(--pm-line)] transition-transform duration-200"
        style={{ left: 3, width: `calc((100% - 6px) / ${options.length})`, transform: `translateX(${idx * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          data-testid={testIdPrefix ? `${testIdPrefix}-${o.value}` : undefined}
          onClick={() => onChange(o.value)}
          className={cx(
            "relative z-10 whitespace-nowrap rounded-pill font-semibold transition-colors duration-150",
            size === "sm" ? "h-7 px-3.5 text-[12.5px]" : "h-8 px-5 text-[13px]",
            o.value === value ? "text-tx" : "text-mu hover:text-tx",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A search box with the magnifier inside it. */
export const SearchField = forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> & { onClear?: () => void; fieldSize?: "sm" | "md" }
>(function SearchField({ className = "", onClear, fieldSize = "md", value, ...rest }, ref) {
  const size = fieldSize;
  return (
    <div className={cx("relative", className)}>
      <span className="pointer-events-none absolute left-3.5 top-1/2 flex -translate-y-1/2 text-fa">
        <SearchIcon size={size === "sm" ? 14 : 16} />
      </span>
      <input ref={ref} value={value} className={cx("field", size === "sm" && "field-sm", "!pl-10", onClear && value ? "!pr-9" : "")} {...rest} />
      {onClear && value ? (
        <button type="button" aria-label="Clear" onClick={onClear} className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-pill text-fa hover:bg-hover hover:text-tx">
          <X size={13} />
        </button>
      ) : null}
    </div>
  );
});

// ---------------------------------------------------------------- display

type Tone = "neutral" | "accent" | "ok" | "warn" | "err";
const TONE: Record<Tone, string> = {
  neutral: "bg-hover text-mu",
  accent: "bg-acs text-ac",
  ok: "bg-oks text-ok",
  warn: "bg-warns text-warn",
  err: "bg-errs text-err",
};

/** A small rounded label: status, counts, capabilities. */
export function Badge({ tone = "neutral", icon, children, className = "", title }: { tone?: Tone; icon?: React.ReactNode; children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex h-[1.375rem] shrink-0 items-center gap-1 whitespace-nowrap rounded-pill px-2.5 text-[11.5px] font-semibold leading-none", TONE[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

/** Rounded tile that holds an icon or emoji: list rows, cards, empty states. */
export function IconTile({ children, size = "md", tone = "accent" }: { children: React.ReactNode; size?: "sm" | "md" | "lg"; tone?: "accent" | "neutral" }) {
  const dim = { sm: "h-8 w-8 rounded-[10px] text-[15px]", md: "h-10 w-10 rounded-ctl text-[18px]", lg: "h-14 w-14 rounded-card text-[24px]" }[size];
  return <span className={cx("flex shrink-0 items-center justify-center leading-none", dim, tone === "accent" ? "bg-acs text-ac" : "bg-hover text-mu")}>{children}</span>;
}

/** The centred block shown when a list is empty. */
export function EmptyState({ icon, title, children, action, className = "" }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cx("mx-auto flex max-w-sm animate-fade-in flex-col items-center px-6 py-12 text-center", className)}>
      {icon && (
        <div className="mb-4">
          <IconTile size="lg">{icon}</IconTile>
        </div>
      )}
      <div className="text-[15px] font-semibold text-tx">{title}</div>
      {children && <div className="mt-1.5 text-[13px] leading-relaxed text-mu">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Small uppercase heading above a group (TODAY, FILES, POPULAR MODELS...). */
export function SectionLabel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={cx("text-[11px] font-semibold uppercase tracking-[0.07em] text-fa", className)}>{children}</div>;
}

export function Spinner({ size = 16, className = "" }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cx("animate-spin text-mu", className)} />;
}

/** A thin progress bar. */
export function Progress({ value, className = "" }: { value: number | null; className?: string }) {
  return (
    <div className={cx("h-1.5 overflow-hidden rounded-pill bg-hover", className)}>
      <div className="h-full rounded-pill bg-ac transition-[width] duration-300" style={{ width: `${Math.max(3, Math.min(100, value ?? 30))}%` }} />
    </div>
  );
}
