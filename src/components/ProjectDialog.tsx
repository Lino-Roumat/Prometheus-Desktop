import { useState } from "react";
import { Modal, Field, inputCls, btnGhost, btnPrimary } from "./Modal";
import type { ModelInfo, Project } from "../lib/types";

export function ProjectDialog({
  project,
  models,
  onSave,
  onDelete,
  onClose,
}: {
  project: Project | null;
  models: ModelInfo[];
  onSave: (v: { name: string; instructions: string; model: string | null }) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(project?.name ?? "");
  const [instructions, setInstructions] = useState(project?.instructions ?? "");
  const [model, setModel] = useState(project?.model ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <Modal title={project ? "Edit project" : "New project"} onClose={onClose}>
      <Field label="Name">
        <input autoFocus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Novel writing, Work, Study" />
      </Field>
      <Field label="Instructions" hint="Every chat in this project follows these instructions.">
        <textarea
          className={`${inputCls} min-h-[140px]`}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="e.g. You help me write a fantasy novel. Keep my characters' names and tone consistent."
        />
      </Field>
      <Field label="Default model" hint="New chats in this project start with this model.">
        <select className={inputCls} value={model} onChange={(e) => setModel(e.target.value)}>
          <option value="">Use the app's default</option>
          {models.map((m) => (
            <option key={m.name} value={m.name}>
              {m.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="mt-2 flex items-center gap-2">
        {project && onDelete && (
          confirmDelete ? (
            <button className="rounded-lg bg-red-600 px-3 py-2 text-sm text-white hover:bg-red-500" onClick={onDelete}>
              Confirm delete (chats are kept)
            </button>
          ) : (
            <button className="text-sm text-red-500 hover:underline" onClick={() => setConfirmDelete(true)}>
              Delete project
            </button>
          )
        )}
        <div className="flex-1" />
        <button className={btnGhost} onClick={onClose}>
          Cancel
        </button>
        <button
          className={btnPrimary}
          disabled={!name.trim()}
          onClick={() => onSave({ name: name.trim(), instructions, model: model || null })}
        >
          Save
        </button>
      </div>
    </Modal>
  );
}
