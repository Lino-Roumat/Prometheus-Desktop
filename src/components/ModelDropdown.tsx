import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "./Modal";
import { Pencil, Brain, Check, ChevronDown, Cloud, Cpu, Download, Eye, Plus, Search, Settings2, Star, Wrench, X } from "./icons";
import type { ModelInfo } from "../lib/types";
import { formatSize } from "../lib/ollama";
import { fmtCtx } from "../lib/llamacpp";
import { Button, Popover } from "./ui";
import { modelAlias, displayModel, getFavs, getRecent, prettyModelId, pushRecent, toggleFav } from "../lib/providers";

export function CapabilityBadges({ caps, compact }: { caps: string[]; compact?: boolean }) {
  if (compact)
    return (
      <span className="flex shrink-0 items-center gap-1">
        {caps.includes("vision") && <CapIcon icon={<Eye size={12} />} label="Can see pictures" />}
        {caps.includes("thinking") && <CapIcon icon={<Brain size={12} />} label="Thinks before answering" />}
        {caps.includes("tools") && <CapIcon icon={<Wrench size={12} />} label="Can use tools" />}
      </span>
    );
  return (
    <>
      {caps.includes("vision") && <CapBadge icon={<Eye size={11} />} label="Vision" />}
      {caps.includes("thinking") && <CapBadge icon={<Brain size={11} />} label="Thinking" />}
      {caps.includes("tools") && <CapBadge icon={<Wrench size={11} />} label="Tools" />}
    </>
  );
}

/** Marks a model that runs on someone else's servers. */
export function CloudTag({ name }: { name: string }) {
  return (
    <span data-testid="cloud-badge" title={`Runs in the cloud at ${name}. Your messages are sent there.`} className="inline-flex h-5 shrink-0 items-center gap-1 rounded-pill bg-warns px-2 text-[10.5px] font-semibold leading-none text-warn">
      <Cloud size={11} />
      {name}
    </span>
  );
}

function CapIcon({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <span title={label} aria-label={label} role="img" className="flex h-5 w-5 items-center justify-center rounded-pill bg-hover text-mu">
      {icon}
    </span>
  );
}

function CapBadge({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-pill bg-hover px-2 text-[10.5px] font-semibold leading-none text-mu">
      <span className="flex h-3 w-3 items-center justify-center">{icon}</span>
      {label}
    </span>
  );
}

export function modelMeta(m: ModelInfo) {
  return [m.parameter_size, m.quantization, formatSize(m.size), m.context_length ? `${fmtCtx(m.context_length)} context` : null]
    .filter(Boolean)
    .join(" · ");
}

export type ModelStatus = "loading" | "ok" | "offline";

/** A calm note at the top of the menu, for example "llama.cpp isn't running" with a Start button. */
export interface EngineNote {
  title: string;
  text: string;
  action?: { label: string; run: () => void };
}

interface Row {
  m: ModelInfo;
  sec: string;
}
interface Section {
  key: string;
  title: string | null;
  kind: "fav" | "recent" | "local" | "cloud";
  items: ModelInfo[];
}

const originalTitle = (m: ModelInfo) => (m.cloud ? prettyModelId(m.cloud.label || m.cloud.modelId) : m.name);
const rowTitle = (m: ModelInfo) => modelAlias(m.name) || originalTitle(m);
const rowSub = (m: ModelInfo) => {
  if (modelAlias(m.name)) return m.cloud?.modelId || m.name;
  if (!m.cloud) return modelMeta(m);
  const id = prettyModelId(m.cloud.modelId);
  return [id !== rowTitle(m) ? id : null, m.context_length ? `${fmtCtx(m.context_length)} context` : null].filter(Boolean).join(" · ") || (m.cloud.local ? "Runs on this PC" : `Runs at ${m.cloud.providerName}`);
};

/** The model menu shown in the message box: search, favourites, recent, one group per place the models run. */
export function ModelDropdown({
  aliases,
  onRename,
  models,
  value,
  defaultModel,
  status = "ok",
  note,
  onSetupLlama,
  onChange,
  onSetDefault,
  onGetModels,
  onAddProvider,
  onManage,
  compact,
}: {
  aliases?: Record<string, string>;
  onRename: (id: string, alias: string) => void;
  models: ModelInfo[];
  value: string;
  defaultModel: string;
  status?: ModelStatus;
  /** a calm notice about an engine (never shown in red) */
  note?: EngineNote | null;
  /** opens Settings > Models on llama.cpp */
  onSetupLlama?: () => void;
  onChange: (m: string) => void;
  onSetDefault: (m: string) => void;
  onGetModels?: () => void;
  /** opens Settings > Models > Providers; with a kind it starts the Add a provider steps on that preset */
  onAddProvider?: (kind?: string) => void;
  /** opens Settings > Models */
  onManage?: () => void;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState<ModelInfo | null>(null);
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [active, setActive] = useState(0);
  const [favs, setFavs] = useState<string[]>(getFavs);
  const [recent, setRecent] = useState<string[]>(getRecent);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Models are grouped by where they run: llama.cpp and Ollama on this computer first, then other servers, then the cloud.
  const groups = useMemo(() => {
    const g: Section[] = [];
    const llama = models.filter((m) => m.cloud?.kind === "llamacpp");
    if (llama.length) g.push({ key: llama[0].cloud!.providerId, title: "llama.cpp", kind: "local", items: llama });
    const ollama = models.filter((m) => !m.cloud);
    if (ollama.length) g.push({ key: "ollama", title: "Ollama", kind: "local", items: ollama });
    const rest: Section[] = [];
    for (const m of models) {
      if (!m.cloud || m.cloud.kind === "llamacpp") continue;
      let x = rest.find((y) => y.key === m.cloud!.providerId);
      if (!x) rest.push((x = { key: m.cloud.providerId, title: m.cloud.providerName, kind: m.cloud.local ? "local" : "cloud", items: [] }));
      x.items.push(m);
    }
    return [...g, ...rest.filter((x) => x.kind === "local"), ...rest.filter((x) => x.kind === "cloud")];
  }, [models]);

  const needle = q.trim().toLowerCase();
  const match = (m: ModelInfo) => !needle || `${rowTitle(m)} ${m.name} ${m.cloud?.label ?? ""} ${m.cloud?.providerName ?? ""}`.toLowerCase().includes(needle);

  const sections = useMemo(() => {
    const out: Section[] = [];
    const browsing = !needle && filter === "all";
    if (browsing && models.length >= 4) {
      const fm = favs.map((n) => models.find((m) => m.name === n)).filter(Boolean) as ModelInfo[];
      if (fm.length) out.push({ key: "fav", title: "Favourites", kind: "fav", items: fm });
    }
    if (browsing && models.length > 6) {
      const rm = recent.filter((n) => !favs.includes(n)).map((n) => models.find((m) => m.name === n)).filter(Boolean).slice(0, 3) as ModelInfo[];
      if (rm.length) out.push({ key: "recent", title: "Recent", kind: "recent", items: rm });
    }
    for (const g of groups) {
      if (filter !== "all" && filter !== g.key) continue;
      const items = g.items.filter(match);
      if (items.length) out.push({ ...g, items });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, needle, filter, favs, recent, models, aliases]);

  const rows: Row[] = useMemo(() => sections.flatMap((s) => s.items.map((m) => ({ m, sec: s.key }))), [sections]);
  useEffect(() => {
    const i = rows.findIndex((r) => r.m.name === value);
    setActive(i >= 0 ? i : 0);
    // only when the filter results change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needle, filter, rows, value]);
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, rows.length]);

  const selected = models.find((m) => m.name === value);
  const showFilters = groups.length > 1;
  useEffect(() => {
    if (filter !== "all" && !groups.some((g) => g.key === filter)) setFilter("all");
  }, [groups, filter]);

  const pick = (name: string, close: () => void) => {
    setRecent(pushRecent(name));
    onChange(name);
    close();
  };

  return (
    <>
    <Popover
      className="w-[420px] max-w-[calc(100vw-32px)] overflow-hidden !p-0"
      side={compact ? "top" : "bottom"}
      align="left"
      trigger={(toggle, open) => (
        <button
          onClick={() => {
            if (!open) {
              setQ("");
              setFilter("all");
              setFavs(getFavs());
              setRecent(getRecent());
            }
            toggle();
          }}
          aria-expanded={open}
          aria-haspopup="listbox"
          data-testid="model-menu"
          aria-label="Choose model"
          className={`press flex h-9 max-w-full min-w-0 items-center gap-1.5 rounded-[16px] border border-line2 hover:border-ac aria-expanded:border-ac pl-2.5 pr-2 text-[13.5px] font-medium text-tx hover:bg-hover ${open ? "bg-active" : ""}`}
        >
          {selected?.cloud && !selected.cloud.local && <Cloud size={15} className="shrink-0 text-warn" aria-label="Cloud model" />}
          <span className="max-w-[220px] truncate">{value ? (selected ? rowTitle(selected) : displayModel(value)) : "Choose a model"}</span>
          {value && !selected && status !== "loading" && <span title="Selected model is unavailable" aria-label="Selected model is unavailable" className="text-[11px] text-warn">Unavailable</span>}
          <ChevronDown size={14} className={`shrink-0 text-mu transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
      )}
    >
      {(close) => (
        <div
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!rows.length) return;
              setActive((a) => (e.key === "ArrowDown" ? (a + 1) % rows.length : (a - 1 + rows.length) % rows.length));
            } else if (e.key === "Home" || e.key === "End") {
              if ((e.target as HTMLElement).tagName === "INPUT" && q) return;
              e.preventDefault();
              setActive(e.key === "Home" ? 0 : Math.max(0, rows.length - 1));
            } else if (e.key === "Enter" && (e.target as HTMLElement).tagName !== "BUTTON") {
              e.preventDefault();
              const r = rows[active];
              if (r) pick(r.m.name, close);
            }
          }}
        >
          <div className="flex h-11 items-center gap-2.5 border-b border-line px-4">
            <Search size={15} className="shrink-0 text-fa" />
            <input
              ref={searchRef}
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls="model-listbox"
              aria-activedescendant={rows[active] ? `mo-${rows[active].sec}-${rows[active].m.name}` : undefined}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search models"
              className="h-full flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fa"
            />
            {q && (
              <button onClick={() => { setQ(""); searchRef.current?.focus(); }} aria-label="Clear search" className="flex h-6 w-6 items-center justify-center rounded-pill text-fa hover:bg-hover hover:text-tx">
                <X size={13} />
              </button>
            )}
          </div>
          {showFilters && (
            <div className="flex gap-1.5 overflow-x-auto border-b border-line px-3 py-2" role="group" aria-label="Show models from">
              {[{ key: "all", label: "All" }, ...groups.map((g) => ({ key: g.key, label: g.title! }))].map((f) => (
                <button
                  key={f.key}
                  data-testid={`model-filter-${f.key}`}
                  aria-pressed={filter === f.key}
                  onClick={() => {
                    setFilter(f.key);
                    searchRef.current?.focus();
                  }}
                  className={`press h-6 shrink-0 whitespace-nowrap rounded-pill px-2.5 text-[12px] font-semibold transition-colors ${filter === f.key ? "bg-acs text-ac" : "text-mu hover:bg-hover hover:text-tx"}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
          <div ref={listRef} id="model-listbox" role="listbox" aria-label="Models" className="max-h-[min(400px,calc(100vh-320px))] min-h-[120px] overflow-y-auto p-1.5">
            {status === "loading" && models.length === 0 && (
              <div className="space-y-2 p-2" data-testid="model-loading" aria-busy="true">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex animate-pulse items-center gap-3 rounded-item px-1 py-1.5">
                    <div className="h-8 w-8 rounded-ctl bg-hover" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 w-1/2 rounded bg-hover" />
                      <div className="h-2.5 w-3/4 rounded bg-hover" />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {note && (
              <div data-testid="model-note" className="m-1 flex items-start gap-2.5 rounded-card bg-hover p-3 text-[12.5px] leading-relaxed text-tx">
                <Cpu size={15} className="mt-0.5 shrink-0 text-mu" />
                <div className="flex-1">
                  <div className="font-semibold">{note.title}</div>
                  <div className="text-mu">{note.text}</div>
                </div>
                {note.action && (
                  <button
                    onClick={() => {
                      note.action!.run();
                      close();
                    }}
                    data-testid="model-note-action"
                    className="press flex h-7 shrink-0 items-center gap-1.5 rounded-pill bg-el px-2.5 text-[12px] font-semibold text-tx shadow-card hover:bg-active"
                  >
                    {note.action.label}
                  </button>
                )}
              </div>
            )}
            {models.length === 0 && status !== "loading" && (
              <div data-testid="model-empty" className="space-y-2 p-2">
                <div className="px-1 pb-1 text-[13px] text-mu">No models yet. Connect an engine on this PC:</div>
                {onSetupLlama && (
                  <button
                    onClick={() => {
                      onSetupLlama();
                      close();
                    }}
                    data-testid="menu-setup-llama"
                    className="lift flex w-full items-start gap-3 rounded-card border border-line bg-el p-3 text-left hover:border-line2"
                  >
                    <Cpu size={17} className="mt-0.5 shrink-0 text-ac" />
                    <span>
                      <span className="block text-[13.5px] font-semibold">llama.cpp</span>
                      <span className="block text-[12.5px] text-mu">Run any .gguf model file, or connect to your llama-server.</span>
                    </span>
                  </button>
                )}
                {onGetModels && (
                  <button
                    onClick={() => {
                      onGetModels();
                      close();
                    }}
                    className="lift flex w-full items-start gap-3 rounded-card border border-line bg-el p-3 text-left hover:border-line2"
                  >
                    <Download size={17} className="mt-0.5 shrink-0 text-ac" />
                    <span>
                      <span className="block text-[13.5px] font-semibold">Ollama</span>
                      <span className="block text-[12.5px] text-mu">Ollama downloads models for you.</span>
                    </span>
                  </button>
                )}
              </div>
            )}
            {models.length > 0 && rows.length === 0 && (
              <div className="px-3 py-6 text-center text-[13px] text-mu" data-testid="model-nomatch">
                {q.trim() ? `No models match "${q}".` : "No models available in this group."}
                {onGetModels && (
                  <div className="mt-1">
                    <button
                      className="font-semibold text-ac hover:underline"
                      onClick={() => {
                        onGetModels();
                        close();
                      }}
                    >
                      Look in the model library
                    </button>
                  </div>
                )}
              </div>
            )}
            {sections.map((sec) => (
              <div key={sec.key} data-testid={`model-group-${sec.key}`} role="group" aria-label={sec.title ?? undefined}>
                <div className="flex items-center gap-1.5 px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-fa">
                  {sec.kind === "cloud" ? <Cloud size={12} className="text-warn" /> : sec.kind === "fav" ? <Star size={12} /> : <Cpu size={12} />}
                  <span className="truncate">{sec.title}</span>
                  {sec.kind === "cloud" && <span className="rounded-pill bg-warns px-1.5 py-0.5 text-[9.5px] normal-case tracking-normal text-warn">Cloud</span>}
                  {sec.kind === "local" && <span className="rounded-pill bg-oks px-1.5 py-0.5 text-[9.5px] normal-case tracking-normal text-ok">Local</span>}
                </div>
                {sec.items.map((m) => {
                  const idx = rows.findIndex((r) => r.sec === sec.key && r.m.name === m.name);
                  const on = idx === active;
                  const fav = favs.includes(m.name);
                  return (
                    <div
                      key={m.name}
                      id={`mo-${sec.key}-${m.name}`}
                      role="option"
                      aria-selected={m.name === value}
                      data-testid="model-option"
                      data-active={on}
                      onMouseMove={() => idx !== active && setActive(idx)}
                      onClick={() => pick(m.name, close)}
                      className={`group/row flex w-full cursor-pointer items-center gap-3 rounded-item px-3 py-2 text-left transition-colors duration-100 ${on ? "bg-hover" : ""} ${m.name === value ? "!bg-active" : ""}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-[13.5px] font-semibold text-tx">{rowTitle(m)}</span>
                          {m.name === defaultModel && <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-wide text-ac">Default</span>}
                        </div>
                        <div className="mt-0.5 truncate text-[12px] text-mu">{rowSub(m)}</div>
                      </div>
                      <CapabilityBadges caps={m.capabilities} compact />
                      <button
                        type="button"
                        title="Rename model"
                        aria-label={"Rename " + rowTitle(m)}
                        data-testid="rename-model"
                        className="press flex h-7 w-7 shrink-0 items-center justify-center rounded-btn text-mu hover:bg-el hover:text-ac focus-visible:opacity-100 group-hover/row:opacity-100"
                        onClick={(event) => {
                          event.stopPropagation();
                          close();
                          setDraft(rowTitle(m));
                          setEditing(m);
                        }}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        tabIndex={-1}
                        aria-label={fav ? `Remove ${rowTitle(m)} from favourites` : `Add ${rowTitle(m)} to favourites`}
                        title={fav ? "Remove from favourites" : "Add to favourites"}
                        data-testid="model-fav"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFavs(toggleFav(m.name));
                          searchRef.current?.focus();
                        }}
                        className={`press flex h-7 w-7 shrink-0 items-center justify-center rounded-pill transition-opacity hover:bg-active ${fav ? "opacity-100" : "opacity-0 group-hover/row:opacity-100"} ${on ? "opacity-100" : ""}`}
                      >
                        <Star size={14} className={fav ? "fill-ac text-ac" : "text-fa"} />
                      </button>
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center">{m.name === value && <Check size={16} className="text-ac" />}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="border-t border-line p-1.5">
            <div className="flex items-center gap-1">
              {onGetModels && (
                <button onClick={() => { onGetModels(); close(); }} data-testid="menu-get-models" className="press flex h-8 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-item px-2 text-[12.5px] font-semibold text-ac transition-colors hover:bg-acs">
                  <Download size={14} className="shrink-0" /> Get models
                </button>
              )}
              {onAddProvider && (
                <button onClick={() => { onAddProvider(); close(); }} data-testid="menu-add-provider" className="press flex h-8 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-item px-2 text-[12.5px] font-semibold text-ac transition-colors hover:bg-acs">
                  <Plus size={14} className="shrink-0" /> Add provider
                </button>
              )}
              {onManage && (
                <button onClick={() => { onManage(); close(); }} data-testid="menu-manage-models" className="press flex h-8 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-item px-2 text-[12.5px] font-semibold text-mu transition-colors hover:bg-hover hover:text-tx">
                  <Settings2 size={14} className="shrink-0" /> Manage
                </button>
              )}
            </div>
            {selected && value !== defaultModel && (
              <button
                onClick={() => {
                  onSetDefault(value);
                  close();
                }}
                data-testid="menu-set-default"
                className="mt-0.5 flex h-8 w-full items-center gap-2.5 rounded-item px-3 text-left text-[12.5px] text-mu transition-colors hover:bg-hover hover:text-tx"
              >
                <Star size={14} className="shrink-0" /> <span className="truncate">Use {displayModel(value)} for new chats by default</span>
              </button>
            )}
          </div>
        </div>
      )}
    </Popover>
    {editing && (
      <Modal title="Rename model" desc="Only the display name changes on this device." onClose={() => setEditing(null)}>
        <form onSubmit={(event) => {
          event.preventDefault();
          const name = draft.trim();
          if (!name) return;
          onRename(editing.name, name === originalTitle(editing) ? "" : name);
          setEditing(null);
        }}>
          <label className="block text-[13px] font-medium">
            Display name
            <input autoFocus className="field mt-2 w-full" value={draft} maxLength={80}
              onFocus={(event) => event.target.select()} onChange={(event) => setDraft(event.target.value)} />
          </label>
          <p className="mt-2 break-all text-xs text-mu">Model ID · {editing.cloud?.modelId || editing.name}</p>
          <div className="mt-5 flex items-center gap-2">
            <Button variant="ghost" disabled={!modelAlias(editing.name)} onClick={() => {
              onRename(editing.name, "");
              setEditing(null);
            }}>Reset name</Button>
            <div className="flex-1" />
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!draft.trim()}>Save</Button>
          </div>
        </form>
      </Modal>
    )}
    </>
  );
}
