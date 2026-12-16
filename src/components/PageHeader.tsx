import { btnClass, IconTile as Tile } from "./ui";
import { ArrowLeft } from "./icons";

/**
 * Title row of every full page (Knowledge, Projects, Creations, Settings): 56 px tall, 28 px side padding,
 * an optional back button, the title, then actions on the right.
 */
export function PageHeader({ title, children, onBack, backLabel, leading }: { title: React.ReactNode; children?: React.ReactNode; onBack?: () => void; backLabel?: string; leading?: React.ReactNode }) {
  return (
    <header data-tauri-drag-region className="mx-auto flex h-14 w-full max-w-[64rem] shrink-0 items-center gap-2 px-7">
      {onBack && (
        <button onClick={onBack} aria-label={backLabel ?? "Back"} title={backLabel ?? "Back"} className="press -ml-2 flex h-8 w-8 items-center justify-center rounded-pill text-mu hover:bg-hover hover:text-tx">
          <ArrowLeft size={17} />
        </button>
      )}
      {leading}
      <h1 data-tauri-drag-region className="min-w-0 flex-1 truncate text-[15px] font-semibold text-tx">
        {title}
      </h1>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </header>
  );
}

/** Inner width of page content, so every page lines up the same way. */
export const pageBody = "mx-auto w-full max-w-[64rem] px-7";

export const pillPrimary = btnClass("primary", "md");
export const pillGhost = btnClass("secondary", "md");
export const pillPrimaryStyle = {};

export const IconTile = Tile;
