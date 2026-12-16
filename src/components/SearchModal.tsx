import { useEffect, useMemo, useRef, useState } from "react";
import { Folder, Library, MessageSquare, Search } from "./icons";
import type { Chat, Note, Project } from "../lib/types";
import * as db from "../lib/db";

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
      className="fixed inset-0 z-[60] flex items-start justify-center p-6 pt-[12vh] backdrop-blur-sm"
      style={{ background: "color-mix(in srgb, var(--color-zinc-950) 35%, transparent)" }}
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label="Search"
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[60vh] w-full max-w-[600px] flex-col overflow-hidden rounded-[20px] border border-zinc-200 bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-zinc-200 px-5 py-4">
          <Search size={18} />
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
            className="min-w-0 flex-1 !rounded-none bg-transparent text-[15px] outline-none placeholder:text-zinc-500"
          />
          <kbd className="rounded-md border border-zinc-300 px-1.5 text-[10.5px] text-zinc-500" style={{ fontFamily: "var(--font-mono)" }}>
            Esc
          </kbd>
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-2">
          {hits.map((h, i) => {
            const header = h.group !== lastGroup ? h.group : null;
            lastGroup = h.group;
            return (
              <div key={h.key}>
                {header && <div className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{header}</div>}
                <button
                  data-i={i}
                  onMouseMove={() => setSel(i)}
                  onClick={() => go(h)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${i === sel ? "bg-zinc-200" : ""}`}
                >
                  <span className="text-zinc-500">{h.icon}</span>
                  <span className="min-w-0 flex-1 truncate">{h.label}</span>
                  {i === sel && <span className="text-xs text-zinc-500">Open</span>}
                </button>
              </div>
            );
          })}
          {hits.length === 0 && <div className="px-3 py-8 text-center text-sm text-zinc-500">Nothing found for “{q}”.</div>}
        </div>
      </div>
    </div>
  );
}
