import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, Library, MessageSquare, MoreHorizontal, Plus, Trash2 } from "./icons";
import type { Chat, Collection, ModelInfo, Project } from "../lib/types";
import { formatBytes } from "./KnowledgePage";
import { pillPrimary, pillPrimaryStyle } from "./PageHeader";
import { inputCls } from "./Modal";

const pillGhost = "flex items-center gap-1.5 rounded-full border border-zinc-300 px-4 py-1.5 text-[13px] font-semibold transition hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800";

function when(ts: number) {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : new Date(ts).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** One project: its chats, the knowledge collections it reads (Files), and its instructions. */
export function ProjectPage({
  project,
  chats,
  collections,
  linked,
  models,
  onBack,
  onOpenChat,
  onNewChat,
  onLink,
  onOpenCollection,
  onSave,
  onEdit,
}: {
  project: Project;
  chats: Chat[];
  collections: Collection[];
  linked: string[];
  models: ModelInfo[];
  onBack: () => void;
  onOpenChat: (c: Chat) => void;
  onNewChat: () => void;
  onLink: (collectionId: string, on: boolean) => void;
  onOpenCollection: (collectionId: string) => void;
  onSave: (v: { instructions: string; model: string | null }) => void;
  onEdit: () => void;
}) {
  const [tab, setTab] = useState<"chats" | "files" | "instructions">("chats");
  const [instructions, setInstructions] = useState(project.instructions);
  const [model, setModel] = useState(project.model ?? "");
  const [picking, setPicking] = useState(false);
  const [savedAt, setSavedAt] = useState(false);
  useEffect(() => {
    setInstructions(project.instructions);
    setModel(project.model ?? "");
    setTab("chats");
  }, [project.id]);

  const mine = chats.filter((c) => c.project_id === project.id).sort((a, b) => b.updated_at - a.updated_at);
  const files = collections.filter((c) => linked.includes(c.id));
  const available = collections.filter((c) => !linked.includes(c.id));
  const dirty = instructions !== project.instructions || (model || null) !== project.model;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header data-tauri-drag-region className="flex h-14 shrink-0 items-center gap-3 px-7">
        <button onClick={onBack} aria-label="Back to Projects" title="Back to Projects" className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200">
          <ArrowLeft size={18} />
        </button>
        <h1 data-tauri-drag-region className="flex min-w-0 flex-1 items-center gap-2 truncate text-[15px] font-semibold">
          {project.icon && <span>{project.icon}</span>}
          {project.name}
        </h1>
        <button onClick={onEdit} aria-label="Edit project" title="Rename or delete" className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200">
          <MoreHorizontal size={18} />
        </button>
        <button className={pillPrimary} style={pillPrimaryStyle} onClick={onNewChat}>
          <Plus size={14} /> New chat in project
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-8 pt-2">
        <div className="mx-auto max-w-[860px]">
          <div className="mb-5 inline-flex rounded-full bg-zinc-200/70 p-1 text-[13px] font-semibold">
            {(["chats", "files", "instructions"] as const).map((t) => (
              <button key={t} data-testid={`tab-${t}`} onClick={() => setTab(t)} className={`rounded-full px-5 py-1.5 capitalize ${tab === t ? "bg-white shadow-sm" : "text-zinc-500"}`}>
                {t}
              </button>
            ))}
          </div>

          {tab === "chats" && (
            <div className="rounded-2xl border border-zinc-200 bg-white">
              {mine.map((c, i) => (
                <button key={c.id} data-testid="project-chat" onClick={() => onOpenChat(c)} className={`flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 ${i ? "border-t border-zinc-200" : ""}`}>
                  <MessageSquare size={16} className="shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{c.title}</span>
                    <span className="block text-xs text-zinc-500">Last message {when(c.updated_at)}</span>
                  </span>
                  <ChevronRight size={16} className="text-zinc-500" />
                </button>
              ))}
              {mine.length === 0 && <div className="px-5 py-8 text-center text-sm text-zinc-500">No chats in this project yet. Start one with the button above.</div>}
            </div>
          )}

          {tab === "files" && (
            <div>
              <p className="mb-4 text-sm text-zinc-600">Chats in this project can quote the collections below. Add documents to a collection in Knowledge and every project using it sees them.</p>
              <div className="rounded-2xl border border-zinc-200 bg-white">
                {files.map((c, i) => (
                  <div key={c.id} data-testid="project-file" className={`flex items-center gap-3 px-5 py-4 ${i ? "border-t border-zinc-200" : ""}`}>
                    <Library size={16} className="shrink-0 text-ember-500" />
                    <button onClick={() => onOpenCollection(c.id)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-[14px] font-semibold hover:underline">{c.name}</span>
                      <span className="block text-xs text-zinc-500">
                        {c.doc_count} {c.doc_count === 1 ? "document" : "documents"} · {formatBytes(c.bytes)}
                      </span>
                    </button>
                    <button onClick={() => onLink(c.id, false)} title="Remove from project" aria-label={`Remove ${c.name} from project`} className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                {files.length === 0 && <div className="px-5 py-8 text-center text-sm text-zinc-500">No collections added yet.</div>}
              </div>
              <div className="relative mt-4">
                <button className={pillGhost} onClick={() => setPicking((p) => !p)} data-testid="add-collection">
                  <Plus size={14} /> Add from Knowledge
                </button>
                {picking && (
                  <div className="absolute left-0 top-11 z-20 w-72 rounded-xl border border-zinc-200 bg-white p-1 text-sm shadow-xl dark:border-zinc-700 dark:bg-zinc-800">
                    {available.map((c) => (
                      <button key={c.id} className="block w-full truncate rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-700" onClick={() => { onLink(c.id, true); setPicking(false); }}>
                        {c.name} <span className="text-xs text-zinc-500">· {c.doc_count} docs</span>
                      </button>
                    ))}
                    {available.length === 0 && <div className="px-2.5 py-2 text-zinc-500">{collections.length ? "All collections are already added." : "No collections yet. Create one in Knowledge first."}</div>}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "instructions" && (
            <div>
              <p className="mb-3 text-sm text-zinc-600">Every chat in this project follows these instructions.</p>
              <textarea
                data-testid="instructions"
                className={`${inputCls} min-h-[220px]`}
                value={instructions}
                onChange={(e) => { setInstructions(e.target.value); setSavedAt(false); }}
                placeholder="e.g. You help me learn Spanish. Answer in simple Spanish and correct my mistakes."
              />
              <div className="mt-4 flex max-w-[360px] items-center gap-3 text-sm">
                <span className="shrink-0 font-medium">Default model</span>
                <select className={inputCls} value={model} onChange={(e) => { setModel(e.target.value); setSavedAt(false); }}>
                  <option value="">Use the app's default</option>
                  {models.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <button
                  className={pillPrimary}
                  style={pillPrimaryStyle}
                  disabled={!dirty}
                  onClick={() => { onSave({ instructions, model: model || null }); setSavedAt(true); }}
                >
                  Save
                </button>
                {savedAt && !dirty && <span className="text-xs text-emerald-600">Saved</span>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
