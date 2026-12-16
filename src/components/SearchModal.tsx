import { useEffect, useMemo, useRef, useState } from "react";
import { Folder, Library, MessageSquare, Search } from "./icons";
import type { Chat, Note, Project } from "../lib/types";
import * as db from "../lib/db";
import { SectionLabel } from "./ui";

type Hit = { key: string; group: "Chats" | "Knowledge" | "Projects"; label: string; icon: React.ReactNode; run: () => void };

/** The Ctrl+K window: one box that finds chats, notes (Knowledge) and projects. */
export function SearchModal({
  chats,
  notes,
  projects,
  onClose,
  onOpenChat,
  onOpenNote,
  onOpenProject,
}: {
  chats: Chat[];
  notes: Note[];
  projects: Project[];
  onClose: () => void;
  onOpenChat: (c: Chat) => void;
  onOpenNote: (n: Note) => void;
  onOpenProject: (p: Project) => void;
}) {
  const [q, setQ] = useState("");
  const [bodyHits, setBodyHits] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  // Chats whose messages (not just titles) contain the words.
  useEffect(() => {
    const t = q.trim();
    if (!t) {
      setBodyHits(new Set());
      return;
    }
    let stale = false;
    const h = setTimeout(() => {
      db.searchChats(t).then((ids) => !stale && setBodyHits(new Set(ids))).catch(() => {});
    }, 150);
    return () => {
      stale = true;
      clearTimeout(h);
    };
  }, [q]);

  const hits = useMemo<Hit[]>(() => {
    const t = q.trim().toLowerCase();
    const match = (s: string) => !t || s.toLowerCase().includes(t);
    const chatList = chats.filter((c) => match(c.title) || bodyHits.has(c.id)).slice(0, t ? 30 : 5);
    const noteList = notes.filter((n) => match(n.title) || (t && n.content.toLowerCase().includes(t))).slice(0, t ? 20 : 4);
    const projList = projects.filter((p) => match(p.name)).slice(0, t ? 20 : 4);
    return [
      ...chatList.map((c): Hit => ({ key: "c" + c.id, group: "Chats", label: c.title, icon: <MessageSquare size={16} />, run: () => onOpenChat(c) })),
      ...noteList.map((n): Hit => ({ key: "n" + n.id, group: "Knowledge", label: n.title || "Untitled note", icon: <Library size={16} />, run: () => onOpenNote(n) })),
      ...projList.map((p): Hit => ({ key: "p" + p.id, group: "Projects", label: p.name, icon: <Folder size={16} />, run: () => onOpenProject(p) })),
    ];
  }, [q, chats, notes, projects, bodyHits, onOpenChat, onOpenNote, onOpenProject]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const go = (h: Hit | undefined) => {
    if (!h) return;
    onClose();
    h.run();
  };

  let lastGroup = "";
  return (
    <div
      className="fixed inset-0 z-[60] flex animate-overlay-in items-start justify-center p-6 pt-[12vh] backdrop-blur-[2px]"
      style={{ background: "var(--pm-overlay)" }}
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label="Search"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[min(60vh,560px)] w-full max-w-[600px] animate-dialog-in flex-col overflow-hidden rounded-dialog border border-line bg-el text-tx shadow-dialog"
      >
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line pl-5 pr-4">
          <Search size={18} className="shrink-0 text-mu" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((i) => Math.min(hits.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") go(hits[sel]);
            }}
            placeholder="Search chats, knowledge and projects"
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-tx outline-none placeholder:text-fa"
          />
          <kbd>Esc</kbd>
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {hits.map((h, i) => {
            const header = h.group !== lastGroup ? h.group : null;
            lastGroup = h.group;
            const on = i === sel;
            return (
              <div key={h.key}>
                {header && <SectionLabel className="px-3 pb-1.5 pt-4">{header}</SectionLabel>}
                <button
                  data-i={i}
                  onMouseMove={() => setSel(i)}
                  onClick={() => go(h)}
                  className={`flex h-10 w-full items-center gap-3 rounded-item px-3 text-left text-[14px] transition-colors duration-75 ${on ? "bg-active text-tx" : "text-tx"}`}
                >
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center ${on ? "text-ac" : "text-mu"}`}>{h.icon}</span>
                  <span className="min-w-0 flex-1 truncate">{h.label}</span>
                  {on && (
                    <span className="flex shrink-0 items-center gap-2 text-[12px] font-medium text-mu">
                      Open <kbd>↵</kbd>
                    </span>
                  )}
                </button>
              </div>
            );
          })}
          {hits.length === 0 && (
            <div className="flex flex-col items-center px-6 py-10 text-center animate-fade-in">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-ctl bg-hover text-mu">
                <Search size={19} />
              </span>
              <div className="text-[14px] font-semibold">No results</div>
              <div className="mt-1 text-[13px] text-mu">Nothing found for “{q.trim()}”. Try another word.</div>
            </div>
          )}
        </div>
        <div className="flex h-10 shrink-0 items-center gap-4 border-t border-line bg-side px-5 text-[12px] text-mu">
          <span className="flex items-center gap-1.5"><kbd>↑</kbd><kbd>↓</kbd> to move</span>
          <span className="flex items-center gap-1.5"><kbd>↵</kbd> to open</span>
          <span className="flex items-center gap-1.5"><kbd>Esc</kbd> to close</span>
        </div>
      </div>
    </div>
  );
}
