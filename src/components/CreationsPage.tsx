import { useMemo, useState } from "react";
import { Pin, PinOff, Search, Trash2, X } from "./icons";
import { PageHeader, pageBody } from "./PageHeader";
import { TYPE_LABEL, TypeIcon } from "./CreationCard";
import { Badge, Button, EmptyState, Segmented } from "./ui";
import { Mascot } from "./Mascot";
import type { Creation, CreationType } from "../lib/creations";

const FILTERS: { value: "all" | CreationType; label: string }[] = [
  { value: "all", label: "All" },
  { value: "html", label: "Web pages" },
  { value: "svg", label: "Pictures" },
  { value: "markdown", label: "Documents" },
];

const snippet = (c: Creation, n = 110) =>
  c.content
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);

const fmtDate = (t: number) => {
  const d = new Date(t);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return "Today";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};

/** The picture at the top of a card: a still render of the page or picture, or the start of the document. */
function Thumb({ c }: { c: Creation }) {
  if (c.type === "svg") {
    return (
      <div className="flex h-full items-center justify-center bg-[color-mix(in_srgb,var(--pm-hover)_55%,var(--pm-el))] p-5">
        <img alt="" draggable={false} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(c.content)}`} className="max-h-full max-w-full object-contain drop-shadow-sm" />
      </div>
    );
  }
  if (c.type === "html") {
    return (
      <div className="relative h-full overflow-hidden bg-white">
        {/* scripts off (empty sandbox): a still picture of the page, scaled down 2x */}
        <iframe
          title=""
          aria-hidden
          tabIndex={-1}
          sandbox=""
          srcDoc={c.content}
          className="pointer-events-none absolute left-0 top-0 h-[200%] w-[200%] origin-top-left scale-50 border-0"
        />
      </div>
    );
  }
  const title = (c.content.match(/^#+\s*(.+)$/m)?.[1] ?? "").trim();
  return (
    <div className="h-full bg-[color-mix(in_srgb,var(--pm-hover)_55%,var(--pm-el))] px-5 pt-4">
      <div className="h-full overflow-hidden rounded-t-[10px] border border-b-0 border-line bg-el px-4 pt-3 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
        {title && <div className="mb-1.5 truncate text-[12px] font-bold text-tx">{title}</div>}
        <div className="line-clamp-4 text-[10.5px] leading-[1.55] text-mu">{snippet(c, 260).replace(title, "").trim() || "Empty document"}</div>
      </div>
    </div>
  );
}

/** Everything the AI has made, in one place. */
export function CreationsPage({
  creations,
  chatTitles,
  onOpen,
  onPin,
  onDelete,
}: {
  creations: Creation[];
  chatTitles: Record<string, string>;
  onOpen: (c: Creation) => void;
  onPin: (c: Creation) => void;
  onDelete: (c: Creation) => void;
}) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | CreationType>("all");
  const [confirm, setConfirm] = useState<string | null>(null);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return creations.filter((c) => (filter === "all" || c.type === filter) && (!t || c.title.toLowerCase().includes(t) || c.content.toLowerCase().includes(t)));
  }, [creations, q, filter]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Creations"
        desc={creations.length ? `${creations.length} ${creations.length === 1 ? "thing" : "things"} made in your chats. Each one keeps its older versions.` : "Web pages, pictures and documents made in your chats."}
      />
      <div className="min-h-0 flex-1 overflow-y-auto pb-10">
        <div className={pageBody}>
          {creations.length > 0 && (
            <div className="mb-5 flex flex-wrap items-center gap-3 pt-1">
              <div className="relative min-w-[14rem] max-w-[22rem] flex-[1_1_16rem]">
                <span className="pointer-events-none absolute left-3.5 top-0 flex h-full items-center text-fa">
                  <Search size={16} />
                </span>
                <input
                  data-testid="creations-search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && setQ("")}
                  placeholder="Search creations"
                  className="field !pl-10 !pr-9"
                />
                {q && (
                  <span className="absolute right-1.5 top-0 flex h-full items-center">
                    <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="press flex h-7 w-7 items-center justify-center rounded-btn text-fa hover:bg-hover hover:text-tx">
                      <X size={14} />
                    </button>
                  </span>
                )}
              </div>
              <div className="hidden flex-1 md:block" />
              <Segmented size="sm" value={filter} options={FILTERS} onChange={setFilter} testIdPrefix="filter" />
            </div>
          )}

          {creations.length === 0 ? (
            <div data-testid="creations-empty" className="pt-[8vh]">
              <EmptyState icon={<Mascot state="idle" size={40} />} title="Nothing made yet">
                Ask the AI for a web page, a picture or a document, for example “Make me a page that counts down to my holiday”. It shows up here.
              </EmptyState>
            </div>
          ) : shown.length === 0 ? (
            <div data-testid="creations-empty">
              <EmptyState
                icon={<Mascot state="coding" size={40} />}
                title="No match"
                action={
                  <Button variant="secondary" onClick={() => { setQ(""); setFilter("all"); }}>
                    Show all creations
                  </Button>
                }
              >
                No creation matches {q.trim() ? `“${q.trim()}”` : "this filter"}.
              </EmptyState>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
              {shown.map((c) => (
                <div key={c.id} className="flex">
                <div
                  role="button"
                  tabIndex={0}
                  data-testid="creation-tile"
                  onClick={() => onOpen(c)}
                  onKeyDown={(e) => e.key === "Enter" && onOpen(c)}
                  className="lift group relative flex w-full cursor-pointer flex-col overflow-hidden rounded-card border border-line bg-el hover:border-line2 focus-visible:outline-2"
                >
                  <div className="h-36 shrink-0 overflow-hidden border-b border-line">
                    <Thumb c={c} />
                  </div>
                  <div className="flex flex-1 flex-col p-3.5">
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center text-mu">
                        <TypeIcon type={c.type} size={15} />
                      </span>
                      <div className="min-w-0 flex-1 truncate text-[14px] font-semibold leading-5 text-tx">{c.title}</div>
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-[12px] text-mu">
                      <Badge>{TYPE_LABEL[c.type]}</Badge>
                      <span className="tabular-nums">v{c.version}</span>
                      <span className="text-fa">·</span>
                      <span className="truncate">{fmtDate(c.updated_at)}</span>
                    </div>
                    <div className="mt-auto truncate pt-2.5 text-[12px] text-fa">
                      {c.chat_id && chatTitles[c.chat_id] ? `From “${chatTitles[c.chat_id]}”` : " "}
                    </div>
                  </div>
                  <div className="absolute right-2 top-2 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      aria-label={c.pinned ? "Unpin" : "Pin"}
                      title={c.pinned ? "Unpin" : "Pin to the top"}
                      data-testid="creation-pin"
                      onClick={() => onPin(c)}
                      className={`press flex h-8 w-8 items-center justify-center rounded-btn border border-line bg-el/95 shadow-pop backdrop-blur hover:bg-hover hover:text-tx ${
                        c.pinned ? "text-ac" : "text-mu opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
                      }`}
                    >
                      {c.pinned ? <PinOff size={15} /> : <Pin size={15} />}
                    </button>
                    {confirm === c.id ? (
                      <button
                        data-testid="creation-delete-confirm"
                        onClick={() => { setConfirm(null); onDelete(c); }}
                        onBlur={() => setConfirm(null)}
                        autoFocus
                        className="press flex h-8 animate-pop-in items-center rounded-btn bg-err px-3 text-[12.5px] font-semibold text-white shadow-pop hover:brightness-110"
                      >
                        Delete?
                      </button>
                    ) : (
                      <button
                        aria-label="Delete"
                        title="Delete"
                        data-testid="creation-delete"
                        onClick={() => setConfirm(c.id)}
                        className="press flex h-8 w-8 items-center justify-center rounded-btn border border-line bg-el/95 text-mu opacity-0 shadow-pop backdrop-blur hover:bg-errs hover:text-err group-focus-within:opacity-100 group-hover:opacity-100"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
