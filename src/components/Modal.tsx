import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "./icons";
import { btnClass } from "./ui";

/** A centred dialog over a dimmed, blurred window. Escape or a click outside closes it. */
export function Modal({ title, onClose, children, wide, footer, desc }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; footer?: React.ReactNode; desc?: React.ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);
  // Rendered on <body> so no page animation or stacking context can draw over it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex animate-overlay-in items-center justify-center p-6 backdrop-blur-[2px]" style={{ background: "var(--pm-overlay)" }} onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={`flex max-h-full w-full animate-dialog-in ${wide ? "max-w-2xl" : "max-w-[30rem]"} flex-col overflow-hidden rounded-dialog border border-line bg-el text-tx shadow-dialog`}
      >
        <div className="flex items-start gap-3 px-6 pb-2 pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-semibold leading-8">{title}</h2>
            {desc && <p className="mt-0.5 text-[13px] leading-relaxed text-mu">{desc}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="press -mr-2 flex h-8 w-8 items-center justify-center rounded-pill text-mu hover:bg-hover hover:text-tx">
            <X size={17} />
          </button>
        </div>
        <div className="overflow-y-auto px-6 pb-6 pt-3">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-bg/40 px-6 py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export const inputCls = "field";
export const btnPrimary = btnClass("primary", "lg");
export const btnGhost = btnClass("secondary", "lg");
export const btnDanger = btnClass("danger", "lg");

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="mb-4 block">
      <div className="mb-1.5 text-[13px] font-semibold text-tx">{label}</div>
      {children}
      {hint && <div className="mt-1.5 text-xs leading-relaxed text-mu">{hint}</div>}
    </label>
  );
}
