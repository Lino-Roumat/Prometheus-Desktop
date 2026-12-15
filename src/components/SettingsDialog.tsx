import { useState } from "react";
import { CheckCircle2, Download, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Modal, Field, inputCls, btnGhost, btnPrimary } from "./Modal";
import type { ModelInfo, Settings } from "../lib/types";
import { ACCENTS, FONTS } from "../lib/appearance";
import type { UpdateState } from "../lib/updater";

export function SettingsDialog({
  settings,
  models,
  ollamaOk,
  version,
  update,
  onCheckUpdate,
  onInstallUpdate,
  onSave,
  onAppearance,
  onClose,
}: {
  settings: Settings;
  models: ModelInfo[];
  ollamaOk: boolean | null;
  version: string;
  update: UpdateState;
  onCheckUpdate: () => void;
  onInstallUpdate: () => void;
  onSave: (s: Settings) => void;
  onAppearance: (patch: Partial<Settings>) => void;
  onClose: () => void;
}) {
  const [s, setS] = useState<Settings>(settings);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));
  const [tab, setTab] = useState<"general" | "appearance">("general");
  /** Look-and-feel changes apply right away so you can see them. */
  const look = (patch: Partial<Settings>) => {
    setS((p) => ({ ...p, ...patch }));
    onAppearance(patch);
  };

  return (
    <Modal title="Settings" onClose={onClose} wide>
      <div className="mb-5 flex gap-1 border-b border-zinc-200 dark:border-zinc-800">
        {(["general", "appearance"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm capitalize ${
              tab === t ? "border-ember-400 font-medium" : "border-transparent text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "general" && (
      <>
      <Section title="App updates">
        <div className="flex items-center gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
          <div className="flex-1 text-sm">
            <div className="font-medium">Prometheus v{version}</div>
            <div className="text-zinc-500">
              {update.kind === "idle" && "Updates are checked automatically when the app starts."}
              {update.kind === "checking" && "Checking for updates…"}
              {update.kind === "none" && "You have the latest version."}
              {update.kind === "available" && `Version ${update.update.version} is ready to install.`}
              {update.kind === "downloading" && `Downloading update${update.percent != null ? ` (${update.percent}%)` : "…"}`}
              {update.kind === "installing" && "Installing. Prometheus will restart by itself."}
              {update.kind === "error" && `Could not check for updates: ${update.message}`}
            </div>
          </div>
          {update.kind === "available" ? (
            <button className={`${btnPrimary} flex items-center gap-2`} onClick={onInstallUpdate}>
              <Download size={16} /> Update now
            </button>
          ) : update.kind === "downloading" || update.kind === "installing" || update.kind === "checking" ? (
            <Loader2 className="animate-spin text-zinc-400" size={20} />
          ) : (
            <button className={`${btnGhost} flex items-center gap-2`} onClick={onCheckUpdate}>
              <RefreshCw size={15} /> Check for updates
            </button>
          )}
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.autoUpdate} onChange={(e) => set("autoUpdate", e.target.checked)} />
          Check for updates when Prometheus starts
        </label>
      </Section>

      <Section title="Ollama connection">
        <Field
          label="Ollama address"
          hint="Leave this as is unless you changed Ollama's settings."
        >
          <div className="flex items-center gap-2">
            <input className={inputCls} value={s.ollamaUrl} onChange={(e) => set("ollamaUrl", e.target.value)} />
            {ollamaOk === true && <CheckCircle2 className="shrink-0 text-green-500" size={20} />}
            {ollamaOk === false && <XCircle className="shrink-0 text-red-500" size={20} />}
          </div>
        </Field>
        <Field label="Default model" hint="Used for new chats outside projects that set their own.">
          <select className={inputCls} value={s.defaultModel} onChange={(e) => set("defaultModel", e.target.value)}>
            <option value="">First available model</option>
            {models.map((m) => (
              <option key={m.name} value={m.name}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
      </Section>

      <Section title="Assistant">
        <Field label="System prompt" hint="General instructions added to every chat.">
          <textarea className={`${inputCls} min-h-[100px]`} value={s.systemPrompt} onChange={(e) => set("systemPrompt", e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={`Creativity (temperature): ${s.temperature.toFixed(1)}`} hint="Lower is more precise, higher is more creative.">
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.1}
              value={s.temperature}
              onChange={(e) => set("temperature", Number(e.target.value))}
              className="w-full accent-ember-500"
            />
          </Field>
          <Field label="Memory length (context)" hint="How much of the conversation the model can see. More uses more RAM.">
            <select className={inputCls} value={s.numCtx} onChange={(e) => set("numCtx", Number(e.target.value))}>
              {[2048, 4096, 8192, 16384, 32768, 65536, 131072].map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString()} tokens
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      </>
      )}

      {tab === "appearance" && (
        <>
          <Section title="Theme">
            <div className="flex gap-2">
              {(["dark", "light", "system"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => look({ theme: t })}
                  className={`rounded-lg border px-4 py-2 text-sm capitalize ${
                    s.theme === t ? "border-ember-400 bg-ember-500/15" : "border-zinc-300 dark:border-zinc-700"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </Section>
          <Section title="Accent colour">
            <div className="flex gap-3">
              {(Object.keys(ACCENTS) as Settings["accent"][]).map((a) => (
                <button
                  key={a}
                  title={a}
                  onClick={() => look({ accent: a })}
                  style={{ background: ACCENTS[a][500] }}
                  className={`h-8 w-8 rounded-full ${s.accent === a ? "ring-2 ring-offset-2 ring-zinc-400 ring-offset-white dark:ring-offset-zinc-900" : ""}`}
                />
              ))}
            </div>
          </Section>
          <Section title="Font">
            <div className="grid grid-cols-4 gap-2">
              {(Object.keys(FONTS) as Settings["font"][]).map((f) => (
                <button
                  key={f}
                  onClick={() => look({ font: f })}
                  style={{ fontFamily: FONTS[f].css }}
                  className={`rounded-lg border px-3 py-3 text-left text-sm ${
                    s.font === f ? "border-ember-400 bg-ember-500/15" : "border-zinc-300 dark:border-zinc-700"
                  }`}
                >
                  <div className="text-lg leading-none">Aa</div>
                  <div className="mt-1 text-xs text-zinc-500">{FONTS[f].label}</div>
                </button>
              ))}
            </div>
          </Section>
          <Section title="Zoom">
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={80}
                max={150}
                step={5}
                value={s.zoom}
                onChange={(e) => look({ zoom: Number(e.target.value) })}
                className="flex-1 accent-ember-500"
              />
              <span className="w-12 text-right text-sm tabular-nums">{s.zoom}%</span>
              <button className={btnGhost} onClick={() => look({ zoom: 100 })}>
                Reset
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-500">Make everything bigger or smaller. Shortcuts: Ctrl and +, Ctrl and -, Ctrl and 0.</p>
          </Section>
          <Section title="Chat width">
            <div className="flex gap-2">
              {(["narrow", "normal", "wide"] as const).map((w) => (
                <button
                  key={w}
                  onClick={() => look({ chatWidth: w })}
                  className={`rounded-lg border px-4 py-2 text-sm capitalize ${
                    s.chatWidth === w ? "border-ember-400 bg-ember-500/15" : "border-zinc-300 dark:border-zinc-700"
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </Section>
        </>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <button className={btnGhost} onClick={onClose}>
          Cancel
        </button>
        <button className={btnPrimary} onClick={() => onSave(s)}>
          Save
        </button>
      </div>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</h3>
      {children}
    </section>
  );
}
