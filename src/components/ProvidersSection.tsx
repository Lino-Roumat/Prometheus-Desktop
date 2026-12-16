import { useEffect, useMemo, useRef, useState } from "react";
import { Cloud, CheckCircle2, ChevronDown, Cpu, KeyRound, Plus, RefreshCw, Trash2, XCircle, X } from "./icons";
import { Badge, Button, SearchField, Switch } from "./ui";
import { AddProvider, errText } from "./AddProvider";
import { CapabilityBadges } from "./ModelDropdown";
import { fetchModels, isLocalUrl, keyClear, keySet, keyStatus, presetOf, prettyModelId, type Provider, type ProviderKind } from "../lib/providers";
import { isLlama } from "../lib/modelCatalog";

/** Settings > Models > Providers: connect Llama servers, cloud services (OpenAI, OpenRouter...) or your own OpenAI-compatible server. */
export function ProvidersSection({ providers, onChange, addRequest }: { providers: Provider[]; onChange: (p: Provider[]) => void; addRequest?: { kind?: ProviderKind; n: number } | null }) {
  const [adding, setAdding] = useState<{ kind?: ProviderKind } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState<Record<string, boolean>>({});
  const handled = useRef(0);

  // Deep link: another screen asked for the Add a provider steps (for example from the model menu).
  useEffect(() => {
    if (addRequest && addRequest.n !== handled.current) {
      handled.current = addRequest.n;
      setAdding({ kind: addRequest.kind });
    }
  }, [addRequest]);

  useEffect(() => {
    let live = true;
    for (const p of providers) {
      if (hasKey[p.id] !== undefined) continue;
      keyStatus(p.id)
        .then((k) => live && setHasKey((h) => ({ ...h, [p.id]: k })))
        .catch(() => live && setHasKey((h) => ({ ...h, [p.id]: false })));
    }
    return () => {
      live = false;
    };
  }, [providers, hasKey]);

  const update = (id: string, patch: Partial<Provider>) => onChange(providers.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const remove = async (p: Provider) => {
    await keyClear(p.id).catch(() => {});
    onChange(providers.filter((x) => x.id !== p.id));
    if (openId === p.id) setOpenId(null);
  };

  return (
    <div data-testid="providers">
      {providers.length === 0 ? (
        <div className="mb-4 rounded-card border border-dashed border-line2 bg-el px-6 py-8 text-center" data-testid="providers-empty">
          <div className="text-[14px] font-semibold text-tx">No providers connected yet</div>
          <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-mu">Already run Llama with llama.cpp or LM Studio? Connect it in a minute. You can also add OpenRouter or Groq for hosted Llama, or any other cloud service.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button variant="primary" icon={<Cpu size={15} />} onClick={() => setAdding({ kind: "llamacpp" })} data-testid="add-llama-server">
              Connect Llama server
            </Button>
            <Button variant="secondary" icon={<Plus size={15} />} onClick={() => setAdding({})} data-testid="add-provider">
              Add a provider
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {providers.map((p) => (
              <ProviderCard
                key={p.id}
                p={p}
                fresh={freshId === p.id}
                hasKey={hasKey[p.id]}
                open={openId === p.id}
                onToggle={() => setOpenId(openId === p.id ? null : p.id)}
                onUpdate={(patch) => update(p.id, patch)}
                onKeySaved={() => setHasKey((h) => ({ ...h, [p.id]: true }))}
                onRemove={() => remove(p)}
              />
            ))}
          </div>
          <div className="mt-4">
            <Button variant="secondary" icon={<Plus size={15} />} onClick={() => setAdding({})} data-testid="add-provider">
              Add a provider
            </Button>
          </div>
        </>
      )}
      <div className="mt-6 flex items-start gap-2.5 border-t border-line pt-4 text-[12.5px] leading-relaxed text-mu" data-testid="cloud-note">
        <Cloud size={15} className="mt-0.5 shrink-0 text-warn" />
        <p>
          <span className="font-semibold text-tx">Cloud models send your chat to the provider.</span> Your messages, pictures, files and any knowledge passages used in a chat go over the internet to the company that runs the model. Models on this PC (Ollama, or a Llama server here) never do. API keys are kept in the Windows credential store, never in the chat database.
        </p>
      </div>
      {adding && (
        <AddProvider
          initialKind={adding.kind}
          onClose={() => setAdding(null)}
          onAdded={(p, keySaved) => {
            onChange([...providers, p]);
            setHasKey((h) => ({ ...h, [p.id]: keySaved }));
            setOpenId(null);
            setFreshId(p.id);
            setAdding(null);
          }}
        />
      )}
    </div>
  );
}

function ProviderCard({
  p,
  fresh,
  hasKey,
  open,
  onToggle,
  onUpdate,
  onKeySaved,
  onRemove,
}: {
  p: Provider;
  fresh: boolean;
  hasKey: boolean | undefined;
  open: boolean;
  onToggle: () => void;
  onUpdate: (patch: Partial<Provider>) => void;
  onKeySaved: () => void;
  onRemove: () => void;
}) {
  const local = isLocalUrl(p.baseUrl);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newKey, setNewKey] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [showFresh, setShowFresh] = useState(fresh);
  const llamas = p.models.filter((m) => isLlama(m.id)).length;
  const shown = useMemo(() => p.models.filter((m) => `${m.id} ${m.name}`.toLowerCase().includes(q.toLowerCase())), [p.models, q]);

  const refresh = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const list = await fetchModels(p.kind, p.baseUrl, p.id);
      onUpdate({ models: list, enabled: p.enabled.filter((id) => list.some((m) => m.id === id)) });
      setMsg({ ok: true, text: `Connected. ${list.length} models available.` });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  };
  const saveKey = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const list = await fetchModels(p.kind, p.baseUrl, p.id, newKey);
      await keySet(p.id, newKey);
      onKeySaved();
      setNewKey("");
      onUpdate({ models: list, enabled: p.enabled.filter((id) => list.some((m) => m.id === id)) });
      setMsg({ ok: true, text: "New key saved." });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: string, on: boolean) => onUpdate({ enabled: on ? [...p.enabled, id] : p.enabled.filter((x) => x !== id) });

  return (
    <div data-testid="provider-card" data-provider={p.name} className="overflow-hidden rounded-card border border-line bg-el">
      <div className="flex items-center gap-3 px-4 py-3">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-ctl ${local ? "bg-oks text-ok" : "bg-warns text-warn"}`}>{local ? <Cpu size={17} /> : <Cloud size={17} />}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[14px] font-semibold text-tx">{p.name}</span>
            <Badge tone={local ? "ok" : "warn"}>{local ? "On this PC" : "Cloud"}</Badge>
            {llamas > 0 && <Badge tone="accent">Llama</Badge>}
          </div>
          <div className="mt-0.5 truncate text-[12.5px] text-mu">
            {p.enabled.length} of {p.models.length} models on · {hasKey === undefined ? "…" : hasKey ? "key saved securely" : presetOf(p.kind).needsKey ? "no key yet" : "no key needed"} · {p.baseUrl}
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onToggle} aria-expanded={open} data-testid="manage-provider" icon={<ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />}>
          {open ? "Close" : "Models"}
        </Button>
      </div>
      {showFresh && !open && (
        <div data-testid="provider-success" className="flex animate-fade-in items-center gap-2 border-t border-line bg-oks px-4 py-2.5 text-[13px] text-tx">
          <CheckCircle2 size={15} className="shrink-0 text-ok" />
          <span className="flex-1">
            Connected. {p.enabled.length} model{p.enabled.length === 1 ? " is" : "s are"} now in the model menu in the message box.
          </span>
          <button onClick={() => setShowFresh(false)} aria-label="Dismiss" className="flex h-6 w-6 items-center justify-center rounded-pill text-mu hover:bg-hover hover:text-tx">
            <X size={13} />
          </button>
        </div>
      )}
      {open && (
        <div className="space-y-3 border-t border-line bg-bg/40 px-4 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" loading={busy} icon={<RefreshCw size={14} />} onClick={refresh} data-testid="test-provider">
              Test connection and refresh models
            </Button>
            <div className="flex-1" />
            {confirmRemove ? (
              <>
                <span className="text-[12.5px] text-mu">Remove this provider and its key?</span>
                <Button size="sm" variant="danger" onClick={onRemove} data-testid="confirm-remove">
                  Remove
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>
                  Keep
                </Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => setConfirmRemove(true)} data-testid="remove-provider">
                Remove
              </Button>
            )}
          </div>
          {msg && (
            <div className={`flex items-start gap-2 text-[13px] ${msg.ok ? "text-ok" : "text-err"}`} data-testid="provider-msg">
              {msg.ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <XCircle size={15} className="mt-0.5 shrink-0" />}
              <span>{msg.text}</span>
            </div>
          )}
          {(presetOf(p.kind).needsKey || p.kind === "custom" || hasKey) && <div className="flex items-center gap-2">
            <input className="field flex-1" type="password" autoComplete="off" spellCheck={false} placeholder={hasKey ? "Replace the saved API key" : "Paste an API key"} value={newKey} onChange={(e) => setNewKey(e.target.value)} />
            <Button size="md" variant="secondary" icon={<KeyRound size={14} />} disabled={!newKey.trim() || busy} onClick={saveKey}>
              Save key
            </Button>
          </div>}
          <div className="flex items-center gap-2">
            <SearchField fieldSize="sm" className="flex-1" placeholder="Search models" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} />
            <Button size="sm" variant="ghost" onClick={() => onUpdate({ enabled: [...new Set([...p.enabled, ...shown.map((m) => m.id)])] })}>
              Turn on shown
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onUpdate({ enabled: p.enabled.filter((id) => !shown.some((m) => m.id === id)) })}>
              Turn off shown
            </Button>
          </div>
          <div className="max-h-72 overflow-y-auto rounded-ctl border border-line bg-el">
            {shown.length === 0 && <div className="px-4 py-3 text-[13px] text-mu">No models match.</div>}
            {shown.slice(0, 300).map((m) => (
              <div key={m.id} data-testid="provider-model" className="flex items-center gap-3 border-b border-line px-4 py-2 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-[13.5px] font-semibold text-tx">{prettyModelId(m.name)}</span>
                    {isLlama(m.id) && <Badge tone="accent" className="!h-5 !px-2 !text-[10.5px]">Llama</Badge>}
                    <CapabilityBadges caps={[...(m.vision ? ["vision"] : []), ...(m.thinking ? ["thinking"] : [])]} />
                  </div>
                  <div className="truncate text-[12px] text-mu">{[m.id !== m.name ? m.id : null, m.context_length ? `${Math.round(m.context_length / 1000)}K context` : null].filter(Boolean).join(" · ")}</div>
                </div>
                <Switch on={p.enabled.includes(m.id)} onChange={(v) => toggle(m.id, v)} label={`Use ${m.name}`} />
              </div>
            ))}
          </div>
          {shown.length > 300 && <p className="text-[12px] text-mu">Showing the first 300. Search to narrow the list.</p>}
        </div>
      )}
    </div>
  );
}
