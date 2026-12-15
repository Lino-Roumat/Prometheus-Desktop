import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Modal, Field, inputCls, btnGhost, btnPrimary } from "./Modal";
import type { SavedPrompt } from "../lib/types";

export function PromptsDialog({
  prompts,
  initial,
  onSave,
  onDelete,
  onClose,
}: {
  prompts: SavedPrompt[];
  initial?: { title: string; content: string } | null;
  onSave: (p: { id?: string; title: string; content: string }) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<{ id?: string; title: string; content: string } | null>(initial ?? null);

  return (
    <Modal title="Saved prompts" onClose={onClose} wide>
      {editing ? (
        <>
          <Field label="Name" hint="Type / and part of this name in the message box to insert the prompt.">
            <input autoFocus className={inputCls} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="e.g. Summarize" />
          </Field>
          <Field label="Prompt">
            <textarea
              className={`${inputCls} min-h-[160px]`}
              value={editing.content}
              onChange={(e) => setEditing({ ...editing, content: e.target.value })}
              placeholder="e.g. Summarize the following text in 5 bullet points:"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setEditing(null)}>
              Back
            </button>
            <button
              className={btnPrimary}
              disabled={!editing.title.trim() || !editing.content.trim()}
              onClick={() => {
                onSave({ id: editing.id, title: editing.title.trim(), content: editing.content });
                setEditing(null);
              }}
            >
              Save prompt
            </button>
          </div>
        </>
      ) : (
        <>
          <button className={`${btnPrimary} mb-4 flex items-center gap-2`} onClick={() => setEditing({ title: "", content: "" })}>
            <Plus size={16} /> New prompt
          </button>
          {prompts.length === 0 && (
            <p className="py-6 text-center text-sm text-zinc-500">
              Save instructions you reuse often, then insert them by typing / in the message box.
            </p>
          )}
          <div className="space-y-2">
            {prompts.map((p) => (
              <div key={p.id} className="flex items-start gap-3 rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-700">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">/{p.title}</div>
                  <div className="line-clamp-2 text-sm text-zinc-500">{p.content}</div>
                </div>
                <button className="text-zinc-500 hover:text-zinc-200" title="Edit" onClick={() => setEditing(p)}>
                  <Pencil size={15} />
                </button>
                <button className="text-zinc-500 hover:text-red-500" title="Delete" onClick={() => onDelete(p.id)}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
