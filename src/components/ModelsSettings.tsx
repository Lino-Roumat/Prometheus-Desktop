import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Check, CheckCircle2, Cpu, Download, ExternalLink, RefreshCw, Star, Trash2, XCircle } from "./icons";
import { Badge, Button, Segmented, Spinner } from "./ui";
import { CapabilityBadges, modelMeta } from "./ModelDropdown";
import { ProvidersSection } from "./ProvidersSection";
import { Heading, Row } from "./settingsParts";
import { isLlama } from "../lib/modelCatalog";
import { modelLabel, type ProviderKind } from "../lib/providers";
import { formatSize, ollamaDelete } from "../lib/ollama";
import type { ModelInfo, Settings } from "../lib/types";

export type ModelsTab = "pc" | "providers" | "defaults";
export interface ModelsIntent {
  n: number;
  tab: ModelsTab;
  /** open the Add a provider steps, on this preset when given */
  add?: boolean;
  kind?: ProviderKind;
}

const Card = ({ children, className = "", ...r }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={`rounded-card border border-line bg-el ${className}`} {...r}>
    {children}
  </div>
);

/** Settings > Models, split in three tabs: models on this PC, providers (Llama servers and cloud), and defaults. */
export function ModelsSettings({
  settings,
  models,
  ollamaOk,
  intent,
  onChange,
  onOpenGetModels,
  onRecheck,
  onRefreshModels,
}: {
  settings: Settings;
  models: ModelInfo[];
  ollamaOk: boolean | null;
  intent: ModelsIntent | null;
  onChange: (patch: Partial<Settings>) => void;
  onOpenGetModels: () => void;
  onRecheck: () => void;
  onRefreshModels: () => void;
}) {
  const s = settings;
  const local = models.filter((m) => !m.cloud);
  const [tab, setTab] = useState<ModelsTab>(intent?.tab ?? (local.length === 0 && s.providers.length > 0 ? "providers" : "pc"));
  const [url, setUrl] = useState(s.ollamaUrl);
  const [prompt, setPrompt] = useState(s.systemPrompt);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [lastIntent, setLastIntent] = useState(intent?.n ?? 0);
  useEffect(() => setUrl(s.ollamaUrl), [s.ollamaUrl]);
  useEffect(() => setPrompt(s.systemPrompt), [s.systemPrompt]);
  // A deep link from another screen (for example the model menu) switches the tab.
  useEffect(() => {
    if (intent && intent.n !== lastIntent) {
      setLastIntent(intent.n);
      setTab(intent.tab);
    }
  }, [intent, lastIntent]);

  const hasLlama = local.some((m) => isLlama(m.name)) || s.providers.some((p) => p.models.some((m) => isLlama(m.id)) && p.enabled.length > 0);
  const recheck = async () => {
    setChecking(true);
    await Promise.resolve(onRecheck());
    setTimeout(() => setChecking(false), 500);
  };

  return (
    <>
      <Heading title="Models" desc="Choose where your AI models run and which one answers by default." />
      <div className="mb-6">
        <Segmented
          value={tab}
          onChange={setTab}
          testIdPrefix="models-tab"
          options={[
            { value: "pc", label: "On this PC" },
            { value: "providers", label: `Providers${s.providers.length ? ` · ${s.providers.length}` : ""}` },
            { value: "defaults", label: "Defaults" },
          ]}
        />
      </div>

      {tab === "pc" && (
        <div key="pc" className="animate-fade-in space-y-6" data-testid="models-pc">
          {!hasLlama && (
            <Card className="border-ac/40 bg-acs p-5" data-testid="llama-start">
              <div className="flex items-start gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ctl bg-ac text-act">
                  <Download size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold text-tx">Get Meta Llama</div>
                  <p className="mt-1 text-[13px] leading-relaxed text-mu">Pick how you want to run it. Both keep your chats on this PC.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="primary" icon={<Download size={15} />} onClick={onOpenGetModels} data-testid="llama-get-ollama">
                      Llama with Ollama
                    </Button>
                    <Button variant="secondary" icon={<Cpu size={15} />} onClick={() => setTab("providers")} data-testid="llama-get-server">
                      Llama server (llama.cpp / LM Studio)
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          )}

          <section aria-labelledby="ollama-h">
            <div className="mb-3 flex items-center gap-2">
              <h3 id="ollama-h" className="text-[14px] font-semibold text-tx">
                Ollama
              </h3>
              {ollamaOk === true && <Badge tone="ok" icon={<CheckCircle2 size={13} />}>Connected</Badge>}
              {ollamaOk === false && <Badge tone="err" icon={<XCircle size={13} />}>Not found</Badge>}
              {ollamaOk === null && <Badge icon={<Spinner size={12} />}>Checking</Badge>}
            </div>
            <Card className="p-4">
              <label className="block text-[13px] font-semibold text-tx" htmlFor="ollama-url">
                Address
              </label>
              <div className="mt-2 flex items-center gap-2">
                <input
                  id="ollama-url"
                  className="field flex-1"
                  value={url}
                  spellCheck={false}
                  onChange={(e) => setUrl(e.target.value)}
                  onBlur={() => url.trim() && url !== s.ollamaUrl && onChange({ ollamaUrl: url.trim() })}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                />
                <Button variant="secondary" loading={checking} icon={<RefreshCw size={14} />} onClick={recheck} data-testid="ollama-recheck">
                  Check
                </Button>
              </div>
              <p className="mt-1.5 text-xs text-mu">Leave this as is unless you changed Ollama's settings or run it on another computer.</p>
              {ollamaOk === false && (
                <div className="mt-3 flex items-center gap-3 rounded-ctl bg-errs px-3 py-2.5 text-[13px] text-tx" data-testid="ollama-down">
                  <XCircle size={15} className="shrink-0 text-err" />
                  <span className="flex-1">Prometheus can't find Ollama. Open it (look for the llama icon near the clock), or install it first.</span>
                  <Button size="sm" variant="secondary" icon={<ExternalLink size={13} />} onClick={() => openUrl("https://ollama.com/download")}>
                    Download
                  </Button>
                </div>
              )}
            </Card>
          </section>

          <section aria-labelledby="installed-h">
            <div className="mb-3 flex items-center gap-3">
              <h3 id="installed-h" className="flex-1 text-[14px] font-semibold text-tx">
                Installed models <span className="ml-1 font-normal text-mu">{local.length || ""}</span>
              </h3>
              <Button variant="secondary" icon={<Download size={15} />} onClick={onOpenGetModels} data-testid="get-models">
                Get models
              </Button>
            </div>
            {local.length === 0 ? (
              <Card className="px-5 py-8 text-center text-[13px] text-mu">{ollamaOk === false ? "Start Ollama to see your models." : "No models installed yet. Use Get models to download one."}</Card>
            ) : (
              <Card className="overflow-hidden">
                {local.map((m) => (
                  <div key={m.name} data-testid="installed-model" className="group/im flex min-h-14 items-center gap-3 border-b border-line px-4 py-2 last:border-b-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-ctl bg-hover text-mu">
                      <Cpu size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-semibold text-tx">{m.name}</span>
                        {isLlama(m.name) && <Badge tone="accent" className="!h-5 !px-2 !text-[10.5px]">Llama</Badge>}
                        {s.defaultModel === m.name && <Badge tone="accent" className="!h-5 !px-2 !text-[10.5px]" icon={<Check size={11} />}>Default</Badge>}
                        <CapabilityBadges caps={m.capabilities} />
                      </div>
                      <div className="mt-0.5 truncate text-[12px] text-mu">{modelMeta(m) || formatSize(m.size)}</div>
                    </div>
                    {confirmDelete === m.name ? (
                      <div className="flex animate-fade-in items-center gap-2 text-[12.5px]">
                        <span className="text-mu">Remove from your PC?</span>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={async () => {
                            await ollamaDelete(s.ollamaUrl, m.name).catch(() => {});
                            setConfirmDelete(null);
                            onRefreshModels();
                          }}
                        >
                          Remove
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setConfirmDelete(null)}>
                          Keep
                        </Button>
                      </div>
                    ) : (
                      <>
                        {s.defaultModel !== m.name && (
                          <Button size="sm" variant="ghost" className="opacity-0 transition-opacity focus-visible:opacity-100 group-hover/im:opacity-100" icon={<Star size={13} />} onClick={() => onChange({ defaultModel: m.name })}>
                            Make default
                          </Button>
                        )}
                        <button onClick={() => setConfirmDelete(m.name)} aria-label={`Remove ${m.name}`} title="Remove" className="press flex h-8 w-8 items-center justify-center rounded-pill text-mu hover:bg-errs hover:text-err">
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </Card>
            )}
          </section>
        </div>
      )}

      {tab === "providers" && (
        <div key="providers" className="animate-fade-in" data-testid="models-providers">
          <ProvidersSection providers={s.providers} onChange={(providers) => onChange({ providers })} addRequest={intent?.add ? { kind: intent.kind, n: intent.n } : null} />
        </div>
      )}

      {tab === "defaults" && (
        <div key="defaults" className="animate-fade-in" data-testid="models-defaults">
          <Row title="Default model" desc="Used for new chats outside projects that set their own">
            <select className="field min-w-[240px]" value={s.defaultModel} onChange={(e) => onChange({ defaultModel: e.target.value })} aria-label="Default model">
              <option value="">First available model</option>
              {models.map((m) => (
                <option key={m.name} value={m.name}>
                  {modelLabel(m)}
                </option>
              ))}
            </select>
          </Row>
          <Row title="Creativity" desc={`Temperature ${s.temperature.toFixed(1)}. Lower is more precise, higher is more creative.`}>
            <input type="range" min={0} max={1.5} step={0.1} value={s.temperature} onChange={(e) => onChange({ temperature: Number(e.target.value) })} className="w-48" aria-label="Creativity" />
          </Row>
          <Row title="Memory length" desc="How much of the conversation Ollama models can see. More uses more RAM.">
            <select className="field w-44" value={s.numCtx} onChange={(e) => onChange({ numCtx: Number(e.target.value) })} aria-label="Memory length">
              {[2048, 4096, 8192, 16384, 32768, 65536, 131072].map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString()} tokens
                </option>
              ))}
            </select>
          </Row>
          <Row title="System prompt" desc="General instructions added to every chat" stack>
            <textarea className="field min-h-[110px]" value={prompt} onChange={(e) => setPrompt(e.target.value)} onBlur={() => prompt !== s.systemPrompt && onChange({ systemPrompt: prompt })} />
          </Row>
        </div>
      )}
    </>
  );
}
