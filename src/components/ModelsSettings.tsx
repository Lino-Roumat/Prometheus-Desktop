import { useEffect, useState } from "react";
import { Segmented } from "./ui";
import { ProvidersSection } from "./ProvidersSection";
import { EnginesSection, type EngineId } from "./EnginesSection";
import { Heading, Row } from "./settingsParts";
import { modelLabel, type ProviderKind } from "../lib/providers";
import { llamaProvider } from "../lib/llamacpp";
import type { LlamaEngine } from "../lib/useLlamaEngine";
import type { ModelInfo, Settings } from "../lib/types";

export type ModelsTab = "pc" | "providers" | "defaults";
export interface ModelsIntent {
  n: number;
  tab: ModelsTab;
  /** which engine to show on the On this PC tab */
  engine?: EngineId;
  /** open the Add a provider steps, on this preset when given */
  add?: boolean;
  kind?: ProviderKind;
}

/** Settings > Models, split in three tabs: engines on this PC (llama.cpp and Ollama), providers (LM Studio and cloud), and defaults. */
export function ModelsSettings({
  settings,
  models,
  ollamaOk,
  llama,
  intent,
  onChange,
  onOpenGetModels,
  onRecheck,
  onRefreshModels,
}: {
  settings: Settings;
  models: ModelInfo[];
  ollamaOk: boolean | null;
  llama: LlamaEngine;
  intent: ModelsIntent | null;
  onChange: (patch: Partial<Settings>) => void;
  onOpenGetModels: () => void;
  onRecheck: () => void;
  onRefreshModels: () => void;
}) {
  const s = settings;
  const llamaP = llamaProvider(s.providers);
  const others = s.providers.filter((p) => p !== llamaP);
  const [tab, setTab] = useState<ModelsTab>(intent?.tab ?? "pc");
  const [engine, setEngine] = useState<EngineId | undefined>(intent?.engine);
  const [prompt, setPrompt] = useState(s.systemPrompt);
  const [lastIntent, setLastIntent] = useState(intent?.n ?? 0);
  useEffect(() => setPrompt(s.systemPrompt), [s.systemPrompt]);
  // A deep link from another screen (for example the model menu) switches the tab.
  useEffect(() => {
    if (intent && intent.n !== lastIntent) {
      setLastIntent(intent.n);
      setTab(intent.tab);
      if (intent.engine) setEngine(intent.engine);
    }
  }, [intent, lastIntent]);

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
            { value: "providers", label: `Providers${others.length ? ` · ${others.length}` : ""}` },
            { value: "defaults", label: "Defaults" },
          ]}
        />
      </div>

      {tab === "pc" && (
        <div key="pc" className="animate-fade-in" data-testid="models-pc">
          <EnginesSection
            settings={s}
            models={models}
            ollamaOk={ollamaOk}
            llama={llama}
            engine={engine}
            onChange={onChange}
            onOpenGetModels={onOpenGetModels}
            onRecheck={onRecheck}
            onRefreshModels={onRefreshModels}
          />
        </div>
      )}

      {tab === "providers" && (
        <div key="providers" className="animate-fade-in" data-testid="models-providers">
          <ProvidersSection providers={others} onChange={(providers) => onChange({ providers: llamaP ? [llamaP, ...providers] : providers })} addRequest={intent?.add ? { kind: intent.kind, n: intent.n } : null} />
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
          <Row title="Memory length" desc="How much of the conversation Ollama models can see. More uses more RAM. llama.cpp sets its own when it starts.">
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
