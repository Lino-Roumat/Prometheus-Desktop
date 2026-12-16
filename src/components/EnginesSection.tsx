import { useEffect, useMemo, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Check, CheckCircle2, ChevronDown, Copy, Cpu, Download, ExternalLink, Eye, Folder, HardDrive, Play, Power, Radar, RefreshCw, Star, Terminal, Trash2, X } from "./icons";
import { Badge, Button, Spinner, Switch } from "./ui";
import { CapabilityBadges, modelMeta } from "./ModelDropdown";
import { formatSize, ollamaDelete } from "../lib/ollama";
import { canStart, defaultLlamaUrl, fileName, fmtCtx, llamaListGguf, llamaProvider, modelStem, startCommand, type GgufFile, type LlamaCppSettings } from "../lib/llamacpp";
import type { LlamaEngine } from "../lib/useLlamaEngine";
import { prettyModelId } from "../lib/providers";
import type { ModelInfo, Settings } from "../lib/types";

export type EngineId = "llamacpp" | "ollama";

const Card = ({ children, className = "", ...r }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={`rounded-card border border-line bg-el ${className}`} {...r}>
    {children}
  </div>
);

const errText = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error:\s*/, "");

/** The llama.cpp badge, shared by the engine card and the sidebar wording. */
export function llamaBadge(status: LlamaEngine["status"]) {
  switch (status) {
    case "ok":
      return <Badge tone="ok" icon={<CheckCircle2 size={13} />}>Connected</Badge>;
    case "starting":
    case "loading":
      return <Badge icon={<Spinner size={12} />}>{status === "starting" ? "Starting" : "Loading model"}</Badge>;
    case "checking":
      return <Badge icon={<Spinner size={12} />}>Checking</Badge>;
    case "down":
      return <Badge>Not running</Badge>;
    default:
      return <Badge>Not set up</Badge>;
  }
}

function ollamaBadge(ok: boolean | null) {
  if (ok === true) return <Badge tone="ok" icon={<CheckCircle2 size={13} />}>Connected</Badge>;
  if (ok === null) return <Badge icon={<Spinner size={12} />}>Checking</Badge>;
  return <Badge>Not running</Badge>;
}

/** Settings > Models > On this PC: llama.cpp and Ollama as two equal engines, each with its own panel. */
export function EnginesSection({
  settings,
  models,
  ollamaOk,
  llama,
  engine: wanted,
  onChange,
  onOpenGetModels,
  onRecheck,
  onRefreshModels,
}: {
  settings: Settings;
  models: ModelInfo[];
  ollamaOk: boolean | null;
  llama: LlamaEngine;
  engine?: EngineId;
  onChange: (patch: Partial<Settings>) => void;
  onOpenGetModels: () => void;
  onRecheck: () => void;
  onRefreshModels: () => void;
}) {
  const [engine, setEngine] = useState<EngineId>(wanted ?? (llama.status === "off" && ollamaOk ? "ollama" : "llamacpp"));
  useEffect(() => {
    if (wanted) setEngine(wanted);
  }, [wanted]);

  const llamaLine =
    llama.status === "ok"
      ? `${llama.probe?.models.length ?? 0} model${llama.probe?.models.length === 1 ? "" : "s"} ready`
      : llama.status === "loading" || llama.status === "starting"
        ? "Loading the model…"
        : llama.status === "down"
          ? "Start it here or on your own"
          : "Runs any GGUF model file";
  const ollamaCount = models.filter((m) => !m.cloud).length;
  const ollamaLine = ollamaOk ? `${ollamaCount} model${ollamaCount === 1 ? "" : "s"} installed` : "Optional. Downloads models for you";

  return (
    <section aria-labelledby="engines-h" data-testid="engines">
      <h3 id="engines-h" className="text-[14px] font-semibold text-tx">
        Engines on this PC
      </h3>
      <p className="mb-3 mt-0.5 text-[13px] text-mu">An engine runs AI models on your computer, so chats stay private. Use one or both.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="group" aria-label="Engines">
        <EngineCard id="llamacpp" title="llama.cpp" line={llamaLine} badge={llamaBadge(llama.status)} selected={engine === "llamacpp"} onSelect={() => setEngine("llamacpp")} icon={<Terminal size={18} />} />
        <EngineCard id="ollama" title="Ollama" line={ollamaLine} badge={ollamaBadge(ollamaOk)} selected={engine === "ollama"} onSelect={() => setEngine("ollama")} icon={<HardDrive size={18} />} />
      </div>
      <div key={engine} className="mt-5 animate-fade-in">
        {engine === "llamacpp" ? (
          <LlamaPanel settings={settings} models={models} llama={llama} onChange={onChange} />
        ) : (
          <OllamaPanel settings={settings} models={models} ollamaOk={ollamaOk} onChange={onChange} onOpenGetModels={onOpenGetModels} onRecheck={onRecheck} onRefreshModels={onRefreshModels} />
        )}
      </div>
    </section>
  );
}

function EngineCard({ id, title, line, badge, selected, onSelect, icon }: { id: string; title: string; line: string; badge: React.ReactNode; selected: boolean; onSelect: () => void; icon: React.ReactNode }) {
  return (
    <button
      type="button"
      data-testid={`engine-card-${id}`}
      aria-pressed={selected}
      onClick={onSelect}
      className={`lift flex items-center gap-3 rounded-card border bg-el p-4 text-left transition-colors ${selected ? "border-ac ring-1 ring-ac" : "border-line hover:border-line2"}`}
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-ctl ${selected ? "bg-acs text-ac" : "bg-hover text-mu"}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-[14.5px] font-semibold text-tx">{title}</span>
          {badge}
        </span>
        <span className="mt-0.5 block truncate text-[12.5px] text-mu">{line}</span>
      </span>
    </button>
  );
}

function ModelRows({ items, settings, onChange, onRemove }: { items: ModelInfo[]; settings: Settings; onChange: (p: Partial<Settings>) => void; onRemove?: (m: ModelInfo) => void }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <Card className="overflow-hidden">
      {items.map((m) => {
        const title = m.cloud ? prettyModelId(m.cloud.label || m.cloud.modelId) : m.name;
        return (
          <div key={m.name} data-testid="installed-model" className="group/im flex min-h-14 items-center gap-3 border-b border-line px-4 py-2 last:border-b-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-ctl bg-hover text-mu">
              <Cpu size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-[13.5px] font-semibold text-tx">{title}</span>
                {settings.defaultModel === m.name && <Badge tone="accent" className="!h-5 !px-2 !text-[10.5px]" icon={<Check size={11} />}>Default</Badge>}
                <CapabilityBadges caps={m.capabilities} />
              </div>
              <div className="mt-0.5 truncate text-[12px] text-mu">{m.cloud ? (m.context_length ? `${fmtCtx(m.context_length)} context` : "") : modelMeta(m) || formatSize(m.size)}</div>
            </div>
            {confirm === m.name && onRemove ? (
              <div className="flex animate-fade-in items-center gap-2 text-[12.5px]">
                <span className="text-mu">Remove from your PC?</span>
                <Button size="sm" variant="danger" onClick={() => { onRemove(m); setConfirm(null); }}>
                  Remove
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setConfirm(null)}>
                  Keep
                </Button>
              </div>
            ) : (
              <>
                {settings.defaultModel !== m.name && (
                  <Button size="sm" variant="ghost" className="opacity-0 transition-opacity focus-visible:opacity-100 group-hover/im:opacity-100" icon={<Star size={13} />} onClick={() => onChange({ defaultModel: m.name })}>
                    Make default
                  </Button>
                )}
                {onRemove && (
                  <button onClick={() => setConfirm(m.name)} aria-label={`Remove ${m.name}`} title="Remove" className="press flex h-8 w-8 items-center justify-center rounded-pill text-mu hover:bg-errs hover:text-err">
                    <Trash2 size={15} />
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// llama.cpp
// ---------------------------------------------------------------------------

const CTX_OPTIONS = [0, 4096, 8192, 16384, 32768, 65536, 131072];

function LlamaPanel({ settings, models, llama, onChange }: { settings: Settings; models: ModelInfo[]; llama: LlamaEngine; onChange: (p: Partial<Settings>) => void }) {
  const cfg = settings.llamacpp;
  const prov = llamaProvider(settings.providers);
  const set = (patch: Partial<LlamaCppSettings>) => onChange({ llamacpp: { ...cfg, ...patch } });
  const loaded = useMemo(() => models.filter((m) => prov && m.cloud?.providerId === prov.id), [models, prov]);
  const [url, setUrl] = useState(prov?.baseUrl ?? defaultLlamaUrl());
  const [busy, setBusy] = useState<"find" | "connect" | "start" | "refresh" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [files, setFiles] = useState<GgufFile[] | null>(null);
  const [filesErr, setFilesErr] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [copied, setCopied] = useState(false);
  const [launchOpen, setLaunchOpen] = useState(llama.status === "off" || llama.managed || !!cfg.serverPath);
  useEffect(() => {
    if (prov?.baseUrl) setUrl(prov.baseUrl);
  }, [prov?.baseUrl]);
  // when llama-server isn't running, show how to start it
  useEffect(() => {
    if (llama.status === "down" || llama.status === "off") setLaunchOpen(true);
  }, [llama.status]);

  useEffect(() => {
    let live = true;
    if (!cfg.modelsDir) {
      setFiles(null);
      return;
    }
    llamaListGguf(cfg.modelsDir)
      .then((f) => live && (setFiles(f), setFilesErr(null)))
      .catch((e) => live && (setFiles([]), setFilesErr(errText(e))));
    return () => {
      live = false;
    };
  }, [cfg.modelsDir]);

  const run = async (what: typeof busy, fn: () => Promise<void>) => {
    setBusy(what);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const find = () =>
    run("find", async () => {
      setMsg(null);
      const found = await llama.detect();
      if (!found.length) {
        setMsg({ ok: false, text: "No llama-server found on ports 8080, 8081 or 9931. Start it first, or type its address." });
        return;
      }
      const best = found.find((p) => p.state === "ok") ?? found[0];
      setUrl(best.base_url);
      const p = await llama.connect(best.base_url);
      setMsg({ ok: true, text: p.state === "ok" ? `Found llama-server at ${best.base_url}. ${p.models.length} model${p.models.length === 1 ? "" : "s"} ready.` : `Found llama-server at ${best.base_url}. It is still loading its model.` });
    });

  const connect = () =>
    run("connect", async () => {
      setMsg(null);
      try {
        const p = await llama.connect(url);
        setMsg(p.state === "down" ? { ok: false, text: `${p.error ?? "Nothing answered."} Check that llama-server is running and the port is right.` } : { ok: true, text: p.state === "ok" ? `Connected. ${p.models.length} model${p.models.length === 1 ? "" : "s"} ready.` : "Connected. llama-server is still loading its model." });
      } catch (e) {
        setMsg({ ok: false, text: errText(e) });
      }
    });

  const chooseServer = async () => {
    const f = await openDialog({ title: "Choose llama-server.exe", multiple: false, directory: false, filters: [{ name: "llama-server", extensions: ["exe", "*"] }] }).catch(() => null);
    if (typeof f === "string") set({ serverPath: f });
  };
  const chooseFolder = async () => {
    const f = await openDialog({ title: "Choose your models folder", directory: true, multiple: false }).catch(() => null);
    if (typeof f === "string") set({ modelsDir: f });
  };
  const chooseFile = async () => {
    const f = await openDialog({ title: "Choose a GGUF model", multiple: false, directory: false, filters: [{ name: "GGUF model", extensions: ["gguf"] }] }).catch(() => null);
    if (typeof f === "string") set({ modelPath: f, mmprojPath: "" });
  };
  const pickFile = (f: GgufFile) => set({ modelPath: f.path, mmprojPath: f.mmproj ?? "" });

  const starting = llama.status === "starting" || llama.status === "loading";
  const p = llama.probe;
  const gpuSel = ["auto", "all", "0"].includes(cfg.gpuLayers) ? cfg.gpuLayers : "custom";
  const cmd = startCommand(cfg);
  const runningOther = llama.managed && llama.server?.model_path && llama.server.model_path !== cfg.modelPath;

  return (
    <div className="space-y-5" data-testid="llama-panel">
      {/* ---- what is running now ---- */}
      <Card className="p-4" data-testid="llama-status-card" data-status={llama.status}>
        <div className="flex items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-ctl ${llama.status === "ok" ? "bg-oks text-ok" : "bg-hover text-mu"}`}>
            {starting ? <Spinner size={18} /> : llama.status === "ok" ? <CheckCircle2 size={18} /> : <Terminal size={18} />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[14.5px] font-semibold text-tx" data-testid="llama-headline">
              {llama.status === "ok"
                ? "llama.cpp is ready"
                : llama.status === "starting"
                  ? "Starting llama-server…"
                  : llama.status === "loading"
                    ? "Loading the model…"
                    : llama.status === "down"
                      ? "llama-server isn't running"
                      : llama.status === "checking"
                        ? "Looking for llama-server…"
                        : "Set up llama.cpp"}
            </div>
            <p className="mt-0.5 text-[13px] leading-relaxed text-mu">
              {llama.status === "ok"
                ? [p?.model_path ? modelStem(p.model_path) : null, p?.ctx ? `${fmtCtx(p.ctx)} context` : null, p?.vision ? "sees pictures" : null, p?.base_url, llama.managed ? "started by Prometheus" : null].filter(Boolean).join(" · ")
                : starting
                  ? "Big models can take a minute to load. Chats can start as soon as it's ready."
                  : llama.status === "down"
                    ? "Start it below, or start it yourself and press Check again."
                    : llama.status === "checking"
                      ? "Checking the usual ports on this PC."
                      : "llama.cpp runs GGUF model files with no install. Prometheus can start it for you, or connect to one you already run."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {llama.managed && (
              <Button size="sm" variant="secondary" icon={<Power size={14} />} onClick={llama.stop} data-testid="llama-stop">
                Stop
              </Button>
            )}
            {!llama.managed && llama.status === "down" && canStart(cfg) && (
              <Button size="sm" variant="primary" icon={<Play size={14} />} loading={busy === "start"} onClick={() => run("start", llama.start)} data-testid="llama-start-quick">
                Start
              </Button>
            )}
            {llama.status !== "off" && (
              <Button size="sm" variant="ghost" icon={<RefreshCw size={14} />} loading={busy === "refresh"} onClick={() => run("refresh", llama.refresh)} data-testid="llama-refresh">
                Check again
              </Button>
            )}
          </div>
        </div>
        {llama.error && (
          <div className="mt-3 flex items-start gap-2.5 rounded-ctl bg-warns px-3 py-2.5 text-[13px] text-tx" data-testid="llama-error">
            <X size={15} className="mt-0.5 shrink-0 text-warn" />
            <span className="min-w-0 flex-1 break-words">{llama.error}</span>
          </div>
        )}
        {p?.router && llama.status === "ok" && <p className="mt-3 text-[12.5px] text-mu">This server runs several models. Each one loads the first time you chat with it.</p>}
      </Card>

      {loaded.length > 0 && (
        <section aria-labelledby="llama-models-h">
          <h3 id="llama-models-h" className="mb-3 text-[14px] font-semibold text-tx">
            Ready to chat <span className="ml-1 font-normal text-mu">{loaded.length}</span>
          </h3>
          <ModelRows items={loaded} settings={settings} onChange={onChange} />
        </section>
      )}

      {/* ---- start llama-server from Prometheus ---- */}
      <Card className="overflow-hidden" data-testid="llama-launch">
        <button type="button" onClick={() => setLaunchOpen((o) => !o)} aria-expanded={launchOpen} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-hover/60">
          <Play size={16} className="shrink-0 text-ac" />
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold text-tx">Start llama-server from Prometheus</span>
            <span className="block text-[12.5px] text-mu">Pick the program and a model file once. Prometheus remembers them.</span>
          </span>
          <ChevronDown size={16} className={`shrink-0 text-mu transition-transform ${launchOpen ? "rotate-180" : ""}`} />
        </button>
        {launchOpen && (
          <div className="space-y-5 border-t border-line px-4 py-4">
            <Step n={1} title="llama.cpp program" done={!!cfg.serverPath}>
              <PathRow value={cfg.serverPath} empty="No program chosen yet" onPick={chooseServer} pickLabel="Choose llama-server.exe" testId="llama-server-path" />
              <p className="mt-2 text-[12.5px] leading-relaxed text-mu">
                Don't have it? Download the Windows zip from the llama.cpp releases page (pick <b className="font-semibold text-tx">cuda</b> for an NVIDIA card, <b className="font-semibold text-tx">vulkan</b> for AMD or Intel, or <b className="font-semibold text-tx">cpu</b>), unzip it anywhere, then choose llama-server.exe inside.{" "}
                <button className="inline-flex items-center gap-1 font-semibold text-ac hover:underline" onClick={() => openUrl("https://github.com/ggml-org/llama.cpp/releases/latest")}>
                  Download llama.cpp <ExternalLink size={12} />
                </button>
              </p>
            </Step>

            <Step n={2} title="Model" done={!!cfg.modelPath}>
              <PathRow value={cfg.modelsDir} empty="Choose the folder where you keep .gguf files" onPick={chooseFolder} pickLabel="Choose folder" icon={<Folder size={14} />} testId="llama-models-dir" />
              {filesErr && <p className="mt-2 text-[12.5px] text-warn">{filesErr}</p>}
              {files && files.length === 0 && !filesErr && <p className="mt-2 text-[12.5px] text-mu">No .gguf files in this folder.</p>}
              {files && files.length > 0 && (
                <div className="mt-2 max-h-64 overflow-y-auto rounded-ctl border border-line" role="radiogroup" aria-label="Model file" data-testid="gguf-list">
                  {files.map((f) => {
                    const on = f.path === cfg.modelPath;
                    return (
                      <button
                        key={f.path}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        data-testid="gguf-file"
                        onClick={() => pickFile(f)}
                        className={`flex w-full items-center gap-3 border-b border-line px-3 py-2 text-left last:border-b-0 ${on ? "bg-acs" : "hover:bg-hover"}`}
                      >
                        <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-pill border ${on ? "border-ac bg-ac text-act" : "border-line2"}`}>{on && <Check size={11} />}</span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-tx">{modelStem(f.name)}</span>
                        {f.mmproj && <Badge className="!h-5 !px-2 !text-[10.5px]" icon={<Eye size={11} />}>Pictures</Badge>}
                        <span className="shrink-0 text-[12px] tabular-nums text-mu">{formatSize(f.size)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
                {cfg.modelPath && (!files || !files.some((f) => f.path === cfg.modelPath)) && (
                  <span className="text-tx" data-testid="llama-model-file">
                    Using <b className="font-semibold">{fileName(cfg.modelPath)}</b>
                  </span>
                )}
                <button className="font-semibold text-ac hover:underline" onClick={chooseFile} data-testid="llama-pick-file">
                  Choose a single .gguf file
                </button>
                <button className="inline-flex items-center gap-1 font-semibold text-ac hover:underline" onClick={() => openUrl("https://huggingface.co/models?library=gguf&sort=trending")}>
                  Find GGUF models <ExternalLink size={12} />
                </button>
              </div>
            </Step>

            <Step n={3} title="Options" done>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-[12.5px] font-semibold text-mu">
                  Port
                  <input className="field mt-1 w-full" type="number" min={1024} max={65535} value={cfg.port} onChange={(e) => set({ port: Math.max(0, Number(e.target.value) || 0) })} aria-label="Port" data-testid="llama-port" />
                </label>
                <label className="block text-[12.5px] font-semibold text-mu">
                  Memory length
                  <select className="field mt-1 w-full" value={cfg.ctxSize} onChange={(e) => set({ ctxSize: Number(e.target.value) })} aria-label="Memory length" data-testid="llama-ctx">
                    {CTX_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n === 0 ? "Model's default" : `${n.toLocaleString()} tokens`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[12.5px] font-semibold text-mu">
                  Graphics card
                  <select className="field mt-1 w-full" value={gpuSel} onChange={(e) => set({ gpuLayers: e.target.value === "custom" ? "32" : e.target.value })} aria-label="Graphics card" data-testid="llama-gpu">
                    <option value="auto">Automatic</option>
                    <option value="all">Use it fully (fastest)</option>
                    <option value="0">Don't use it (processor only)</option>
                    <option value="custom">Some layers…</option>
                  </select>
                </label>
              </div>
              {gpuSel === "custom" && (
                <label className="mt-3 flex items-center gap-2 text-[12.5px] text-mu">
                  Layers on the graphics card
                  <input className="field w-24" type="number" min={0} max={999} value={cfg.gpuLayers} onChange={(e) => set({ gpuLayers: String(Math.max(0, Number(e.target.value) || 0)) })} aria-label="GPU layers" />
                </label>
              )}
              <p className="mt-2 text-[12px] leading-relaxed text-mu">More memory length lets the AI read longer chats but uses more memory. If the model doesn't fit on your graphics card, try "Some layers" or "processor only".</p>
              <div className="mt-3 flex items-center gap-3">
                <Switch on={cfg.autoStart} onChange={(v) => set({ autoStart: v })} label="Start llama.cpp when Prometheus opens" />
                <span className="text-[13px] text-tx">Start llama.cpp when Prometheus opens</span>
              </div>
            </Step>

            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
              {llama.managed ? (
                <>
                  <Button variant="primary" icon={<RefreshCw size={15} />} disabled={!canStart(cfg)} loading={busy === "start"} onClick={() => run("start", llama.start)} data-testid="llama-restart">
                    {runningOther ? "Restart with this model" : "Restart"}
                  </Button>
                  <Button variant="secondary" icon={<Power size={15} />} onClick={llama.stop}>
                    Stop
                  </Button>
                </>
              ) : (
                <Button variant="primary" icon={<Play size={15} />} disabled={!canStart(cfg)} loading={busy === "start"} onClick={() => run("start", llama.start)} data-testid="llama-start">
                  Start llama.cpp
                </Button>
              )}
              <span className="text-[12.5px] text-mu">{!cfg.serverPath ? "Choose the program first." : !cfg.modelPath ? "Choose a model file." : `Runs on this PC only, at port ${cfg.port}.`}</span>
              <div className="flex-1" />
              {(llama.server?.log.length ?? 0) > 0 && (
                <Button size="sm" variant="ghost" icon={<Terminal size={14} />} onClick={() => setShowLog((s) => !s)} aria-expanded={showLog} data-testid="llama-log-toggle">
                  {showLog ? "Hide log" : "Show log"}
                </Button>
              )}
            </div>
            {showLog && (
              <pre className="max-h-56 overflow-auto rounded-ctl bg-code p-3 font-mono text-[11.5px] leading-relaxed text-codet" data-testid="llama-log">
                {(llama.server?.log ?? []).slice(-120).join("\n")}
              </pre>
            )}
          </div>
        )}
      </Card>

      {/* ---- connect to a llama-server started some other way ---- */}
      <Card className="p-4" data-testid="llama-connect">
        <div className="text-[14px] font-semibold text-tx">Already running llama-server yourself?</div>
        <p className="mt-0.5 text-[12.5px] text-mu">Prometheus looks for it on ports 8080, 8081 and 9931. No key is needed and chats stay on this PC.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input className="field min-w-[220px] flex-1" value={url} spellCheck={false} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && connect()} aria-label="llama-server address" data-testid="llama-url" />
          <Button variant="secondary" icon={<Radar size={14} />} loading={busy === "find"} onClick={find} data-testid="llama-find">
            Find automatically
          </Button>
          <Button variant="secondary" icon={<CheckCircle2 size={14} />} loading={busy === "connect"} onClick={connect} data-testid="llama-connect-btn">
            Connect
          </Button>
        </div>
        {msg && (
          <div className={`mt-2 flex items-start gap-2 text-[13px] ${msg.ok ? "text-ok" : "text-mu"}`} data-testid="llama-msg">
            {msg.ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <Radar size={15} className="mt-0.5 shrink-0" />}
            <span>{msg.text}</span>
          </div>
        )}
        <div className="mt-3 text-[12.5px] text-mu">To start it yourself, open a terminal in the llama.cpp folder and run:</div>
        <div className="mt-1.5 flex items-center gap-2 rounded-ctl bg-code px-3 py-2">
          <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-codet" data-testid="llama-command" title={cmd}>
            {cmd}
          </code>
          <button
            onClick={() => {
              navigator.clipboard?.writeText(cmd).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            aria-label="Copy command"
            className="press flex h-7 shrink-0 items-center gap-1 rounded-pill px-2 text-[12px] font-semibold text-codet hover:bg-hover/20"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
          </button>
        </div>
        {prov && !llama.managed && (
          <div className="mt-3 flex justify-end">
            <Button size="sm" variant="ghost" onClick={llama.disconnect} data-testid="llama-disconnect">
              Forget this address
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-pill text-[11px] font-semibold ${done ? "bg-ac text-act" : "bg-hover text-mu"}`}>{done && n < 3 ? <Check size={12} /> : n}</span>
      <div className="min-w-0 flex-1">
        <div className="mb-2 text-[13.5px] font-semibold text-tx">{title}</div>
        {children}
      </div>
    </div>
  );
}

function PathRow({ value, empty, onPick, pickLabel, icon, testId }: { value: string; empty: string; onPick: () => void; pickLabel: string; icon?: React.ReactNode; testId: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className={`field flex min-w-0 flex-1 items-center !py-0 ${value ? "text-tx" : "text-fa"}`} title={value} data-testid={testId}>
        <span className="truncate text-[13px]">{value || empty}</span>
      </div>
      <Button variant="secondary" icon={icon ?? <Folder size={14} />} onClick={onPick}>
        {pickLabel}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ollama
// ---------------------------------------------------------------------------

function OllamaPanel({
  settings: s,
  models,
  ollamaOk,
  onChange,
  onOpenGetModels,
  onRecheck,
  onRefreshModels,
}: {
  settings: Settings;
  models: ModelInfo[];
  ollamaOk: boolean | null;
  onChange: (p: Partial<Settings>) => void;
  onOpenGetModels: () => void;
  onRecheck: () => void;
  onRefreshModels: () => void;
}) {
  const local = models.filter((m) => !m.cloud);
  const [url, setUrl] = useState(s.ollamaUrl);
  const [checking, setChecking] = useState(false);
  useEffect(() => setUrl(s.ollamaUrl), [s.ollamaUrl]);
  const recheck = async () => {
    setChecking(true);
    await Promise.resolve(onRecheck());
    setTimeout(() => setChecking(false), 500);
  };
  return (
    <div className="space-y-5" data-testid="ollama-panel">
      <Card className="p-4">
        {ollamaOk === false && (
          <div className="mb-4 flex items-start gap-3" data-testid="ollama-down">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ctl bg-hover text-mu">
              <HardDrive size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[14.5px] font-semibold text-tx">Ollama isn't running</div>
              <p className="mt-0.5 text-[13px] leading-relaxed text-mu">That's fine if you use llama.cpp. To use Ollama too, install it and open it, then press Check.</p>
            </div>
            <Button size="sm" variant="secondary" icon={<ExternalLink size={13} />} onClick={() => openUrl("https://ollama.com/download")}>
              Get Ollama
            </Button>
          </div>
        )}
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
      </Card>

      <section aria-labelledby="installed-h">
        <div className="mb-3 flex items-center gap-3">
          <h3 id="installed-h" className="flex-1 text-[14px] font-semibold text-tx">
            Installed in Ollama <span className="ml-1 font-normal text-mu">{local.length || ""}</span>
          </h3>
          <Button variant="secondary" icon={<Download size={15} />} onClick={onOpenGetModels} disabled={ollamaOk === false} data-testid="get-models">
            Get models
          </Button>
        </div>
        {local.length === 0 ? (
          <Card className="px-5 py-8 text-center text-[13px] text-mu">{ollamaOk === false ? "Models installed in Ollama show up here while it's running." : "No models installed yet. Use Get models to download one."}</Card>
        ) : (
          <ModelRows
            items={local}
            settings={s}
            onChange={onChange}
            onRemove={async (m) => {
              await ollamaDelete(s.ollamaUrl, m.name).catch(() => {});
              onRefreshModels();
            }}
          />
        )}
      </section>
    </div>
  );
}
