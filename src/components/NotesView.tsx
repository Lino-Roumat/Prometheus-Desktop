import { useEffect, useState } from "react";
import { Check, Copy, NotebookPen, Pencil, Plus, Trash2 } from "lucide-react";
import { Markdown } from "./Markdown";
import type { Note } from "../lib/types";
import { IconBtn } from "./ui";

/** Notes: answers saved from chats, plus your own notes. First step toward the knowledge base. */
export function NotesView({
  notes,
  onSave,
  onDelete,
  onOpenChat,
}: {
  notes: Note[];
  onSave: (n: { id?: string; title: string; content: string; source_chat_id: string | null }) => Promise<string>;
  onDelete: (id: string) => void;
  onOpenChat: (chatId: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(notes[0]?.id ?? null);
  const [editing, setEditing] = useState<{ id?: string; title: string; content: string } | null>(null);
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState(false);
  const note = notes.find((n) => n.id === selected) ?? null;
  const list = notes.filter((n) => (n.title + n.content).toLowerCase().includes(q.toLowerCase()));

  useEffect(() => {
    if (!selected && notes.length) setSelected(notes[0].id);
  }, [notes, selected]);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-72 shrink-0 flex-col border-r border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-2 p-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search notes"
            className="flex-1 rounded-lg bg-zinc-200/60 px-2.5 py-1.5 text-sm outline-none placeholder:text-zinc-500 dark:bg-zinc-800/70"
          />
          <IconBtn label="New note" onClick={() => setEditing({ title: "", content: "" })}>
            <Plus size={16} />
          </IconBtn>
        </div>
        <div className="flex-1 overflow-y-auto px-2 pb-2">
          {list.map((n) => (
            <button
              key={n.id}
              onClick={() => {
                setSelected(n.id);
                setEditing(null);
              }}
              className={`mb-0.5 block w-full rounded-lg px-3 py-2 text-left ${
                n.id === selected ? "bg-zinc-200 dark:bg-zinc-800" : "hover:bg-zinc-200/60 dark:hover:bg-zinc-800/60"
              }`}
            >
              <div className="truncate text-sm font-medium">{n.title}</div>
              <div className="truncate text-xs text-zinc-500">{new Date(n.updated_at).toLocaleDateString()}</div>
            </button>
          ))}
          {notes.length === 0 && (
            <div className="px-3 py-8 text-center text-sm text-zinc-500">
              <NotebookPen className="mx-auto mb-2" size={22} />
              No notes yet. Click "Save to Notes" under any answer, or create one with +.
            </div>
          )}
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
        {editing ? (
          <div className="mx-auto max-w-3xl p-6">
            <input
              autoFocus
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              placeholder="Title"
              className="mb-3 w-full bg-transparent text-2xl font-semibold outline-none placeholder:text-zinc-500"
            />
            <textarea
              value={editing.content}
              onChange={(e) => setEditing({ ...editing, content: e.target.value })}
              placeholder="Write your note… (Markdown works)"
              className="min-h-[420px] w-full resize-y rounded-xl border border-zinc-300 bg-transparent p-4 text-[15px] leading-relaxed outline-none focus:border-ember-400 dark:border-zinc-700"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button onClick={() => setEditing(null)} className="rounded-lg px-4 py-2 text-sm hover:bg-zinc-200 dark:hover:bg-zinc-800">
                Cancel
              </button>
              <button
                disabled={!editing.title.trim()}
                onClick={async () => {
                  const id = await onSave({ ...editing, title: editing.title.trim(), source_chat_id: note && note.id === editing.id ? note.source_chat_id : null });
                  setSelected(id);
                  setEditing(null);
                }}
                className="rounded-lg bg-ember-500 px-4 py-2 text-sm font-medium text-white hover:bg-ember-400 disabled:opacity-40"
              >
                Save note
              </button>
            </div>
          </div>
        ) : note ? (
          <div className="mx-auto max-w-3xl p-6">
            <div className="mb-4 flex items-start gap-2">
              <h1 className="flex-1 text-2xl font-semibold">{note.title}</h1>
              <IconBtn
                label={copied ? "Copied" : "Copy"}
                onClick={() => {
                  navigator.clipboard.writeText(note.content);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
              </IconBtn>
              <IconBtn label="Edit" onClick={() => setEditing(note)}>
                <Pencil size={15} />
              </IconBtn>
              <IconBtn
                label="Delete note"
                onClick={() => {
                  onDelete(note.id);
                  setSelected(null);
                }}
              >
                <Trash2 size={15} />
              </IconBtn>
            </div>
            {note.source_chat_id && (
              <button onClick={() => onOpenChat(note.source_chat_id!)} className="mb-4 text-xs text-ember-400 hover:underline">
                Open the chat this came from
              </button>
            )}
            <div className="prose prose-zinc max-w-none dark:prose-invert">
              <Markdown text={note.content} />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
