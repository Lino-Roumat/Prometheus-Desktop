import { useEffect, useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Cloud, Check, CheckCircle2, ChevronDown, Cpu, ExternalLink, KeyRound, Plus, RefreshCw, Trash2, XCircle } from "./icons";
import { Badge, Button, SearchField, Spinner, Switch } from "./ui";
import { Field, Modal } from "./Modal";
import { CapabilityBadges } from "./ModelDropdown";
import { PRESETS, fetchModels, isLocalUrl, keyClear, keySet, keyStatus, presetOf, suggestEnabled, type Provider, type ProviderKind } from "../lib/providers";

const errText = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error:\s*/, "");

/** Settings > Models > Providers: connect cloud services (OpenAI, OpenRouter...) or your own OpenAI-compatible server. */
export function ProvidersSection({ providers, onChange }: { providers: Provider[]; onChange: (p: Provider[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState<Record<string, boolean>>({});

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
      <div className="mb-3 flex items-start gap-3 rounded-card border border-line bg-warns p-4 text-[13px] leading-relaxed text-tx">
        <Cloud size={18} className="mt-0.5 shrink-0 text-warn" />
        <p>
          <span className="font-semibold">Cloud models send your chat to the provider.</span> Your messages, pictures, files and any knowledge passages used in a chat go over the internet to the company that runs the model. Models on your computer (Ollama) never do. API keys are kept in the Windows credential store, never in the chat database.
        </p>
      </div>

      {providers.length === 0 && <p className="mb-3 text-[13px] text-mu">No providers connected yet.</p>}
      <div className="space-y-3">
        {providers.map((p) => (
          <ProviderCard
            key={p.id}
            p={p}
            hasKey={hasKey[p.id]}
            open={openId === p.id}
            onToggle={() => setOpenId(openId === p.id ? null : p.id)}
            onUpdate={(patch) => update(p.id, patch)}
            onKeySaved={() => setHasKey((h) => ({ ...h, [p.id]: true }))}
            onRemove={() => remove(p)}
          />
        ))}
      </div>
      <div className="mt-3">
        <Button variant="secondary" icon={<Plus size={15} />} onClick={() => setAdding(true)} data-testid="add-provider">
          Add a provider
        </Button>
      </div>
      {adding && (
        <AddProvider
          onClose={() => setAdding(false)}
          onAdded={(p) => {
            onChange([...providers, p]);
            setHasKey((h) => ({ ...h, [p.id]: true }));
            setOpenId(p.id);
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}

function ProviderCard({
  p,
  hasKey,
  open,
  onToggle,
  onUpdate,
  onKeySaved,
  onRemove,
}: {
  p: Provider;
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
          </div>
          <div className="mt-0.5 truncate text-[12.5px] text-mu">
            {p.enabled.length} of {p.models.length} models on · {hasKey === undefined ? "…" : hasKey ? "key saved securely" : presetOf(p.kind).needsKey ? "no key yet" : "no key needed"} · {p.baseUrl}
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onToggle} aria-expanded={open} data-testid="manage-provider" icon={<ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />}>
          {open ? "Close" : "Models"}
        </Button>
      </div>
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
          <div className="flex items-center gap-2">
            <input className="field flex-1" type="password" autoComplete="off" spellCheck={false} placeholder={hasKey ? "Replace the saved API key" : "Paste an API key"} value={newKey} onChange={(e) => setNewKey(e.target.value)} />
            <Button size="md" variant="secondary" icon={<KeyRound size={14} />} disabled={!newKey.trim() || busy} onClick={saveKey}>
              Save key
            </Button>
          </div>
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
                    <span className="truncate text-[13.5px] font-semibold text-tx">{m.name}</span>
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

function AddProvider({ onClose, onAdded }: { onClose: () => void; onAdded: (p: Provider) => void }) {
  const [kind, setKind] = useState<ProviderKind>("openrouter");
  const preset = presetOf(kind);
  const [name, setName] = useState(preset.label);
  const [baseUrl, setBaseUrl] = useState(preset.baseUrl);
  const [key, setKey] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const local = isLocalUrl(baseUrl);

  const pick = (k: ProviderKind) => {
    const pr = presetOf(k);
    setKind(k);
    setName(pr.label);
    setBaseUrl(pr.baseUrl);
    setResult(null);
  };
  const needKey = preset.needsKey && !key.trim();
  const ready = !!name.trim() && !!baseUrl.trim() && !needKey && (local || agree);

  const run = async (mode: "test" | "save") => {
    setBusy(mode);
    setResult(null);
    const id = crypto.randomUUID();
    try {
      const list = await fetchModels(kind, baseUrl, id, key);
      if (mode === "test") {
        setResult({ ok: true, text: `Connected. ${list.length} models available.` });
        return;
      }
      if (key.trim()) await keySet(id, key);
      onAdded({ id, kind, name: name.trim(), baseUrl: baseUrl.trim().replace(/\/+$/, ""), models: list, enabled: suggestEnabled(kind, list) });
    } catch (e) {
      setResult({ ok: false, text: errText(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      title="Add a provider"
      desc="Connect a cloud service or your own server to chat with its models."
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="secondary" size="lg" loading={busy === "test"} disabled={!ready || busy !== null} onClick={() => run("test")} data-testid="test-connection">
            Test connection
          </Button>
          <Button variant="primary" size="lg" loading={busy === "save"} disabled={!ready || busy !== null} onClick={() => run("save")} data-testid="connect-provider">
            Connect
          </Button>
        </>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {PRESETS.map((p) => (
          <button
            key={p.kind}
            onClick={() => pick(p.kind)}
            data-testid={`preset-${p.kind}`}
            aria-pressed={kind === p.kind}
            className={`press flex h-11 items-center gap-2 rounded-ctl border px-3 text-left text-[13px] font-semibold transition-colors ${kind === p.kind ? "border-ac bg-acs text-ac" : "border-line2 bg-el text-tx hover:bg-hover"}`}
          >
            {kind === p.kind ? <Check size={14} /> : p.kind === "custom" ? <Cpu size={14} className="text-fa" /> : <Cloud size={14} className="text-fa" />}
            <span className="truncate">{p.label}</span>
          </button>
        ))}
      </div>
      <p className="mb-4 text-[13px] leading-relaxed text-mu">{preset.blurb}</p>
      <Field label="Name">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} data-testid="provider-name" />
      </Field>
      <Field label="Address" hint={kind === "custom" ? "The part before /chat/completions, usually ending in /v1. LM Studio: http://localhost:1234/v1. llama.cpp: http://localhost:8080/v1." : "Leave this as is unless you use a proxy."}>
        <input className="field" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} spellCheck={false} data-testid="provider-url" />
      </Field>
      <Field label={preset.needsKey ? "API key" : "API key (only if the server asks for one)"} hint="Saved in the Windows credential store. Prometheus can use it but never shows it again.">
        <div className="flex items-center gap-2">
          <input className="field flex-1" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste your key" data-testid="provider-key" />
          {preset.keyUrl && (
            <Button variant="ghost" size="md" icon={<ExternalLink size={14} />} onClick={() => openUrl(preset.keyUrl!)}>
              Get a key
            </Button>
          )}
        </div>
      </Field>
      {local ? (
        <p className="text-[12.5px] leading-relaxed text-mu">This address is on your own computer, so chats with its models stay on this PC.</p>
      ) : (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-ctl border border-line bg-warns p-3 text-[13px] leading-relaxed text-tx">
          <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} data-testid="provider-consent" />
          <span>
            I understand that chats with this provider's models are sent over the internet to <b>{name || "the provider"}</b>, which handles them under its own terms.
          </span>
        </label>
      )}
      {busy && (
        <div className="mt-3 flex items-center gap-2 text-[13px] text-mu">
          <Spinner size={14} /> Checking…
        </div>
      )}
      {result && (
        <div className={`mt-3 flex items-start gap-2 text-[13px] ${result.ok ? "text-ok" : "text-err"}`} data-testid="add-result">
          {result.ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <XCircle size={15} className="mt-0.5 shrink-0" />}
          <span>{result.text}</span>
        </div>
      )}
    </Modal>
  );
}
