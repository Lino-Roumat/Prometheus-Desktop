import { useEffect, useState } from "react";
import { Check, Copy, MessageSquare, NotebookPen, Pencil, Plus, Trash2 } from "./icons";
import { Markdown } from "./Markdown";
import type { Note } from "../lib/types";
import { Button, EmptyState, IconBtn, SearchField } from "./ui";
import { play } from "../lib/sound";

const dateLabel = (ts: number) => {
  const d = new Date(ts);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};

/** Notes: answers saved from chats, plus your own notes. A list on the left, the note (or its editor) on the right. */
export function NotesView({
  notes,
  focus,
  onFocusHandled,
  onSave,
  onDelete,
  onOpenChat,
}: {
  notes: Note[];
  focus?: { id: string } | null;
  onFocusHandled?: () => void;
  onSave: (n: { id?: string; title: string; content: string; source_chat_id: string | null }) => Promise<string>;
  onDelete: (id: string) => void;
  onOpenChat: (chatId: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(focus?.id ?? notes[0]?.id ?? null);
  const [editing, setEditing] = useState<{ id?: string; title: string; content: string } | null>(null);
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState(false);
  const note = notes.find((n) => n.id === selected) ?? null;
  const list = notes.filter((n) => (n.title + n.content).toLowerCase().includes(q.toLowerCase()));
  const startNew = () => setEditing({ title: "", content: "" });

  useEffect(() => {
    if (!selected && notes.length) setSelected(notes[0].id);
  }, [notes, selected]);

  useEffect(() => {
    if (focus) { setSelected(focus.id); setEditing(null); setQ(""); onFocusHandled?.(); }
  }, [focus, onFocusHandled]);

  return (
    <div className="flex min-h-0 flex-1 border-t border-line">
      <div className="flex w-[18rem] shrink-0 flex-col border-r border-line bg-side/60">
        <div className="flex items-center gap-1.5 px-3 pb-2 pt-3">
          <SearchField value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search notes" className="flex-1" />
          <IconBtn label="New note" tip="bottom" onClick={startNew}>
            <Plus size={17} />
          </IconBtn>
        </div>
        <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
          {list.map((n) => (
            <button
              key={n.id}
              onClick={() => {
                setSelected(n.id);
                setEditing(null);
              }}
              aria-current={n.id === selected && !editing ? "true" : undefined}
              className={`block w-full rounded-item px-3 py-2 text-left transition-colors duration-100 ${n.id === selected && !editing ? "bg-active" : "hover:bg-hover"}`}
            >
              <div className="truncate text-[13.5px] font-semibold leading-5 text-tx">{n.title}</div>
              <div className="flex items-center gap-1.5 text-[12px] leading-5 text-mu">
                <span className="shrink-0 tabular-nums">{dateLabel(n.updated_at)}</span>
                {n.content && <span className="truncate text-fa">· {n.content.replace(/[#*_`>]/g, "").slice(0, 80)}</span>}
              </div>
            </button>
          ))}
          {notes.length > 0 && list.length === 0 && <div className="px-3 py-6 text-center text-[12.5px] text-mu">No note matches “{q.trim()}”.</div>}
          {notes.length === 0 && (
            <EmptyState icon={<NotebookPen size={22} />} title="No notes yet" className="!px-3 !py-10">
              Click “Save to Notes” under any answer, or create one with +.
            </EmptyState>
          )}
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
        {editing ? (
          <div key={editing.id ?? "new"} className="mx-auto max-w-[46rem] animate-fade-in px-8 py-7">
            <input
              autoFocus
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              placeholder="Title"
              className="mb-4 w-full bg-transparent text-[24px] font-semibold tracking-[-0.01em] text-tx outline-none placeholder:text-fa"
            />
            <textarea
              value={editing.content}
              onChange={(e) => setEditing({ ...editing, content: e.target.value })}
              placeholder="Write your note… (Markdown works)"
              className="field min-h-[26rem] !text-[15px]"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" size="lg" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="lg"
                disabled={!editing.title.trim()}
                onClick={async () => {
                  const id = await onSave({ ...editing, title: editing.title.trim(), source_chat_id: note && note.id === editing.id ? note.source_chat_id : null });
                  setSelected(id);
                  setEditing(null);
                }}
              >
                Save note
              </Button>
            </div>
          </div>
        ) : note ? (
          <div key={note.id} className="mx-auto max-w-[46rem] animate-fade-in px-8 py-7">
            <div className="mb-1 flex items-start gap-1">
              <h1 className="min-w-0 flex-1 break-words text-[24px] font-semibold leading-9 tracking-[-0.01em] text-tx">{note.title}</h1>
              <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                <IconBtn
                  label={copied ? "Copied" : "Copy"}
                  tip="bottom"
                  onClick={() => {
                    navigator.clipboard.writeText(note.content);
                    play("copy");
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? <Check size={16} className="text-ok" /> : <Copy size={16} />}
                </IconBtn>
                <IconBtn label="Edit" tip="bottom" onClick={() => setEditing(note)}>
                  <Pencil size={16} />
                </IconBtn>
                <IconBtn
                  label="Delete note"
                  tip="bottom"
                  onClick={() => {
                    play("delete");
                    onDelete(note.id);
                    setSelected(null);
                  }}
                >
                  <Trash2 size={16} />
                </IconBtn>
              </div>
            </div>
            <div className="mb-6 flex items-center gap-3 text-[12.5px] text-mu">
              <span>Updated {dateLabel(note.updated_at)}</span>
              {note.source_chat_id && (
                <button onClick={() => onOpenChat(note.source_chat_id!)} className="press flex h-7 items-center gap-1.5 rounded-pill border border-line2 bg-el px-2.5 font-semibold text-mu hover:border-ac/50 hover:text-ac">
                  <MessageSquare size={13} /> Open the chat this came from
                </button>
              )}
            </div>
            <div className="prose max-w-none text-[15px]">
              <Markdown text={note.content} />
            </div>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center">
            <EmptyState
              icon={<NotebookPen size={22} />}
              title={notes.length ? "Pick a note" : "Your notes live here"}
              action={
                <Button variant="primary" icon={<Plus size={15} />} onClick={startNew}>
                  New note
                </Button>
              }
            >
              {notes.length ? "Choose a note on the left to read it, or write a new one." : "Save answers you want to keep, or write your own notes in Markdown."}
            </EmptyState>
          </div>
        )}
      </div>
    </div>
  );
}
