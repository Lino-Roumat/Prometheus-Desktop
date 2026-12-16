import { useState } from "react";
import { BookMarked, Pencil, Plus, Trash2 } from "./icons";
import { Modal, Field } from "./Modal";
import { Button, EmptyState, IconBtn } from "./ui";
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
    <Modal
      title={editing ? (editing.id ? "Edit prompt" : "New prompt") : "Saved prompts"}
      desc={editing ? undefined : "Instructions you reuse often. Type / in the message box to insert one."}
      onClose={onClose}
      wide
      footer={
        editing ? (
          <>
            <Button variant="ghost" size="lg" onClick={() => setEditing(null)}>
              Back
            </Button>
            <Button
              variant="primary"
              size="lg"
              disabled={!editing.title.trim() || !editing.content.trim()}
              onClick={() => {
                onSave({ id: editing.id, title: editing.title.trim(), content: editing.content });
                setEditing(null);
              }}
            >
              Save prompt
            </Button>
          </>
        ) : (
          <Button variant="primary" size="lg" icon={<Plus size={16} />} onClick={() => setEditing({ title: "", content: "" })}>
            New prompt
          </Button>
        )
      }
    >
      {editing ? (
        <div className="animate-fade-in">
          <Field label="Name" hint="Type / and part of this name in the message box to insert the prompt.">
            <input autoFocus className="field" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="e.g. Summarize" />
          </Field>
          <Field label="Prompt">
            <textarea
              className="field min-h-[160px]"
              value={editing.content}
              onChange={(e) => setEditing({ ...editing, content: e.target.value })}
              placeholder="e.g. Summarize the following text in 5 bullet points:"
            />
          </Field>
        </div>
      ) : (
        <>
          {prompts.length === 0 && (
            <EmptyState icon={<BookMarked size={22} />} title="No saved prompts yet">
              Save instructions you reuse often, then insert them by typing / in the message box.
            </EmptyState>
          )}
          <div className="space-y-2">
            {prompts.map((p) => (
              <div key={p.id} className="group flex items-center gap-3 rounded-card border border-line bg-el py-2.5 pl-4 pr-2 transition-colors hover:border-line2">
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-tx">/{p.title}</div>
                  <div className="line-clamp-2 text-[12.5px] leading-relaxed text-mu">{p.content}</div>
                </div>
                <IconBtn size="sm" label="Edit" onClick={() => setEditing(p)}>
                  <Pencil size={15} />
                </IconBtn>
                <IconBtn size="sm" label="Delete" className="hover:!bg-errs hover:!text-err" onClick={() => onDelete(p.id)}>
                  <Trash2 size={15} />
                </IconBtn>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
