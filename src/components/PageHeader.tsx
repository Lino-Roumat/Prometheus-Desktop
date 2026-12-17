import { btnClass, IconTile as Tile } from "./ui";
import { ChevronLeft } from "./icons";

/**
 * Title of every full page (Projects, Knowledge, Creations): a 26 px Manrope heading inside the page, under the
 * app's single window row, with a quiet "‹ Back to …" link above it and actions on the right. Comet keeps one
 * header row for the window, so pages no longer draw a second bar.
 */
export function PageHeader({
  title,
  children,
  onBack,
  backLabel,
  leading,
  desc,
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
  onBack?: () => void;
  backLabel?: string;
  leading?: React.ReactNode;
  desc?: React.ReactNode;
}) {
  return (
    <header className="mx-auto w-full max-w-[64rem] shrink-0 px-7 pb-5 pt-4">
      {onBack && (
        <button onClick={onBack} aria-label={backLabel ?? "Back"} className="press -ml-1.5 mb-1.5 flex h-7 items-center gap-1 rounded-btn px-1.5 text-[13px] font-medium text-mu hover:bg-hover hover:text-tx">
          <ChevronLeft size={15} />
          {(backLabel ?? "Back").replace(/^Back to /, "")}
        </button>
      )}
      <div className="flex min-h-10 items-center gap-3">
        {leading}
        <h1 className="font-brand min-w-0 flex-1 truncate text-[26px] font-bold leading-tight tracking-[-0.02em] text-tx">{title}</h1>
        {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
      </div>
      {desc && <p className="mt-1.5 max-w-[44rem] text-[14px] leading-relaxed text-mu">{desc}</p>}
    </header>
  );
}

/** Inner width of page content, so every page lines up the same way. */
export const pageBody = "mx-auto w-full max-w-[64rem] px-7";

export const pillPrimary = btnClass("primary", "md");
export const pillGhost = btnClass("secondary", "md");
export const pillPrimaryStyle = {};

export const IconTile = Tile;
