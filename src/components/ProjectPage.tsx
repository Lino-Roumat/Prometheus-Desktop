import { modelLabel } from "../lib/providers";
import { useEffect, useState } from "react";
import { Check, ChevronRight, Library, MessageSquare, MoreHorizontal, Plus, Trash2 } from "./icons";
import type { Chat, Collection, ModelInfo, Project } from "../lib/types";
import { formatBytes } from "./KnowledgePage";
import { PageHeader, pageBody } from "./PageHeader";
import { Button, IconBtn, IconTile, MenuItem, MenuLabel, Popover, Segmented } from "./ui";

/** A bordered list with clean rows (chats, linked collections). */
const listBox = "overflow-hidden rounded-card border border-line bg-el";
const rowBase = "group flex h-16 w-full items-center gap-3 pl-3.5 pr-3 text-left transition-colors duration-100";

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
      <PageHeader
        title={project.name}
        onBack={onBack}
        backLabel="Back to Projects"
        leading={project.icon ? <span className="flex h-7 w-7 shrink-0 items-center justify-center text-[18px] leading-none">{project.icon}</span> : null}
      >
        <IconBtn label="Edit project" tip="bottom" onClick={onEdit}>
          <MoreHorizontal size={17} />
        </IconBtn>
        <Button variant="primary" icon={<Plus size={15} />} onClick={onNewChat}>
          New chat in project
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto pb-10 pt-1">
        <div className={pageBody}>
        <div>
          <div className="mb-5">
            <Segmented
              value={tab}
              onChange={setTab}
              testIdPrefix="tab"
              options={[
                { value: "chats", label: `Chats${mine.length ? ` · ${mine.length}` : ""}` },
                { value: "files", label: `Files${files.length ? ` · ${files.length}` : ""}` },
                { value: "instructions", label: "Instructions" },
              ]}
            />
          </div>

          {tab === "chats" && (
            <div key="chats" className="animate-fade-in">
              {mine.length > 0 ? (
                <div className={listBox}>
                  {mine.map((c, i) => (
                    <button key={c.id} data-testid="project-chat" onClick={() => onOpenChat(c)} className={`${rowBase} hover:bg-hover ${i ? "border-t border-line" : ""}`}>
                      <IconTile size="sm" tone="neutral">
                        {c.icon ? <span className="leading-none">{c.icon}</span> : <MessageSquare size={15} />}
                      </IconTile>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold leading-5 text-tx">{c.title}</span>
                        <span className="block text-[12.5px] leading-5 text-mu">Last message {when(c.updated_at)}</span>
                      </span>
                      <ChevronRight size={16} className="shrink-0 text-fa transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-mu" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className={`${listBox} px-5 py-10 text-center text-[13px] text-mu`}>No chats in this project yet. Start one with the button above.</div>
              )}
            </div>
          )}

          {tab === "files" && (
            <div key="files" className="animate-fade-in">
              <p className="mb-4 max-w-[40rem] text-[13px] leading-relaxed text-mu">Chats in this project can quote the collections below. Add documents to a collection in Knowledge and every project using it sees them.</p>
              {files.length > 0 ? (
                <div className={listBox}>
                  {files.map((c, i) => (
                    <div key={c.id} data-testid="project-file" className={`${rowBase} hover:bg-hover ${i ? "border-t border-line" : ""}`}>
                      <IconTile size="sm">{c.icon ? <span className="leading-none">{c.icon}</span> : <Library size={15} />}</IconTile>
                      <button onClick={() => onOpenCollection(c.id)} className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-[14px] font-semibold leading-5 text-tx group-hover:text-ac">{c.name}</span>
                        <span className="block text-[12.5px] leading-5 text-mu">
                          {c.doc_count} {c.doc_count === 1 ? "document" : "documents"} · {formatBytes(c.bytes)}
                        </span>
                      </button>
                      <IconBtn size="sm" label={`Remove ${c.name} from project`} onClick={() => onLink(c.id, false)}>
                        <Trash2 size={15} />
                      </IconBtn>
                    </div>
                  ))}
                </div>
              ) : (
                <div className={`${listBox} px-5 py-10 text-center text-[13px] text-mu`}>No collections added yet.</div>
              )}
              <div className="mt-4">
                <Popover
                  open={picking}
                  onOpenChange={setPicking}
                  className="w-72"
                  trigger={(toggle) => (
                    <Button variant="secondary" icon={<Plus size={15} />} onClick={toggle} data-testid="add-collection">
                      Add from Knowledge
                    </Button>
                  )}
                >
                  <MenuLabel>Collections</MenuLabel>
                  <div className="max-h-64 overflow-y-auto">
                    {available.map((c) => (
                      <MenuItem
                        key={c.id}
                        icon={<Library size={15} />}
                        label={<span className="block truncate">{c.name}</span>}
                        hint={`${c.doc_count} docs`}
                        onClick={() => { onLink(c.id, true); setPicking(false); }}
                      />
                    ))}
                  </div>
                  {available.length === 0 && <div className="px-2.5 pb-2 pt-1 text-[13px] leading-relaxed text-mu">{collections.length ? "All collections are already added." : "No collections yet. Create one in Knowledge first."}</div>}
                </Popover>
              </div>
            </div>
          )}

          {tab === "instructions" && (
            <div key="instructions" className="animate-fade-in">
              <p className="mb-3 text-[13px] text-mu">Every chat in this project follows these instructions.</p>
              <textarea
                data-testid="instructions"
                className="field min-h-[14rem]"
                value={instructions}
                onChange={(e) => { setInstructions(e.target.value); setSavedAt(false); }}
                placeholder="e.g. You help me learn Spanish. Answer in simple Spanish and correct my mistakes."
              />
              <div className="mt-4 flex items-center gap-4 rounded-card border border-line bg-el px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-tx">Default model</div>
                  <div className="text-[12.5px] text-mu">Used for new chats in this project</div>
                </div>
                <div className="w-60 shrink-0">
                <select className="field" value={model} onChange={(e) => { setModel(e.target.value); setSavedAt(false); }}>
                  <option value="">Use the app's default</option>
                  {models.map((m) => (
                    <option key={m.name} value={m.name}>
                      {modelLabel(m)}
                    </option>
                  ))}
                </select>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <Button variant="primary" size="lg" disabled={!dirty} onClick={() => { onSave({ instructions, model: model || null }); setSavedAt(true); }}>
                  Save
                </Button>
                {savedAt && !dirty && (
                  <span className="flex animate-fade-in items-center gap-1 text-[12.5px] font-semibold text-ok">
                    <Check size={14} /> Saved
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
