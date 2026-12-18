import { useEffect, useMemo, useState } from "react";
import { Brain, Pencil, Pin, PinOff, Plus, Trash2 } from "./icons";
import { Badge, Button, EmptyState, IconBtn, SearchField, Spinner } from "./ui";
import { Modal } from "./Modal";
import { Label } from "./settingsParts";
import { memoryStore } from "../lib/memory";
import { GLOBAL_SCOPE, keyPart, normalize, type Memory, type MemoryCategory } from "../lib/memoryCore";
import type { Project } from "../lib/types";

const CATEGORY_LABEL: Record<MemoryCategory, string> = {
  personal: "Personal", preference: "Preference", interest: "Interest", goal: "Goal", work: "Work", other: "Other",
};
const SOURCE_LABEL: Record<Memory["source"], string> = {
  explicit: "You asked", manual: "You added", auto: "From a chat", model: "Noticed in a chat",
};
const when = (t: number) => {
  const days = Math.floor((Date.now() - t) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

/** Settings > Memory: everything Prometheus remembers, to add, edit, pin and delete. */
export function MemoryManager({ projects, enabled }: { projects: Project[]; enabled: boolean }) {
  const [rows, setRows] = useState<Memory[] | null>(null);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [error, setError] = useState("");

  const reload = async () => {
    try { setRows(await memoryStore.list()); } catch (e) { setError(String(e)); setRows([]); }
  };
  useEffect(() => { void reload(); }, []);

  const groups = useMemo(() => {
    const q = normalize(query);
    const shown = (rows ?? []).filter((m) => !q || normalize(m.value + " " + CATEGORY_LABEL[m.category]).includes(q));
    const scopes = [GLOBAL_SCOPE, ...projects.map((p) => "project:" + p.id)];
    return scopes
      .map((scope) => ({ scope, title: scope === GLOBAL_SCOPE ? "About you" : "Project · " + (projects.find((p) => "project:" + p.id === scope)?.name ?? "Project"), items: shown.filter((m) => m.scope === scope) }))
      .filter((g) => g.items.length);
  }, [rows, query, projects]);

  const act = async (work: () => Promise<unknown>) => {
    setError("");
    try { await work(); await reload(); return true; } catch (e) {
      setError(/sensitive|Unsupported/i.test(String(e)) ? "That can't be saved. Keep it to one short line, and never passwords, keys or card numbers." : String(e).replace(/^Error:\s*/, ""));
      return false;
    }
  };

  const total = rows?.length ?? 0;
  return (
    <div data-testid="memory-manager">
      <Label>What Prometheus remembers{total ? ` · ${total}` : ""}</Label>
      <div className="mb-3 flex items-center gap-2">
        <SearchField fieldSize="sm" className="flex-1" placeholder="Search memories" aria-label="Search memories" value={query} onChange={(e) => setQuery(e.target.value)} onClear={() => setQuery("")} />
        <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => { setAdding(true); setEditing(null); }} disabled={adding}>Add memory</Button>
      </div>
      {!enabled && <p className="mb-3 text-[12.5px] text-mu">Memory is off, so nothing new is saved or used. Your saved memories are kept.</p>}
      {error && <p role="alert" className="mb-3 text-[12.5px] text-err">{error}</p>}

      {adding && (
        <MemoryForm
          projects={projects}
          onCancel={() => { setAdding(false); setError(""); }}
          onSave={async (value, category, scope) => {
            if (await act(() => memoryStore.remember(scope, { key: "note:" + keyPart(value), category, value }, { source: "manual" }))) setAdding(false);
          }}
        />
      )}

      {rows === null ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : !groups.length && !adding ? (
        <div className="rounded-card border border-line bg-el">
          <EmptyState icon={<Brain size={22} />} title={query ? "No memory matches" : "Nothing saved yet"}>
            {query ? "Try other words." : "Tell Prometheus about yourself in any chat, or add something here."}
          </EmptyState>
        </div>
      ) : (
        groups.map((g) => (
          <div key={g.scope} className="mb-4">
            <div className="mb-1.5 px-1 text-[12px] font-semibold text-mu">{g.title}</div>
            <ul className="overflow-hidden rounded-card border border-line bg-el">
              {g.items.map((m) => (
                <li key={m.id} data-testid="memory-row" className="group border-b border-line last:border-b-0">
                  {editing === m.id ? (
                    <MemoryForm
                      projects={projects}
                      initial={m}
                      onCancel={() => { setEditing(null); setError(""); }}
                      onSave={async (value, category, scope) => {
                        const patch = { ...(value !== m.value ? { value } : {}), ...(category !== m.category ? { category } : {}), ...(scope !== m.scope ? { scope } : {}) };
                        if (await act(() => memoryStore.update(m.id, patch))) setEditing(null);
                      }}
                      flat
                    />
                  ) : (
                    <div className="flex items-start gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="break-words text-[14px] leading-relaxed text-tx">{m.value}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fa">
                          <Badge className="!h-5 !px-2 !text-[11px]">{CATEGORY_LABEL[m.category]}</Badge>
                          {m.pinned ? <Badge tone="accent" className="!h-5 !px-2 !text-[11px]">Pinned</Badge> : null}
                          <span>{SOURCE_LABEL[m.source]} · {when(m.updated_at)}</span>
                          {m.use_count ? <span>· used {m.use_count}×</span> : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
                        <IconBtn size="sm" label={m.pinned ? "Unpin" : "Pin (always keep, never changed automatically)"} testId="memory-pin" onClick={() => void act(() => memoryStore.setPinned(m.id, !m.pinned))}>
                          {m.pinned ? <PinOff size={15} /> : <Pin size={15} />}
                        </IconBtn>
                        <IconBtn size="sm" label="Edit" testId="memory-edit" onClick={() => { setEditing(m.id); setAdding(false); }}><Pencil size={15} /></IconBtn>
                        <IconBtn size="sm" label="Delete" testId="memory-delete" onClick={() => void act(() => memoryStore.remove(m.id))}><Trash2 size={15} /></IconBtn>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}

      {total > 0 && (
        <div className="mt-2 flex justify-end">
          <Button size="sm" variant="ghost" className="text-err" icon={<Trash2 size={14} />} onClick={() => setConfirmAll(true)}>Delete all memories</Button>
        </div>
      )}
      {confirmAll && (
        <Modal
          title="Delete all memories?"
          desc={`Prometheus will forget all ${total} saved ${total === 1 ? "memory" : "memories"}, personal and project. Your chats stay as they are. This can't be undone.`}
          onClose={() => setConfirmAll(false)}
          footer={<>
            <Button variant="secondary" onClick={() => setConfirmAll(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => void act(() => memoryStore.clearAll()).then(() => setConfirmAll(false))}>Delete all</Button>
          </>}
        >
          <span />
        </Modal>
      )}
    </div>
  );
}

function MemoryForm({ projects, initial, onSave, onCancel, flat }: {
  projects: Project[];
  initial?: Memory;
  onSave: (value: string, category: MemoryCategory, scope: string) => void | Promise<void>;
  onCancel: () => void;
  flat?: boolean;
}) {
  const [value, setValue] = useState(initial?.value ?? "");
  const [category, setCategory] = useState<MemoryCategory>(initial?.category ?? "personal");
  const [scope, setScope] = useState(initial?.scope ?? GLOBAL_SCOPE);
  const [busy, setBusy] = useState(false);
  const clean = value.trim().replace(/\s+/g, " ");
  const submit = async () => {
    if (!clean || busy) return;
    setBusy(true);
    try { await onSave(clean, category, scope); } finally { setBusy(false); }
  };
  return (
    <div data-testid="memory-form" className={flat ? "px-4 py-3" : "mb-4 rounded-card border border-line bg-el p-4"}>
      <input
        autoFocus
        className="field w-full"
        aria-label="Memory"
        maxLength={240}
        placeholder="For example: Plays League of Legends"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") void submit(); if (e.key === "Escape") onCancel(); }}
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select className="field field-sm w-36" aria-label="Kind" value={category} onChange={(e) => setCategory(e.target.value as MemoryCategory)}>
          {(Object.keys(CATEGORY_LABEL) as MemoryCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
        </select>
        <select className="field field-sm w-48" aria-label="Where it applies" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value={GLOBAL_SCOPE}>Every chat</option>
          {projects.map((p) => <option key={p.id} value={"project:" + p.id}>Project: {p.name}</option>)}
        </select>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="secondary" onClick={onCancel}>Cancel</Button>
          <Button size="sm" variant="primary" disabled={!clean} loading={busy} onClick={() => void submit()}>Save</Button>
        </div>
      </div>
    </div>
  );
}
