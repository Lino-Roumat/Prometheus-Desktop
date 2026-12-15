import { useEffect, useMemo, useState } from "react";
import { Check, Download, Loader2, Search, Trash2, X } from "./icons";
import { Modal, inputCls } from "./Modal";
import { CapabilityBadges } from "./ModelDropdown";
import { CATALOG, FIT_LABEL, fitFor, type Fit } from "../lib/modelCatalog";
import { formatSize, ollamaDelete, systemRamGb } from "../lib/ollama";
import type { ModelInfo } from "../lib/types";

export interface InstallState {
  status: string;
  percent: number | null;
  error?: string;
}

const fitColor: Record<Fit, string> = {
  good: "text-emerald-500",
  slow: "text-amber-500",
  toobig: "text-red-400",
  unknown: "text-zinc-500",
};

export function ModelsDialog({
  baseUrl,
  models,
  installs,
  onInstall,
  onCancel,
  onChanged,
  onClose,
}: {
  baseUrl: string;
  models: ModelInfo[];
  installs: Record<string, InstallState>;
  onInstall: (name: string) => void;
  onCancel: (name: string) => void;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [ram, setRam] = useState<number | null>(null);
  const [custom, setCustom] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  useEffect(() => {
    systemRamGb().then(setRam).catch(() => setRam(null));
  }, []);
  const have = useMemo(() => new Set(models.flatMap((m) => [m.name, m.name.replace(/:latest$/, "")])), [models]);
  const customName = custom.trim();

  const row = (name: string, title: string, sub: React.ReactNode, extra?: React.ReactNode) => {
    const inst = installs[name];
    const installed = have.has(name);
    return (
      <div key={name} className="flex items-center gap-3 rounded-lg border border-zinc-200 px-3 py-2.5 dark:border-zinc-700">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-medium">{title}</span>
            {extra}
          </div>
          <div className="mt-0.5 text-xs text-zinc-500">{sub}</div>
          {inst && !inst.error && (
            <div className="mt-2">
              <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                <div
                  className="h-full bg-ember-500 transition-all"
                  style={{ width: `${inst.percent ?? 5}%`, animation: inst.percent == null ? "pulse 1.2s infinite" : undefined }}
                />
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                {inst.percent != null ? `${inst.percent}% · ` : ""}
                {inst.status}
              </div>
            </div>
          )}
          {inst?.error && <div className="mt-1 text-xs text-red-400">{inst.error}</div>}
        </div>
        {installed && !inst ? (
          <span className="flex items-center gap-1 text-xs text-emerald-500">
            <Check size={14} /> Installed
          </span>
        ) : inst && !inst.error ? (
          <button onClick={() => onCancel(name)} className="flex items-center gap-1 rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
            <X size={13} /> Cancel
          </button>
        ) : (
          <button
            onClick={() => onInstall(name)}
            aria-label={`Install ${name}`}
            className="pm-btn flex items-center gap-1.5 rounded-lg bg-ember-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-ember-400"
          >
            <Download size={13} /> {inst?.error ? "Try again" : "Install"}
          </button>
        )}
      </div>
    );
  };

  return (
    <Modal title="Get models" onClose={onClose} wide>
      <p className="mb-3 text-sm text-zinc-500">
        Models are the AI brains that run on your PC. Pick one and Prometheus downloads it for you
        {ram != null ? ` (your PC has about ${ram} GB of memory)` : ""}. Bigger models are smarter but need more memory.
      </p>

      <div className="mb-4 flex gap-2">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Know the name of a model? Type it here, e.g. mistral:7b"
            className={`${inputCls} pl-9`}
          />
        </div>
      </div>
      {customName && !CATALOG.some((c) => c.name === customName) && (
        <div className="mb-4">{row(customName, customName, "Any model from the Ollama library")}</div>
      )}

      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Popular models</h3>
      <div className="mb-5 space-y-2">
        {CATALOG.map((m) => {
          const fit = fitFor(m.gb, ram);
          return row(
            m.name,
            m.label,
            <>
              {m.blurb}{" "}
              <span className="whitespace-nowrap">
                About {m.gb} GB.{" "}
                {fit !== "unknown" && <span className={fitColor[fit]}>{FIT_LABEL[fit]}.</span>}
              </span>
            </>,
            <CapabilityBadges caps={m.caps} />,
          );
        })}
      </div>

      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Installed on your PC</h3>
      {models.length === 0 && <div className="text-sm text-zinc-500">Nothing yet.</div>}
      <div className="space-y-1.5">
        {models.map((m) => (
          <div key={m.name} className="flex items-center gap-3 rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700">
            <div className="min-w-0 flex-1">
              <span className="font-medium">{m.name}</span>
              <span className="ml-2 text-xs text-zinc-500">{formatSize(m.size)}</span>
            </div>
            {confirmDelete === m.name ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-zinc-500">Remove from your PC?</span>
                <button
                  onClick={async () => {
                    await ollamaDelete(baseUrl, m.name).catch(() => {});
                    setConfirmDelete(null);
                    onChanged();
                  }}
                  className="rounded-md bg-red-500 px-2 py-1 font-medium text-white"
                >
                  Remove
                </button>
                <button onClick={() => setConfirmDelete(null)} className="rounded-md border border-zinc-300 px-2 py-1 dark:border-zinc-700">
                  Keep
                </button>
              </div>
            ) : (
              <button onClick={() => setConfirmDelete(m.name)} aria-label={`Remove ${m.name}`} className="text-zinc-500 hover:text-red-400">
                <Trash2 size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
      {Object.values(installs).some((i) => !i.error) && (
        <div className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
          <Loader2 size={13} className="animate-spin" /> Downloads keep going if you close this window.
        </div>
      )}
    </Modal>
  );
}
