import { useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowLeft, Check, CheckCircle2, Cloud, Cpu, ExternalLink, XCircle } from "./icons";
import { Badge, Button, SearchField, Spinner, Switch } from "./ui";
import { Field, Modal } from "./Modal";
import { CapabilityBadges } from "./ModelDropdown";
import { PRESETS, fetchModels, isLocalUrl, keyClear, keySet, presetOf, prettyModelId, suggestEnabled, type CloudModel, type Provider, type ProviderKind } from "../lib/providers";
import { isLlama } from "../lib/modelCatalog";

export const errText = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error:\s*/, "");

type Step = "choose" | "connect" | "models";
const STEP_NO: Record<Step, number> = { choose: 1, connect: 2, models: 3 };
const STEP_NAME: Record<Step, string> = { choose: "Choose", connect: "Connect", models: "Pick models" };

function Stepper({ step }: { step: Step }) {
  return (
    <ol className="mb-5 flex items-center gap-2 text-[12.5px]" aria-label="Progress">
      {(Object.keys(STEP_NO) as Step[]).map((s, i) => {
        const done = STEP_NO[s] < STEP_NO[step];
        const on = s === step;
        return (
          <li key={s} aria-current={on ? "step" : undefined} className="flex items-center gap-2">
            {i > 0 && <span className={`h-px w-6 ${done || on ? "bg-ac" : "bg-line2"}`} />}
            <span className={`flex h-5 w-5 items-center justify-center rounded-pill text-[11px] font-semibold ${done ? "bg-ac text-act" : on ? "bg-acs text-ac" : "bg-hover text-fa"}`}>{done ? <Check size={12} /> : i + 1}</span>
            <span className={on ? "font-semibold text-tx" : "text-mu"}>{STEP_NAME[s]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Add a provider in three clear steps: choose, connect (key, test, consent), then pick which models to switch on. */
export function AddProvider({ initialKind, onClose, onAdded }: { initialKind?: ProviderKind; onClose: () => void; onAdded: (p: Provider, keySaved: boolean) => void }) {
  const id = useRef(crypto.randomUUID()).current;
  const [step, setStep] = useState<Step>(initialKind ? "connect" : "choose");
  const [kind, setKind] = useState<ProviderKind>(initialKind ?? "llamacpp");
  const preset = presetOf(kind);
  const [name, setName] = useState(preset.label);
  const [baseUrl, setBaseUrl] = useState(preset.baseUrl);
  const [key, setKey] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState<"test" | "connect" | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [list, setList] = useState<CloudModel[]>([]);
  const [enabled, setEnabled] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const keySaved = useRef(false);
  const local = isLocalUrl(baseUrl);

  const choose = (k: ProviderKind) => {
    const pr = presetOf(k);
    setKind(k);
    setName(pr.label);
    setBaseUrl(pr.baseUrl);
    setResult(null);
    setAgree(false);
    setStep("connect");
  };
  const needKey = preset.needsKey && !key.trim();
  const ready = !!name.trim() && !!baseUrl.trim() && !needKey && (local || agree);

  const cancel = async () => {
    if (keySaved.current) await keyClear(id).catch(() => {});
    onClose();
  };

  const run = async (mode: "test" | "connect") => {
    setBusy(mode);
    setResult(null);
    try {
      const models = await fetchModels(kind, baseUrl.trim(), id, key);
      if (mode === "test") {
        setResult({ ok: true, text: models.length ? `Connected. ${models.length} model${models.length === 1 ? "" : "s"} available.` : "Connected, but the server reports no models yet. Load a model in it, then test again." });
        return;
      }
      if (key.trim()) {
        await keySet(id, key);
        keySaved.current = true;
      }
      setList(models);
      setEnabled(suggestEnabled(kind, models));
      setStep("models");
    } catch (e) {
      const t = errText(e);
      setResult({ ok: false, text: local && /^Could not reach/.test(t) ? `Nothing answered at ${baseUrl.trim()}. Make sure the server is running and the port is right.` : t });
    } finally {
      setBusy(null);
    }
  };

  const finish = () => onAdded({ id, kind, name: name.trim(), baseUrl: baseUrl.trim().replace(/\/+$/, ""), models: list, enabled }, keySaved.current);

  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    const f = list.filter((m) => !n || `${m.id} ${m.name} ${isLlama(m.id) ? "llama" : ""}`.toLowerCase().includes(n));
    // Llama models first, so they are easy to find in OpenRouter and Groq lists.
    return [...f].sort((a, b) => Number(isLlama(b.id)) - Number(isLlama(a.id)));
  }, [list, q]);
  const llamaCount = list.filter((m) => isLlama(m.id)).length;
  const set = (ids: string[], on: boolean) => setEnabled((e) => (on ? [...new Set([...e, ...ids])] : e.filter((x) => !ids.includes(x))));

  const footer =
    step === "choose" ? (
      <Button variant="ghost" size="lg" onClick={cancel}>
        Cancel
      </Button>
    ) : step === "connect" ? (
      <>
        <Button variant="ghost" size="lg" icon={<ArrowLeft size={15} />} onClick={() => setStep("choose")} data-testid="add-back">
          Back
        </Button>
        <div className="flex-1" />
        <Button variant="secondary" size="lg" loading={busy === "test"} disabled={!ready || busy !== null} onClick={() => run("test")} data-testid="test-connection">
          Test connection
        </Button>
        <Button variant="primary" size="lg" loading={busy === "connect"} disabled={!ready || busy !== null} onClick={() => run("connect")} data-testid="connect-provider">
          Connect
        </Button>
      </>
    ) : (
      <>
        <Button variant="ghost" size="lg" icon={<ArrowLeft size={15} />} onClick={() => setStep("connect")}>
          Back
        </Button>
        <div className="flex-1" />
        <span className="text-[12.5px] tabular-nums text-mu">{enabled.length} selected</span>
        <Button variant="primary" size="lg" disabled={list.length > 0 && enabled.length === 0} onClick={finish} data-testid="finish-provider">
          {list.length === 0 ? "Finish" : "Add to my models"}
        </Button>
      </>
    );

  const tile = (p: (typeof PRESETS)[number]) => (
    <button
      key={p.kind}
      onClick={() => choose(p.kind)}
      data-testid={`preset-${p.kind}`}
      className="lift press flex items-start gap-3 rounded-card border border-line bg-el p-3.5 text-left hover:border-line2"
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-ctl ${p.where === "local" ? "bg-oks text-ok" : "bg-warns text-warn"}`}>{p.where === "local" ? <Cpu size={17} /> : <Cloud size={17} />}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-semibold text-tx">
          {p.label}
          {p.kind === "llamacpp" && <Badge tone="accent">Recommended</Badge>}
        </span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-mu">{p.tagline}</span>
      </span>
    </button>
  );

  return (
    <Modal
      title={step === "models" ? `Choose ${name || "provider"} models` : step === "connect" ? `Connect ${preset.label}` : "Add a provider"}
      desc={step === "choose" ? "Connect a server on this PC or a cloud service to chat with its models." : step === "connect" ? preset.blurb : "Switch on the models you want in the message box menu. You can change this later."}
      onClose={cancel}
      wide
      footer={footer}
    >
      <Stepper step={step} />
      {step === "choose" && (
        <div data-testid="add-step-choose">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-fa">
            On this PC <Badge tone="ok">Private</Badge>
          </div>
          <div className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">{PRESETS.filter((p) => p.where === "local").map(tile)}</div>
          <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-fa">
            Cloud services <Badge tone="warn">Chats are sent online</Badge>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">{PRESETS.filter((p) => p.where === "cloud").map(tile)}</div>
        </div>
      )}
      {step === "connect" && (
        <div data-testid="add-step-connect">
          <Field label="Name">
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} data-testid="provider-name" />
          </Field>
          <Field label="Address" hint={preset.where === "local" ? "Where the server is listening. The default works unless you started it on another port." : "Leave this as is unless you use a proxy."}>
            <input className="field" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} spellCheck={false} data-testid="provider-url" />
          </Field>
          {(preset.needsKey || kind === "custom") && (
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
          )}
          {local ? (
            <div className="flex items-start gap-2.5 rounded-card bg-oks p-3 text-[13px] leading-relaxed text-tx">
              <Cpu size={16} className="mt-0.5 shrink-0 text-ok" />
              <span>This address is on your own computer, so chats with its models stay on this PC. No key needed.</span>
            </div>
          ) : (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-card border border-line bg-warns p-3 text-[13px] leading-relaxed text-tx">
              <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} data-testid="provider-consent" />
              <span>
                I understand that chats with this provider's models are sent over the internet to <b>{name || "the provider"}</b>, which handles them under its own terms.
              </span>
            </label>
          )}
          {busy && (
            <div className="mt-4 flex items-center gap-2 text-[13px] text-mu" role="status">
              <Spinner size={14} /> Checking the connection…
            </div>
          )}
          {result && (
            <div className={`mt-4 animate-fade-in rounded-card p-3 text-[13px] leading-relaxed ${result.ok ? "bg-oks" : "bg-errs"}`} data-testid="add-result" role="status">
              <div className={`flex items-start gap-2 ${result.ok ? "text-ok" : "text-err"}`}>
                {result.ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <XCircle size={15} className="mt-0.5 shrink-0" />}
                <span className="text-tx">{result.text}</span>
              </div>
              {!result.ok && preset.help && <p className="mt-1.5 pl-[23px] text-mu">{preset.help}</p>}
            </div>
          )}
        </div>
      )}
      {step === "models" && (
        <div data-testid="add-step-models">
          <div className="mb-3 flex items-center gap-2 rounded-card bg-oks px-3 py-2 text-[13px] text-tx" data-testid="add-connected">
            <CheckCircle2 size={15} className="shrink-0 text-ok" />
            <span>
              Connected to <b>{name}</b>. {list.length} model{list.length === 1 ? "" : "s"} found{llamaCount ? `, ${llamaCount} of them Llama` : ""}.
            </span>
          </div>
          {list.length === 0 ? (
            <div className="rounded-card border border-line p-4 text-[13px] leading-relaxed text-mu">
              The server did not list any models. {preset.help ?? "Check that a model is loaded, then add the provider again."} You can finish now and refresh the list later in Settings, Models.
            </div>
          ) : (
            <>
              <div className="mb-2 flex items-center gap-2">
                <SearchField fieldSize="sm" className="flex-1" placeholder="Search models" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} />
                <Button size="sm" variant="ghost" onClick={() => set(shown.map((m) => m.id), true)}>
                  Select shown
                </Button>
                <Button size="sm" variant="ghost" onClick={() => set(shown.map((m) => m.id), false)}>
                  Clear shown
                </Button>
              </div>
              <div className="max-h-72 overflow-y-auto rounded-card border border-line bg-el">
                {shown.length === 0 && <div className="px-4 py-4 text-center text-[13px] text-mu">No models match.</div>}
                {shown.slice(0, 300).map((m) => (
                  <div key={m.id} data-testid="add-model-row" className="flex items-center gap-3 border-b border-line px-4 py-2 last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-semibold text-tx">{prettyModelId(m.name)}</span>
                        {isLlama(m.id) && <Badge tone="accent" className="!h-5 !px-2 !text-[10.5px]">Llama</Badge>}
                        <CapabilityBadges caps={[...(m.vision ? ["vision"] : []), ...(m.thinking ? ["thinking"] : [])]} />
                      </div>
                      {(m.id !== m.name || m.context_length) && <div className="truncate text-[12px] text-mu">{[m.id !== m.name ? m.id : null, m.context_length ? `${Math.round(m.context_length / 1000)}K context` : null].filter(Boolean).join(" · ")}</div>}
                    </div>
                    <Switch on={enabled.includes(m.id)} onChange={(v) => set([m.id], v)} label={`Use ${m.name}`} />
                  </div>
                ))}
              </div>
              {shown.length > 300 && <p className="mt-2 text-[12px] text-mu">Showing the first 300. Search to narrow the list.</p>}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
