/** Title row of a full page (Knowledge, Projects), with an optional pill button on the right. */
export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header data-tauri-drag-region className="flex h-14 shrink-0 items-center gap-3 px-7">
      <h1 data-tauri-drag-region className="flex-1 text-[15px] font-semibold">
        {title}
      </h1>
      {children}
    </header>
  );
}

export const pillPrimary =
  "pm-btn flex items-center gap-1.5 rounded-full bg-ember-500 px-4 py-1.5 text-[13px] font-semibold transition hover:bg-ember-600 active:scale-[0.98] disabled:opacity-50";
export const pillPrimaryStyle = { color: "var(--pm-act, #fff)" };

/** Rounded square that holds a page icon (an emoji or an icon component). */
export function IconTile({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ember-500" style={{ background: "var(--pm-acs, color-mix(in srgb, var(--pm-accent) 12%, transparent))" }}>
      {children}
    </span>
  );
}
