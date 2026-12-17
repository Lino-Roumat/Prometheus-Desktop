import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, MessageSquare, NotebookPen, Search, Sparkles, X } from "./icons";
import { ProjectsIcon } from "./comet";
import type { Chat, Note, Project } from "../lib/types";
import type { Creation } from "../lib/creations";
import * as db from "../lib/db";
import { searchDocuments } from "../lib/knowledge";

type Group = "Chats" | "Projects" | "Documents" | "Creations";
type Filter = "all" | Group;
type Hit = { key: string; group: Group; label: string; meta?: string; icon: React.ReactNode; run: () => void };
type Doc = { id: string; collection_id: string; name: string; collection: string };

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "Chats", label: "Chats" },
  { id: "Projects", label: "Projects" },
  { id: "Documents", label: "Documents" },
  { id: "Creations", label: "Creations" },
];

const when = (t: number) => {
  const d = new Date(t < 1e12 ? t * 1000 : t);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

/** Search and Ctrl+K: one floating window over the current page. It never unmounts the page, so the draft,
 *  the page and its scroll position are exactly as they were when it closes. Focus goes back where it was. */
export function SearchModal({
  chats,
  notes,
  projects,
  creations,
  onClose,
  onOpenChat,
  onOpenNote,
  onOpenProject,
  onOpenDocument,
  onOpenCreation,
}: {
  chats: Chat[];
  notes: Note[];
  projects: Project[];
  creations: Creation[];
  onClose: () => void;
  onOpenChat: (c: Chat) => void;
  onOpenNote: (n: Note) => void;
  onOpenProject: (p: Project) => void;
  onOpenDocument: (d: { collectionId: string; docId: string }) => void;
  onOpenCreation: (c: Creation) => void;
}) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [bodyHits, setBodyHits] = useState<Set<string>>(new Set());
  const [docs, setDocs] = useState<Doc[]>([]);
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null);

  const close = (restore = true) => {
    onClose();
    const el = returnFocus.current;
    if (restore && el && document.contains(el)) setTimeout(() => el.focus({ preventScroll: true }), 0);
  };

  // Chats whose messages (not just titles) contain the words, and knowledge documents by name.
  useEffect(() => {
    const t = q.trim();
    let stale = false;
    const h = setTimeout(() => {
      if (t) db.searchChats(t).then((ids) => !stale && setBodyHits(new Set(ids))).catch(() => {});
      else setBodyHits(new Set());
      searchDocuments(t, t ? 20 : 4).then((d) => !stale && setDocs(d)).catch(() => !stale && setDocs([]));
    }, t ? 150 : 0);
    return () => {
      stale = true;
      clearTimeout(h);
    };
  }, [q]);

  const hits = useMemo<Hit[]>(() => {
    const t = q.trim().toLowerCase();
    const match = (s: string) => !t || s.toLowerCase().includes(t);
    const projectName = (id: string | null) => projects.find((p) => p.id === id)?.name;
    const chatList = chats.filter((c) => match(c.title) || bodyHits.has(c.id)).slice(0, t ? 30 : 6);
    const projList = projects.filter((p) => match(p.name)).slice(0, t ? 20 : 4);
    const noteList = notes.filter((n) => match(n.title) || (t && n.content.toLowerCase().includes(t))).slice(0, t ? 20 : 3);
    const creationList = creations.filter((c) => match(c.title) || match(c.type)).slice(0, t ? 20 : 4);
    const all: Hit[] = [
      ...chatList.map((c): Hit => ({
        key: "c" + c.id,
        group: "Chats",
        label: c.title,
        meta: [projectName(c.project_id), when(c.updated_at)].filter(Boolean).join(" · "),
        icon: <MessageSquare size={17} />,
        run: () => onOpenChat(c),
      })),
      ...projList.map((p): Hit => ({ key: "p" + p.id, group: "Projects", label: p.name, meta: `${chats.filter((c) => c.project_id === p.id).length} chats`, icon: <ProjectsIcon size={17} />, run: () => onOpenProject(p) })),
      ...docs.map((d): Hit => ({ key: "d" + d.id, group: "Documents", label: d.name, meta: d.collection, icon: <FileText size={17} />, run: () => onOpenDocument({ collectionId: d.collection_id, docId: d.id }) })),
      ...noteList.map((n): Hit => ({ key: "n" + n.id, group: "Documents", label: n.title || "Untitled note", meta: "Note", icon: <NotebookPen size={17} />, run: () => onOpenNote(n) })),
      ...creationList.map((c): Hit => ({ key: "k" + c.id, group: "Creations", label: c.title, meta: c.type, icon: <Sparkles size={17} />, run: () => onOpenCreation(c) })),
    ];
    return filter === "all" ? all : all.filter((h) => h.group === filter);
  }, [q, filter, chats, notes, projects, creations, docs, bodyHits, onOpenChat, onOpenNote, onOpenProject, onOpenDocument, onOpenCreation]);

  useEffect(() => setSel(0), [q, filter]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const go = (h: Hit | undefined) => {
    if (!h) return;
    close(false);
    h.run();
  };

  let lastGroup = "";
  return (
    <div
      className="fixed inset-0 z-[60] flex animate-overlay-in items-start justify-center px-6 pt-[10vh]"
      style={{ background: "var(--pm-overlay)" }}
      onMouseDown={() => close()}
    >
      <div
        role="dialog"
        aria-label="Search"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[70vh] w-full max-w-[800px] animate-dialog-in flex-col overflow-hidden rounded-dialog border border-line bg-el text-tx shadow-dialog"
      >
        <div className="flex h-14 shrink-0 items-center gap-3 pl-5 pr-3">
          <Search size={19} className="shrink-0 text-mu" />
          <input
            ref={inputRef}
            autoFocus
            value={q}
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-activedescendant={hits[sel] ? `sr-${hits[sel].key}` : undefined}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((i) => Math.min(hits.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(hits[sel]);
              }
            }}
            placeholder="Search chats, projects, documents and creations"
            className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-tx outline-none placeholder:text-fa"
          />
          {q ? (
            <button
              type="button"
              aria-label="Clear search"
              data-testid="search-clear"
              onClick={() => {
                setQ("");
                inputRef.current?.focus();
              }}
              className="press flex h-8 items-center gap-1.5 rounded-btn px-2 text-[12.5px] font-medium text-mu hover:bg-hover hover:text-tx"
            >
              <X size={14} /> Clear
            </button>
          ) : (
            <kbd>Esc</kbd>
          )}
        </div>
        <div className="flex shrink-0 gap-1.5 border-b border-line px-4 pb-3" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              data-testid={`search-filter-${f.id}`}
              onClick={() => {
                setFilter(f.id);
                inputRef.current?.focus();
              }}
              className={`press h-7 rounded-btn border px-2.5 text-[12.5px] font-medium ${
                filter === f.id ? "border-transparent bg-acs text-ac" : "border-line text-mu hover:bg-hover hover:text-tx"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div ref={listRef} id="search-results" role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {hits.map((h, i) => {
            const header = h.group !== lastGroup ? h.group : null;
            lastGroup = h.group;
            const on = i === sel;
            return (
              <div key={h.key}>
                {header && <div className="px-3 pb-1 pt-3.5 text-[12px] font-semibold text-fa">{header}</div>}
                <button
                  id={`sr-${h.key}`}
                  role="option"
                  aria-selected={on}
                  data-i={i}
                  tabIndex={-1}
                  onMouseMove={() => setSel(i)}
                  onClick={() => go(h)}
                  className={`flex h-11 w-full items-center gap-3 rounded-ctl px-3 text-left text-[14px] transition-colors duration-75 ${on ? "bg-active text-tx" : "text-tx"}`}
                >
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center ${on ? "text-tx" : "text-mu"}`}>{h.icon}</span>
                  <span className="min-w-0 flex-1 truncate">{h.label}</span>
                  {h.meta && <span className="max-w-[40%] shrink-0 truncate text-[12.5px] capitalize text-fa">{h.meta}</span>}
                  <span className={`shrink-0 ${on ? "" : "invisible"}`} aria-hidden>
                    <kbd>↵</kbd>
                  </span>
                </button>
              </div>
            );
          })}
          {hits.length === 0 && (
            <div className="flex animate-fade-in flex-col items-center px-6 py-12 text-center" data-testid="search-empty">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-ctl bg-hover text-mu">
                <Search size={19} />
              </span>
              <div className="text-[14px] font-semibold">{q.trim() ? "No results" : "Nothing here yet"}</div>
              <div className="mt-1 text-[13px] text-mu">
                {q.trim() ? <>Nothing found for “{q.trim()}”{filter !== "all" ? ` in ${filter.toLowerCase()}` : ""}. Try another word{filter !== "all" ? " or show all results" : ""}.</> : "Your chats, projects, documents and creations will show up here."}
              </div>
              {q.trim() && filter !== "all" && (
                <button onClick={() => setFilter("all")} className="press mt-3 h-8 rounded-btn border border-line px-3 text-[13px] font-medium hover:bg-hover">
                  Show all results
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex h-10 shrink-0 items-center gap-4 border-t border-line px-5 text-[12px] text-mu">
          <span className="flex items-center gap-1.5"><kbd>↑</kbd><kbd>↓</kbd> to move</span>
          <span className="flex items-center gap-1.5"><kbd>↵</kbd> to open</span>
          <span className="flex items-center gap-1.5"><kbd>Esc</kbd> to close</span>
        </div>
      </div>
    </div>
  );
}
