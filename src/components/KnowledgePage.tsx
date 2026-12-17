import { useEffect, useRef, useState } from "react";
import { Check, ClipboardList, FileText, Library, MessageSquare, MoreHorizontal, NotebookPen, Pencil, Plus, ScrollText, Trash2, Upload, Sparkles } from "./icons";
import { ProjectsIcon } from "./comet";
import type { Collection, KDocument, Note } from "../lib/types";
import * as kb from "../lib/knowledge";
import { PageHeader, pageBody } from "./PageHeader";
import { Modal, Field } from "./Modal";
import { Badge, Button, IconBtn, IconTile, MenuItem, Popover, Progress, SearchField, SectionLabel, Segmented, Divider } from "./ui";

export const formatBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`);

export type KnowledgeFocus = { collectionId: string; docId?: string; passage?: string } | null;

/** One card on the Knowledge and Projects pages: icon tile, title, meta line, then a footer (status). */
export function LibraryCard({
  icon,
  title,
  meta,
  footer,
  onClick,
  testId,
  corner,
}: {
  icon: React.ReactNode;
  title: string;
  meta: React.ReactNode;
  footer?: React.ReactNode;
  onClick: () => void;
  testId?: string;
  corner?: React.ReactNode;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={testId}
      onClick={onClick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
      className="lift group relative flex min-h-[8.5rem] cursor-pointer flex-col justify-between gap-4 rounded-card border border-line bg-el p-4 text-left hover:border-line2"
    >
      <div className="flex items-center gap-3 pr-8">
        <IconTile>{icon}</IconTile>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold leading-5 text-tx">{title}</div>
          <div className="truncate text-[12.5px] leading-5 text-mu">{meta}</div>
        </div>
      </div>
      {footer && <div className="flex items-center gap-2">{footer}</div>}
      {corner && <div className="absolute right-2.5 top-2.5">{corner}</div>}
    </div>
  );
}

/** The dashed "New …" card that ends a card grid. */
export function NewCard({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="press group flex min-h-[8.5rem] items-center justify-center gap-2 rounded-card border border-dashed border-line2 text-[13.5px] font-semibold text-mu hover:border-ac hover:bg-acs hover:text-ac"
    >
      <Plus size={16} className="transition-transform duration-200 group-hover:rotate-90" /> {label}
    </button>
  );
}

const statusBadge = (indexing: number, progress: number) =>
  indexing > 0 ? (
    <Badge tone="warn">Indexing {Math.round(progress)}%</Badge>
  ) : (
    <Badge tone="ok" icon={<Check size={12} />}>
      Ready
    </Badge>
  );

/** Knowledge: collections of your documents, a file list for each, and a reader for every document. */
export function KnowledgePage({
  notes,
  onOpenNotes,
  cfg,
  embedInstalling,
  onInstallEmbed,
  onAskCollection,
  onOpenChat,
  onOpenProject,
  projects,
  focus,
  onFocusHandled,
}: {
  notes: Note[];
  onOpenNotes: () => void;
  cfg: kb.KnowledgeConfig;
  embedInstalling: boolean;
  onInstallEmbed: () => void;
  onAskCollection: (collectionId: string, prompt?: string) => void;
  onOpenChat: (chatId: string) => void;
  onOpenProject: (projectId: string) => void;
  projects: { id: string; name: string }[];
  focus: KnowledgeFocus;
  onFocusHandled: () => void;
}) {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openDoc, setOpenDoc] = useState<{ id: string; passage?: string } | null>(null);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [needsEmbeds, setNeedsEmbeds] = useState<string[]>([]);
  const [links, setLinks] = useState<Record<string, string[]>>({});

  const refresh = async () => {
    setCollections(await kb.listCollections());
    setNeedsEmbeds(await kb.documentsNeedingEmbeddings());
    setLinks(await kb.listProjectLinks());
  };
  useEffect(() => {
    refresh();
    return kb.onKnowledgeChange(refresh);
  }, []);
  useEffect(() => {
    if (!focus) return;
    setOpenId(focus.collectionId);
    setOpenDoc(focus.docId ? { id: focus.docId, passage: focus.passage } : null);
    onFocusHandled();
  }, [focus]);

  const bytes = notes.reduce((n, x) => n + x.title.length + x.content.length, 0);
  const term = q.trim().toLowerCase();
  const showNotes = !term || "notes saved answers".includes(term);
  const shown = collections.filter((c) => !term || c.name.toLowerCase().includes(term));
  const open = collections.find((c) => c.id === openId) ?? null;
  // listProjectLinks is keyed by project: turn it round so each collection knows which projects can use it.
  const usedBy = (collectionId: string) => projects.filter((p) => (links[p.id] ?? []).includes(collectionId));

  if (open && openDoc) {
    return <DocumentViewer docId={openDoc.id} passage={openDoc.passage} collection={open} onBack={() => setOpenDoc(null)} onOpenChat={onOpenChat} />;
  }
  if (open) {
    return (
      <CollectionPage
        collection={open}
        cfg={cfg}
        onBack={() => setOpenId(null)}
        onOpenDoc={(id) => setOpenDoc({ id })}
        onAsk={(prompt) => onAskCollection(open.id, prompt)}
        onDeleted={() => setOpenId(null)}
        usedBy={usedBy(open.id)}
        onOpenProject={onOpenProject}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="Knowledge" desc="Your notes and documents. Chats can quote them, with the source shown, and projects can share them.">
        <Button variant="primary" icon={<Plus size={15} />} onClick={() => setCreating(true)}>
          New collection
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto pb-10 pt-1">
        <div className={pageBody}>
          <SearchField value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search collections" className="max-w-[26rem]" />
          <SearchModelBanner cfg={cfg} installing={embedInstalling} onInstall={onInstallEmbed} needsEmbeds={needsEmbeds} />
          <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(16.5rem,1fr))] gap-4">
            {showNotes && (
              <LibraryCard
                icon={<NotebookPen size={18} />}
                title="Notes"
                meta={`${notes.length} ${notes.length === 1 ? "note" : "notes"} · ${formatBytes(bytes)}`}
                footer={statusBadge(0, 100)}
                onClick={onOpenNotes}
              />
            )}
            {shown.map((c) => (
              <LibraryCard
                key={c.id}
                testId="collection-card"
                icon={c.icon ? <span className="leading-none">{c.icon}</span> : <Library size={18} />}
                title={c.name}
                meta={`${c.doc_count} ${c.doc_count === 1 ? "document" : "documents"} · ${formatBytes(c.bytes)}${usedBy(c.id).length ? ` · ${usedBy(c.id).length} ${usedBy(c.id).length === 1 ? "project" : "projects"}` : ""}`}
                footer={statusBadge(c.indexing, c.progress)}
                onClick={() => setOpenId(c.id)}
              />
            ))}
            {!term && <NewCard label="New collection" onClick={() => setCreating(true)} />}
          </div>
          {term && !showNotes && shown.length === 0 && <p className="mt-8 text-center text-[13px] text-mu">No collection matches “{q.trim()}”.</p>}
          {collections.length === 0 && !term && (
            <p className="mt-6 max-w-[35rem] text-[13px] leading-relaxed text-mu">
              A collection is a folder of your own documents (PDF, Word, text). Prometheus reads them on your computer, and chats can quote them with the source shown.
            </p>
          )}
        </div>
      </div>
      {creating && (
        <NameDialog
          title="New collection"
          confirm="Create"
          placeholder="e.g. Research papers, Contracts, Recipes"
          onClose={() => setCreating(false)}
          onSave={async (name) => {
            const c = await kb.createCollection(name);
            setCreating(false);
            setOpenId(c.id);
          }}
        />
      )}
    </div>
  );
}

function NameDialog({ title, initial = "", confirm, placeholder, onSave, onClose }: { title: string; initial?: string; confirm: string; placeholder?: string; onSave: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" disabled={!name.trim()} onClick={() => onSave(name.trim())}>
            {confirm}
          </Button>
        </>
      }
    >
      <Field label="Name">
        <input
          autoFocus
          className="field"
          value={name}
          placeholder={placeholder}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && name.trim() && onSave(name.trim())}
        />
      </Field>
    </Modal>
  );
}

function SearchModelBanner({ cfg, installing, onInstall, needsEmbeds }: { cfg: kb.KnowledgeConfig; installing: boolean; onInstall: () => void; needsEmbeds: string[] }) {
  const box = (text: React.ReactNode, action: React.ReactNode) => (
    <div className="mt-4 flex max-w-[44rem] animate-fade-in items-center gap-3.5 rounded-card border border-ac/20 bg-acs py-3 pl-3 pr-3.5 text-[13px] leading-relaxed text-tx">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-ctl bg-el text-ac">
        <Sparkles size={17} />
      </span>
      <span className="min-w-0 flex-1">{text}</span>
      {action}
    </div>
  );
  if (!cfg.embedModel) {
    return box(
      <>
        Prometheus finds passages by matching words. Install the small search model <b className="font-semibold">{kb.EMBED_RECOMMENDED}</b> (about 270 MB) to find them by meaning instead.
      </>,
      <Button variant="secondary" loading={installing} disabled={installing} onClick={onInstall}>
        {installing ? "Installing…" : "Install"}
      </Button>,
    );
  }
  if (needsEmbeds.length) {
    return box(
      <>
        {needsEmbeds.length} {needsEmbeds.length === 1 ? "document was" : "documents were"} indexed by words only. Index {needsEmbeds.length === 1 ? "it" : "them"} again with {cfg.embedModel} for smarter search.
      </>,
      <Button variant="secondary" onClick={() => kb.reindex(needsEmbeds, cfg)}>
        Re-index
      </Button>,
    );
  }
  return null;
}

// ---------------------------------------------------------------- one collection

function CollectionPage({
  collection,
  cfg,
  onBack,
  onOpenDoc,
  onAsk,
  onDeleted,
  usedBy,
  onOpenProject,
}: {
  collection: Collection;
  cfg: kb.KnowledgeConfig;
  onBack: () => void;
  onOpenDoc: (id: string) => void;
  onAsk: (prompt?: string) => void;
  onDeleted: () => void;
  usedBy: { id: string; name: string }[];
  onOpenProject: (id: string) => void;
}) {
  const [docs, setDocs] = useState<Omit<KDocument, "text">[]>([]);
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const load = async () => setDocs(await kb.listDocuments(collection.id));
    load();
    return kb.onKnowledgeChange(load);
  }, [collection.id]);

  const add = (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length) kb.addFiles(collection.id, list, cfg);
  };

  const failed = docs.filter((d) => d.status === "failed");
  const ready = docs.some((d) => d.status === "ready");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title={collection.name} onBack={onBack} backLabel="Back to Knowledge">
        <Popover
          align="right"
          className="w-52"
          open={menu}
          onOpenChange={setMenu}
          trigger={(toggle, isOpen) => (
            <IconBtn label="Collection options" tip="bottom" active={isOpen} onClick={toggle}>
              <MoreHorizontal size={17} />
            </IconBtn>
          )}
        >
          <MenuItem icon={<Pencil size={15} />} label="Rename" onClick={() => { setMenu(false); setDialog("rename"); }} />
          <Divider />
          <MenuItem danger icon={<Trash2 size={15} />} label="Delete collection" onClick={() => { setMenu(false); setDialog("delete"); }} />
        </Popover>
        <Button variant="secondary" icon={<MessageSquare size={15} />} onClick={() => onAsk()} disabled={!ready}>
          Ask this collection
        </Button>
        <Button variant="primary" icon={<Plus size={15} />} onClick={() => input.current?.click()}>
          Add files
        </Button>
        <input ref={input} type="file" multiple hidden data-testid="kb-file-input" onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto pb-10 pt-1">
        <div className={pageBody}>
          <div className="mb-4 flex flex-wrap gap-2">
            <Badge tone="accent">
              {collection.doc_count} {collection.doc_count === 1 ? "document" : "documents"}
            </Badge>
            <Badge>{formatBytes(collection.bytes)}</Badge>
            {collection.indexing > 0 && <Badge tone="warn">Indexing {Math.round(collection.progress)}%</Badge>}
          </div>
          <div className="mb-6 grid gap-3 md:grid-cols-[1fr_1fr]">
            <section data-testid="collection-study" className="rounded-card border border-line bg-el p-4">
              <div className="text-[13.5px] font-semibold text-tx">Learn from it</div>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-mu">Start a chat that reads this collection and quotes its sources.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" icon={<ScrollText size={14} />} disabled={!ready} onClick={() => onAsk(`Summarize the documents in “${collection.name}”: the main points of each, then what they have in common.`)}>
                  Summarize
                </Button>
                <Button size="sm" variant="secondary" icon={<ClipboardList size={14} />} disabled={!ready} onClick={() => onAsk(`Quiz me on “${collection.name}”. Ask one question at a time, wait for my answer, then tell me if I was right and quote the source.`)}>
                  Quiz me
                </Button>
              </div>
            </section>
            <section data-testid="collection-projects" className="rounded-card border border-line bg-el p-4">
              <div className="text-[13.5px] font-semibold text-tx">Projects that can use it</div>
              {usedBy.length ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {usedBy.map((p) => (
                    <button key={p.id} onClick={() => onOpenProject(p.id)} className="press flex h-7 items-center gap-1.5 rounded-btn border border-line px-2.5 text-[12.5px] font-medium text-tx hover:bg-hover">
                      <ProjectsIcon size={13} />
                      {p.name}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-mu">No project yet. Add it from a project’s Files tab, or attach it to any chat with the paperclip.</p>
              )}
            </section>
          </div>
          <div
            data-testid="kb-dropzone"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && input.current?.click()}
            onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); add(e.dataTransfer.files); } }}
            onClick={() => input.current?.click()}
            className={`group flex cursor-pointer flex-col items-center rounded-card border-[1.5px] border-dashed px-6 py-8 text-center transition-colors duration-200 ${over ? "border-ac bg-acs" : "border-line2 hover:border-ac/60 hover:bg-side"}`}
          >
            <span className={`mb-3 flex h-11 w-11 items-center justify-center rounded-ctl bg-acs text-ac transition-transform duration-200 ${over ? "-translate-y-1 scale-110" : "group-hover:-translate-y-0.5"}`}>
              <Upload size={20} />
            </span>
            <div className="text-[14px] font-semibold text-tx">{over ? "Drop to add them" : "Drop files here"}</div>
            <div className="mt-1 text-[12.5px] text-mu">PDF, Word, Markdown and text files. Everything stays on your computer, unless a chat uses a cloud model: then the passages it quotes are sent to that provider.</div>
          </div>
          <SectionLabel className="mb-2 mt-8">Files</SectionLabel>
          {docs.length > 0 ? (
            <div className="overflow-hidden rounded-card border border-line bg-el">
              {docs.map((d, i) => (
                <div key={d.id} data-testid="doc-row" className={`group flex h-14 items-center gap-3 pl-3 pr-2.5 text-[13.5px] transition-colors duration-100 hover:bg-hover ${i ? "border-t border-line" : ""}`}>
                  <IconTile size="sm">
                    <FileText size={15} />
                  </IconTile>
                  <button
                    disabled={d.status !== "ready"}
                    onClick={() => onOpenDoc(d.id)}
                    className="min-w-0 flex-1 truncate text-left font-medium text-tx enabled:hover:text-ac disabled:cursor-default"
                  >
                    {d.name}
                  </button>
                  <span className="w-20 shrink-0 text-right text-[12.5px] tabular-nums text-mu">{formatBytes(d.size)}</span>
                  <span className="flex w-40 shrink-0 justify-end">
                    {d.status === "ready" ? (
                      <Badge tone="ok" icon={<Check size={12} />}>
                        Ready{d.embedded ? "" : " · words"}
                      </Badge>
                    ) : d.status === "indexing" ? (
                      <span className="flex w-full items-center gap-2" title={`Indexing ${d.progress}%`}>
                        <Progress value={d.progress} className="flex-1" />
                        <span className="w-8 text-right text-[11.5px] tabular-nums text-mu">{d.progress}%</span>
                      </span>
                    ) : (
                      <span title={d.error ?? ""}>
                        <Badge tone="err">Failed</Badge>
                      </span>
                    )}
                  </span>
                  <span className="opacity-60 transition-opacity group-hover:opacity-100">
                    <IconBtn size="sm" label={`Remove ${d.name}`} onClick={() => kb.deleteDocument(d.id)}>
                      <Trash2 size={15} />
                    </IconBtn>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-card border border-line bg-el px-5 py-8 text-center text-[13px] text-mu">No files yet. Drop some above to get started.</div>
          )}
          {failed.length > 0 && (
            <div className="mt-3 rounded-ctl bg-errs px-3.5 py-2.5 text-[12.5px] leading-relaxed text-err">
              {failed.map((d) => (
                <div key={d.id}>
                  <b className="font-semibold">{d.name}</b>: {d.error}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {dialog === "rename" && (
        <NameDialog title="Rename collection" initial={collection.name} confirm="Save" onClose={() => setDialog(null)} onSave={async (n) => { await kb.renameCollection(collection.id, n); setDialog(null); }} />
      )}
      {dialog === "delete" && (
        <Modal
          title="Delete this collection?"
          onClose={() => setDialog(null)}
          footer={
            <>
              <Button variant="ghost" size="lg" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button variant="danger" size="lg" icon={<Trash2 size={15} />} onClick={async () => { await kb.deleteCollection(collection.id); setDialog(null); onDeleted(); }}>
                Delete
              </Button>
            </>
          }
        >
          <p className="text-[13.5px] leading-relaxed text-mu">
            “{collection.name}” and the {collection.doc_count} {collection.doc_count === 1 ? "document" : "documents"} inside it will be removed from Prometheus. Your original files are not touched.
          </p>
        </Modal>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- reading a document

function DocumentViewer({ docId, passage, collection, onBack, onOpenChat }: { docId: string; passage?: string; collection: Collection; onBack: () => void; onOpenChat: (id: string) => void }) {
  const [doc, setDoc] = useState<KDocument | null>(null);
  const [chunks, setChunks] = useState<{ id: string; idx: number; text: string }[]>([]);
  const [quoted, setQuoted] = useState<{ id: string; title: string }[]>([]);
  const [tab, setTab] = useState<"text" | "passages">(passage ? "passages" : "text");
  const hit = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (async () => {
      setDoc(await kb.getDocument(docId));
      setChunks(await kb.listChunks(docId));
      setQuoted(await kb.chatsQuoting(docId));
    })();
  }, [docId]);
  useEffect(() => {
    if (tab === "passages") hit.current?.scrollIntoView({ block: "center" });
  }, [tab, chunks]);

  const MAX_SHOWN = 200_000;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title={doc?.name ?? "…"} onBack={onBack} backLabel={`Back to ${collection.name}`} />
      {doc && (
        <div className="min-h-0 flex-1 animate-fade-in overflow-y-auto pb-12 pt-1">
          <div className={pageBody}>
          <div className="max-w-[48rem]">
            <div className="mb-3 flex flex-wrap gap-2">
              <Badge tone="accent">{collection.name}</Badge>
              <Badge>{formatBytes(doc.size)}</Badge>
              <Badge>
                {doc.chunk_count} {doc.chunk_count === 1 ? "passage" : "passages"}
              </Badge>
              <Badge tone={doc.embedded ? "ok" : "neutral"}>{doc.embedded ? "Searched by meaning" : "Searched by words"}</Badge>
            </div>
            <div className="mb-5 text-[13px] text-mu" data-testid="quoted-in">
              {quoted.length === 0 ? (
                "No chat has quoted this document yet."
              ) : (
                <>
                  Quoted in:{" "}
                  {quoted.map((c, i) => (
                    <span key={c.id}>
                      {i > 0 && ", "}
                      <button className="font-semibold text-lk underline decoration-1 underline-offset-[3px] hover:decoration-2" onClick={() => onOpenChat(c.id)}>
                        {c.title}
                      </button>
                    </span>
                  ))}
                </>
              )}
            </div>
            <div className="mb-4">
              <Segmented
                value={tab}
                onChange={setTab}
                options={[
                  { value: "text", label: "Text" },
                  { value: "passages", label: "Passages" },
                ]}
              />
            </div>
            {tab === "text" ? (
              <div data-testid="doc-text" className="animate-fade-in whitespace-pre-wrap rounded-card border border-line bg-el px-6 py-5 text-[14.5px] leading-[1.7] text-tx">
                {doc.text.slice(0, MAX_SHOWN)}
                {doc.text.length > MAX_SHOWN && <div className="mt-3 text-xs text-mu">Showing the first {MAX_SHOWN.toLocaleString()} characters.</div>}
              </div>
            ) : (
              <div className="flex animate-fade-in flex-col gap-3">
                <p className="text-[12.5px] text-mu">This is how Prometheus split the document. Each passage is searched on its own.</p>
                {chunks.map((c) => {
                  const isHit = !!passage && c.text === passage;
                  return (
                    <div
                      key={c.id}
                      ref={isHit ? hit : undefined}
                      data-testid={isHit ? "passage-hit" : "passage"}
                      className={`whitespace-pre-wrap rounded-card border px-5 py-4 text-[13.5px] leading-relaxed text-tx ${isHit ? "border-ac bg-acs shadow-ring" : "border-line bg-el"}`}
                    >
                      <SectionLabel className={`mb-1.5 ${isHit ? "!text-ac" : ""}`}>Passage {c.idx + 1}{isHit ? " · quoted" : ""}</SectionLabel>
                      {c.text}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
