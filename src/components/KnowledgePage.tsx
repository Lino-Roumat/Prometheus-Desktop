import { useState } from "react";
import { Library, Plus, Search, Check } from "./icons";
import type { Note } from "../lib/types";
import { IconTile, PageHeader, pillPrimary, pillPrimaryStyle } from "./PageHeader";

/** Knowledge home: a card for each collection. Today the only collection is your notes; document collections come next. */
export function KnowledgePage({ notes, onOpenNotes }: { notes: Note[]; onOpenNotes: () => void }) {
  const [q, setQ] = useState("");
  const [soon, setSoon] = useState(false);
  const bytes = notes.reduce((n, x) => n + x.title.length + x.content.length, 0);
  const size = bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
  const showNotes = "notes saved answers".includes(q.trim().toLowerCase()) || "notes".includes(q.trim().toLowerCase());
  const comingSoon = () => {
    setSoon(true);
    setTimeout(() => setSoon(false), 4000);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="Knowledge">
        <button className={pillPrimary} style={pillPrimaryStyle} onClick={comingSoon}>
          <Plus size={14} /> New collection
        </button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-8 pt-2">
        <div className="flex max-w-[420px] items-center gap-2.5 rounded-full border border-zinc-300 px-4 py-2.5">
          <Search size={15} className="text-zinc-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search collections"
            className="min-w-0 flex-1 !rounded-none bg-transparent text-sm outline-none placeholder:text-zinc-500"
          />
        </div>
        {soon && (
          <div className="mt-4 max-w-[640px] rounded-2xl bg-ember-500/10 px-4 py-3 text-sm text-ember-600">
            Collections of your own files (PDF, Word, text) are coming in the next release. For now your notes and saved answers live here.
          </div>
        )}
        <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
          {showNotes && (
            <button onClick={onOpenNotes} className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 text-left transition hover:border-zinc-300 hover:shadow-sm">
              <div className="flex items-start gap-3">
                <IconTile>
                  <Library size={18} />
                </IconTile>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold">Notes</div>
                  <div className="text-xs text-zinc-500">
                    {notes.length} {notes.length === 1 ? "note" : "notes"} · {size}
                  </div>
                </div>
              </div>
              <span className="flex w-fit items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600">
                <Check size={11} /> Ready
              </span>
            </button>
          )}
          <button
            onClick={comingSoon}
            className="flex min-h-[110px] items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-300 text-sm text-zinc-500 transition hover:border-zinc-400 hover:text-zinc-700"
          >
            <Plus size={16} /> New collection
          </button>
        </div>
      </div>
    </div>
  );
}
