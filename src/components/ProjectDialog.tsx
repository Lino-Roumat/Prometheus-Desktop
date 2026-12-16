import { modelLabel } from "../lib/providers";
import { useState } from "react";
import { Modal, Field } from "./Modal";
import { Button } from "./ui";
import { Trash2 } from "./icons";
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
    <Modal
      title={project ? "Edit project" : "New project"}
      desc={project ? undefined : "A project keeps related chats together, with shared instructions and files."}
      onClose={onClose}
      footer={
        <>
          {project && onDelete && (
            confirmDelete ? (
              <Button variant="danger" size="lg" icon={<Trash2 size={15} />} onClick={onDelete}>
                Confirm delete (chats are kept)
              </Button>
            ) : (
              <Button variant="ghost" size="lg" className="!text-err hover:!bg-errs" onClick={() => setConfirmDelete(true)}>
                Delete project
              </Button>
            )
          )}
          <div className="flex-1" />
          <Button variant="ghost" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" disabled={!name.trim()} onClick={() => onSave({ name: name.trim(), instructions, model: model || null })}>
            {project ? "Save" : "Create project"}
          </Button>
        </>
      }
    >
      <Field label="Name">
        <input autoFocus className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Novel writing, Work, Study" />
      </Field>
      <Field label="Instructions" hint="Every chat in this project follows these instructions.">
        <textarea
          className="field min-h-[140px]"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="e.g. You help me write a fantasy novel. Keep my characters' names and tone consistent."
        />
      </Field>
      <Field label="Default model" hint="New chats in this project start with this model.">
        <select className="field" value={model} onChange={(e) => setModel(e.target.value)}>
          <option value="">Use the app's default</option>
          {models.map((m) => (
            <option key={m.name} value={m.name}>
              {modelLabel(m)}
            </option>
          ))}
        </select>
      </Field>
    </Modal>
  );
}
