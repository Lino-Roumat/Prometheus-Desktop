import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Download, FileText, Library, MessageSquare, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "./icons";
import type { Collection, KDocument, Note } from "../lib/types";
import * as kb from "../lib/knowledge";
import { IconTile, PageHeader, pillPrimary, pillPrimaryStyle } from "./PageHeader";
import { Modal, Field, inputCls, btnGhost, btnPrimary } from "./Modal";

export const formatBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`);

const pillGhost = "flex items-center gap-1.5 rounded-full border border-zinc-300 px-4 py-1.5 text-[13px] font-semibold transition hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800";

export type KnowledgeFocus = { collectionId: string; docId?: string; passage?: string } | null;

function Chip({ children, tone = "plain" }: { children: React.ReactNode; tone?: "plain" | "ok" | "warn" | "err" | "accent" }) {
  const cls = {
    plain: "bg-zinc-200/70 text-zinc-600",
    ok: "bg-emerald-500/15 text-emerald-600",
    warn: "bg-amber-500/15 text-amber-600",
    err: "bg-red-500/15 text-red-500",
    accent: "bg-ember-500/12 text-ember-600",
  }[tone];
  return <span className={`flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>{children}</span>;
}

/** Knowledge: collections of your documents, a file list for each, and a reader for every document. */
export function KnowledgePage({
  notes,
  onOpenNotes,
  cfg,
  embedInstalling,
  onInstallEmbed,
  onAskCollection,
  onOpenChat,
  focus,
  onFocusHandled,
}: {
  notes: Note[];
  onOpenNotes: () => void;
  cfg: kb.KnowledgeConfig;
  embedInstalling: boolean;
  onInstallEmbed: () => void;
  onAskCollection: (collectionId: string) => void;
  onOpenChat: (chatId: string) => void;
  focus: KnowledgeFocus;
  onFocusHandled: () => void;
}) {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openDoc, setOpenDoc] = useState<{ id: string; passage?: string } | null>(null);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [needsEmbeds, setNeedsEmbeds] = useState<string[]>([]);

  const refresh = async () => {
    setCollections(await kb.listCollections());
    setNeedsEmbeds(await kb.documentsNeedingEmbeddings());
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
        onAsk={() => onAskCollection(open.id)}
        onDeleted={() => setOpenId(null)}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="Knowledge">
        <button className={pillPrimary} style={pillPrimaryStyle} onClick={() => setCreating(true)}>
          <Plus size={14} /> New collection
        </button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-8 pt-2">
        <div className="flex max-w-[420px] items-center gap-2.5 rounded-full border border-zinc-300 px-4 py-2.5">
          <Search size={15} className="text-zinc-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search collections"
            className="min-w-0 flex-1 !rounded-none bg-transparent text-sm outline-none placeholder:text-zinc-500"
          />
        </div>
        <SearchModelBanner cfg={cfg} installing={embedInstalling} onInstall={onInstallEmbed} needsEmbeds={needsEmbeds} />
        <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
          {showNotes && (
            <button onClick={onOpenNotes} className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 text-left transition hover:border-zinc-300 hover:shadow-sm">
              <div className="flex items-start gap-3">
                <IconTile>
                  <Library size={18} />
                </IconTile>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold">Notes</div>
                  <div className="text-xs text-zinc-500">
                    {notes.length} {notes.length === 1 ? "note" : "notes"} · {formatBytes(bytes)}
                  </div>
                </div>
              </div>
              <Chip tone="ok">
                <Check size={11} /> Ready
              </Chip>
            </button>
          )}
          {shown.map((c) => (
            <button
              key={c.id}
              data-testid="collection-card"
              onClick={() => setOpenId(c.id)}
              className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 text-left transition hover:border-zinc-300 hover:shadow-sm"
            >
              <div className="flex items-start gap-3">
                <IconTile>
                  <Library size={18} />
                </IconTile>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold">{c.name}</div>
                  <div className="text-xs text-zinc-500">
                    {c.doc_count} {c.doc_count === 1 ? "document" : "documents"} · {formatBytes(c.bytes)}
                  </div>
                </div>
              </div>
              {c.indexing > 0 ? <Chip tone="warn">Indexing {Math.round(c.progress)}%</Chip> : (
                <Chip tone="ok">
                  <Check size={11} /> Ready
                </Chip>
              )}
            </button>
          ))}
          <button
            onClick={() => setCreating(true)}
            className="flex min-h-[110px] items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-300 text-sm text-zinc-500 transition hover:border-zinc-400 hover:text-zinc-700"
          >
            <Plus size={16} /> New collection
          </button>
        </div>
        {collections.length === 0 && !term && (
          <p className="mt-6 max-w-[560px] text-sm text-zinc-500">
            A collection is a folder of your own documents (PDF, Word, text). Prometheus reads them on your computer, and chats can quote them with the source shown.
          </p>
        )}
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
    <Modal title={title} onClose={onClose}>
      <Field label="Name">
        <input
          autoFocus
          className={inputCls}
          value={name}
          placeholder={placeholder}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && name.trim() && onSave(name.trim())}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <button className={btnGhost} onClick={onClose}>
          Cancel
        </button>
        <button className={btnPrimary} disabled={!name.trim()} onClick={() => onSave(name.trim())}>
          {confirm}
        </button>
      </div>
    </Modal>
  );
}

function SearchModelBanner({ cfg, installing, onInstall, needsEmbeds }: { cfg: kb.KnowledgeConfig; installing: boolean; onInstall: () => void; needsEmbeds: string[] }) {
  if (!cfg.embedModel) {
    return (
      <div className="mt-4 flex max-w-[680px] flex-wrap items-center gap-3 rounded-2xl bg-ember-500/10 px-4 py-3 text-sm">
        <span className="min-w-[240px] flex-1">
          Prometheus finds passages by matching words. Install the small search model <b>{kb.EMBED_RECOMMENDED}</b> (about 270 MB) to find them by meaning instead.
        </span>
        <button className={pillGhost} disabled={installing} onClick={onInstall}>
          {installing ? "Installing…" : "Install"}
        </button>
      </div>
    );
  }
  if (needsEmbeds.length) {
    return (
      <div className="mt-4 flex max-w-[680px] flex-wrap items-center gap-3 rounded-2xl bg-ember-500/10 px-4 py-3 text-sm">
        <span className="min-w-[240px] flex-1">
          {needsEmbeds.length} {needsEmbeds.length === 1 ? "document was" : "documents were"} indexed by words only. Index {needsEmbeds.length === 1 ? "it" : "them"} again with {cfg.embedModel} for smarter search.
        </span>
        <button className={pillGhost} onClick={() => kb.reindex(needsEmbeds, cfg)}>
          Re-index
        </button>
      </div>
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
}: {
  collection: Collection;
  cfg: kb.KnowledgeConfig;
  onBack: () => void;
  onOpenDoc: (id: string) => void;
  onAsk: () => void;
  onDeleted: () => void;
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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header data-tauri-drag-region className="flex h-14 shrink-0 items-center gap-3 px-7">
        <button onClick={onBack} title="Back to Knowledge" aria-label="Back to Knowledge" className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200">
          <ArrowLeft size={18} />
        </button>
        <h1 data-tauri-drag-region className="min-w-0 flex-1 truncate text-[15px] font-semibold">
          {collection.name}
        </h1>
        <div className="relative">
          <button onClick={() => setMenu((m) => !m)} aria-label="Collection options" className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200">
            <MoreHorizontal size={18} />
          </button>
          {menu && (
            <div className="absolute right-0 top-9 z-20 w-44 rounded-xl border border-zinc-200 bg-white p-1 text-sm shadow-xl dark:border-zinc-700 dark:bg-zinc-800" onMouseLeave={() => setMenu(false)}>
              <button className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-700" onClick={() => { setMenu(false); setDialog("rename"); }}>
                <Pencil size={14} /> Rename
              </button>
              <button className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-red-500 hover:bg-zinc-100 dark:hover:bg-zinc-700" onClick={() => { setMenu(false); setDialog("delete"); }}>
                <Trash2 size={14} /> Delete collection
              </button>
            </div>
          )}
        </div>
        <button className={pillGhost} onClick={onAsk} disabled={!docs.some((d) => d.status === "ready")}>
          <MessageSquare size={14} /> Ask this collection
        </button>
        <button className={pillPrimary} style={pillPrimaryStyle} onClick={() => input.current?.click()}>
          <Plus size={14} /> Add files
        </button>
        <input ref={input} type="file" multiple hidden data-testid="kb-file-input" onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-8 pt-1">
        <div className="mb-4 flex flex-wrap gap-2">
          <Chip tone="accent">
            {collection.doc_count} {collection.doc_count === 1 ? "document" : "documents"}
          </Chip>
          <Chip>{formatBytes(collection.bytes)}</Chip>
          {collection.indexing > 0 && <Chip tone="warn">Indexing {Math.round(collection.progress)}%</Chip>}
        </div>
        <div
          data-testid="kb-dropzone"
          onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); add(e.dataTransfer.files); } }}
          onClick={() => input.current?.click()}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 border-dashed px-6 py-9 text-center transition ${over ? "border-ember-400 bg-ember-500/5" : "border-zinc-300 hover:border-zinc-400"}`}
        >
          <Download size={22} className="mb-1 rotate-180 text-ember-500" />
          <div className="text-[14px] font-semibold">Drop files here</div>
          <div className="text-xs text-zinc-500">PDF, Word, Markdown and text files. Everything stays on your computer.</div>
        </div>
        <div className="mb-2 mt-7 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Files</div>
        <div className="border-t border-zinc-200">
          {docs.map((d) => (
            <div key={d.id} data-testid="doc-row" className="flex items-center gap-4 border-b border-zinc-200 py-3.5 text-sm">
              <FileText size={16} className="shrink-0 text-ember-500" />
              <button disabled={d.status !== "ready"} onClick={() => onOpenDoc(d.id)} className="min-w-0 flex-1 truncate text-left font-medium hover:underline disabled:no-underline">
                {d.name}
              </button>
              <span className="w-20 shrink-0 text-zinc-500">{formatBytes(d.size)}</span>
              <span className="w-44 shrink-0">
                {d.status === "ready" ? (
                  <Chip tone="ok">
                    <Check size={11} /> Ready{d.embedded ? "" : " · words"}
                  </Chip>
                ) : d.status === "indexing" ? (
                  <div className="h-1.5 w-28 overflow-hidden rounded-full bg-zinc-200" title={`Indexing ${d.progress}%`}>
                    <div className="h-full rounded-full bg-ember-500 transition-all" style={{ width: `${Math.max(6, d.progress)}%` }} />
                  </div>
                ) : (
                  <span title={d.error ?? ""}>
                    <Chip tone="err">Failed</Chip>
                  </span>
                )}
              </span>
              <button onClick={() => kb.deleteDocument(d.id)} title="Remove" aria-label={`Remove ${d.name}`} className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {docs.length === 0 && <div className="py-6 text-sm text-zinc-500">No files yet. Drop some above to get started.</div>}
        </div>
        {docs.some((d) => d.status === "failed") && (
          <div className="mt-3 text-xs text-zinc-500">{docs.filter((d) => d.status === "failed").map((d) => `${d.name}: ${d.error}`).join("  ")}</div>
        )}
      </div>
      {dialog === "rename" && (
        <NameDialog title="Rename collection" initial={collection.name} confirm="Save" onClose={() => setDialog(null)} onSave={async (n) => { await kb.renameCollection(collection.id, n); setDialog(null); }} />
      )}
      {dialog === "delete" && (
        <Modal title="Delete this collection?" onClose={() => setDialog(null)}>
          <p className="mb-4 text-sm text-zinc-600">
            “{collection.name}” and the {collection.doc_count} {collection.doc_count === 1 ? "document" : "documents"} inside it will be removed from Prometheus. Your original files are not touched.
          </p>
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button className="rounded-lg bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-500" onClick={async () => { await kb.deleteCollection(collection.id); setDialog(null); onDeleted(); }}>
              Delete
            </button>
          </div>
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
      <header data-tauri-drag-region className="flex h-14 shrink-0 items-center gap-3 px-7">
        <button onClick={onBack} aria-label={`Back to ${collection.name}`} title={`Back to ${collection.name}`} className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200">
          <ArrowLeft size={18} />
        </button>
        <h1 data-tauri-drag-region className="min-w-0 flex-1 truncate text-[15px] font-semibold">
          {doc?.name ?? "…"}
        </h1>
      </header>
      {doc && (
        <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-8">
          <div className="mb-4 flex flex-wrap gap-2">
            <Chip tone="accent">{collection.name}</Chip>
            <Chip>{formatBytes(doc.size)}</Chip>
            <Chip>
              {doc.chunk_count} {doc.chunk_count === 1 ? "passage" : "passages"}
            </Chip>
            <Chip tone={doc.embedded ? "ok" : "plain"}>{doc.embedded ? "Searched by meaning" : "Searched by words"}</Chip>
          </div>
          <div className="mb-5 text-sm text-zinc-600" data-testid="quoted-in">
            {quoted.length === 0 ? (
              "No chat has quoted this document yet."
            ) : (
              <>
                Quoted in:{" "}
                {quoted.map((c, i) => (
                  <span key={c.id}>
                    {i > 0 && ", "}
                    <button className="font-medium underline" onClick={() => onOpenChat(c.id)}>
                      {c.title}
                    </button>
                  </span>
                ))}
              </>
            )}
          </div>
          <div className="mb-4 inline-flex rounded-full bg-zinc-200/70 p-1 text-[13px] font-semibold">
            {(["text", "passages"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 ${tab === t ? "bg-white shadow-sm" : "text-zinc-500"}`}>
                {t === "text" ? "Text" : "Passages"}
              </button>
            ))}
          </div>
          {tab === "text" ? (
            <div data-testid="doc-text" className="max-w-[820px] whitespace-pre-wrap rounded-2xl border border-zinc-200 bg-white p-5 text-[14px] leading-relaxed">
              {doc.text.slice(0, MAX_SHOWN)}
              {doc.text.length > MAX_SHOWN && <div className="mt-3 text-xs text-zinc-500">Showing the first {MAX_SHOWN.toLocaleString()} characters.</div>}
            </div>
          ) : (
            <div className="flex max-w-[820px] flex-col gap-3">
              <p className="text-xs text-zinc-500">This is how Prometheus split the document. Each passage is searched on its own.</p>
              {chunks.map((c) => {
                const isHit = !!passage && c.text === passage;
                return (
                  <div
                    key={c.id}
                    ref={isHit ? hit : undefined}
                    data-testid={isHit ? "passage-hit" : "passage"}
                    className={`whitespace-pre-wrap rounded-xl border p-4 text-[13.5px] leading-relaxed ${isHit ? "border-ember-400 bg-ember-500/10" : "border-zinc-200 bg-white"}`}
                  >
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Passage {c.idx + 1}</div>
                    {c.text}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
