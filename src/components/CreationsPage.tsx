import { useMemo, useState } from "react";
import { Pin, PinOff, Search, Sparkles, Trash2 } from "./icons";
import { IconTile, PageHeader } from "./PageHeader";
import { TYPE_LABEL, TypeIcon } from "./CreationCard";
import type { Creation, CreationType } from "../lib/creations";

const FILTERS: { id: "all" | CreationType; label: string }[] = [
  { id: "all", label: "All" },
  { id: "html", label: "Web pages" },
  { id: "svg", label: "Pictures" },
  { id: "markdown", label: "Documents" },
];

const snippet = (c: Creation) =>
  c.content
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);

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
      <PageHeader title="Creations" />
      <div className="flex flex-wrap items-center gap-2 px-7 pb-3">
        <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800">
          <Search size={14} className="text-zinc-500" />
          <input
            data-testid="creations-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search creations"
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
          />
        </div>
        {FILTERS.map((f) => (
          <button
            key={f.id}
            data-testid={`filter-${f.id}`}
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium ${filter === f.id ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-8 pt-1">
        {shown.length === 0 ? (
          <div className="mx-auto mt-16 flex max-w-sm flex-col items-center gap-3 text-center text-sm text-zinc-500" data-testid="creations-empty">
            <IconTile><Sparkles size={18} /></IconTile>
            {creations.length === 0
              ? "Nothing here yet. Ask the AI to make a web page, a picture or a document and it will show up here."
              : "No creations match your search."}
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
            {shown.map((c) => (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                data-testid="creation-tile"
                onClick={() => onOpen(c)}
                onKeyDown={(e) => e.key === "Enter" && onOpen(c)}
                className="group relative flex cursor-pointer flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 transition hover:border-zinc-300 hover:shadow-sm dark:border-zinc-700 dark:bg-zinc-800/60"
              >
                <div className="flex items-center gap-3">
                  <IconTile><TypeIcon type={c.type} /></IconTile>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-semibold">{c.title}</div>
                    <div className="truncate text-xs text-zinc-500">
                      {TYPE_LABEL[c.type]} · v{c.version} · {new Date(c.updated_at).toLocaleDateString()}
                    </div>
                  </div>
                </div>
                <div className="line-clamp-3 min-h-[3.6em] text-[12.5px] leading-snug text-zinc-500">{snippet(c) || (c.type === "svg" ? "SVG picture" : "(empty)")}</div>
                {c.chat_id && chatTitles[c.chat_id] && <div className="truncate text-[11px] text-zinc-400">From “{chatTitles[c.chat_id]}”</div>}
                <div className="absolute right-3 top-3 flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    aria-label={c.pinned ? "Unpin" : "Pin"}
                    data-testid="creation-pin"
                    onClick={() => onPin(c)}
                    className={`rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-700 ${c.pinned ? "text-ember-500" : "opacity-0 group-hover:opacity-100"}`}
                  >
                    {c.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                  </button>
                  {confirm === c.id ? (
                    <button
                      data-testid="creation-delete-confirm"
                      onClick={() => { setConfirm(null); onDelete(c); }}
                      onBlur={() => setConfirm(null)}
                      autoFocus
                      className="rounded-full bg-red-500 px-2.5 py-0.5 text-xs font-semibold text-white"
                    >
                      Delete?
                    </button>
                  ) : (
                    <button aria-label="Delete" data-testid="creation-delete" onClick={() => setConfirm(c.id)} className="rounded-full p-1.5 text-zinc-500 opacity-0 hover:bg-zinc-200 group-hover:opacity-100 dark:hover:bg-zinc-700">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
