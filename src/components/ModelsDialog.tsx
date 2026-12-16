import { useEffect, useMemo, useState } from "react";
import { Check, Download, Loader2, Trash2, X } from "./icons";
import { Modal } from "./Modal";
import { Badge, Button, Progress, SearchField, SectionLabel } from "./ui";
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
  good: "text-ok",
  slow: "text-warn",
  toobig: "text-err",
  unknown: "text-mu",
};

export function ModelsDialog({
  baseUrl,
  models,
  installs,
  onInstall,
  onCancel,
  onChanged,
  onClose,
  onAddServer,
}: {
  baseUrl: string;
  models: ModelInfo[];
  installs: Record<string, InstallState>;
  onInstall: (name: string) => void;
  onCancel: (name: string) => void;
  onChanged: () => void;
  onClose: () => void;
  /** opens Settings > Models > On this PC on llama.cpp */
  onAddServer?: () => void;
}) {
  const [ram, setRam] = useState<number | null>(null);
  const [custom, setCustom] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  useEffect(() => {
    systemRamGb().then(setRam).catch(() => setRam(null));
  }, []);
  const have = useMemo(() => new Set(models.flatMap((m) => [m.name, m.name.replace(/:latest$/, "")])), [models]);
  const customName = custom.trim();
  const local = useMemo(() => models.filter((m) => !m.cloud), [models]);

  const row = (name: string, title: string, sub: React.ReactNode, extra?: React.ReactNode) => {
    const inst = installs[name];
    const installed = have.has(name);
    return (
      <div key={name} className="flex items-center gap-4 rounded-card border border-line bg-el px-4 py-3 transition-colors duration-150 hover:border-line2">
        <div className="min-w-0 flex-1">
          <div className="flex min-h-6 flex-wrap items-center gap-1.5">
            <span className="text-[14px] font-semibold text-tx">{title}</span>
            {extra}
          </div>
          <div className="mt-0.5 text-[12.5px] leading-relaxed text-mu">{sub}</div>
          {inst && !inst.error && (
            <div className="mt-2.5 animate-fade-in">
              <Progress value={inst.percent ?? 5} className={inst.percent == null ? "animate-pulse" : ""} />
              <div className="mt-1.5 text-[11.5px] tabular-nums text-mu">
                {inst.percent != null ? `${inst.percent}% · ` : ""}
                {inst.status}
              </div>
            </div>
          )}
          {inst?.error && <div className="mt-1.5 text-[12.5px] text-err">{inst.error}</div>}
        </div>
        {installed && !inst ? (
          <Badge tone="ok" icon={<Check size={12} />}>
            Installed
          </Badge>
        ) : inst && !inst.error ? (
          <Button size="sm" variant="secondary" icon={<X size={13} />} onClick={() => onCancel(name)}>
            Cancel
          </Button>
        ) : (
          <Button size="sm" variant="primary" icon={<Download size={13} />} onClick={() => onInstall(name)} aria-label={`Install ${name}`}>
            {inst?.error ? "Try again" : "Install"}
          </Button>
        )}
      </div>
    );
  };

  return (
    <Modal
      title="Get models for Ollama"
      onClose={onClose}
      wide
      desc={
        <>
          Models are the AI brains that run on your PC. Pick one and Ollama downloads it for you
          {ram != null ? ` (your PC has about ${ram} GB of memory)` : ""}. Bigger models are smarter but need more memory.
          {onAddServer && (
            <>
              {" "}
              <button onClick={onAddServer} className="font-semibold text-ac hover:underline" data-testid="catalog-llamacpp">
                Using llama.cpp? It runs .gguf files from a folder instead.
              </button>
            </>
          )}
        </>
      }
    >
      <SearchField
        value={custom}
        onChange={(e) => setCustom(e.target.value)}
        onClear={() => setCustom("")}
        placeholder="Know the name of a model? Type it here, e.g. mistral:7b"
        className="mb-4"
      />
      {customName && !CATALOG.some((c) => c.name === customName) && (
        <div className="mb-5 animate-fade-in">{row(customName, customName, "Any model from the Ollama library")}</div>
      )}

      <SectionLabel className="mb-3">Popular models</SectionLabel>
      <div className="mb-6 space-y-2" data-testid="catalog">
        {CATALOG.map((m) => {
          const fit = fitFor(m.gb, ram);
          return row(
            m.name,
            m.label,
            <>
              {m.blurb}{" "}
              <span className="whitespace-nowrap">
                About {m.gb} GB.{" "}
                {fit !== "unknown" && <span className={`font-medium ${fitColor[fit]}`}>{FIT_LABEL[fit]}.</span>}
              </span>
            </>,
            <CapabilityBadges caps={m.caps} />,
          );
        })}
      </div>

      <SectionLabel className="mb-2.5">Installed in Ollama</SectionLabel>
      {local.length === 0 && <div className="text-[13px] text-mu">Nothing yet.</div>}
      <div className="overflow-hidden rounded-card border border-line">
        {local.map((m) => (
          <div key={m.name} className="flex min-h-12 items-center gap-3 border-b border-line bg-el px-4 py-1.5 text-[13.5px] last:border-b-0">
            <div className="min-w-0 flex-1">
              <span className="font-semibold">{m.name}</span>
              <span className="ml-2 text-[12px] tabular-nums text-mu">{formatSize(m.size)}</span>
            </div>
            {confirmDelete === m.name ? (
              <div className="flex animate-fade-in items-center gap-2 text-[12.5px]">
                <span className="text-mu">Remove from your PC?</span>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={async () => {
                    await ollamaDelete(baseUrl, m.name).catch(() => {});
                    setConfirmDelete(null);
                    onChanged();
                  }}
                >
                  Remove
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setConfirmDelete(null)}>
                  Keep
                </Button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmDelete(m.name)}
                aria-label={`Remove ${m.name}`}
                title="Remove"
                className="press flex h-8 w-8 items-center justify-center rounded-pill text-mu hover:bg-errs hover:text-err"
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
      {Object.values(installs).some((i) => !i.error) && (
        <div className="mt-3 flex items-center gap-2 text-[12px] text-mu">
          <Loader2 size={13} className="animate-spin" /> Downloads keep going if you close this window.
        </div>
      )}
    </Modal>
  );
}
