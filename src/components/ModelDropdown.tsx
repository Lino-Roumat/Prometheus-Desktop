import { useMemo, useState } from "react";
import { Brain, Check, ChevronDown, Cloud, Cpu, Download, Eye, Search, Star, Wrench } from "./icons";
import type { ModelInfo } from "../lib/types";
import { formatSize, formatTokens } from "../lib/ollama";
import { Popover } from "./ui";
import { displayModel } from "../lib/providers";

export function CapabilityBadges({ caps }: { caps: string[] }) {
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

function CapBadge({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-pill bg-hover px-2 text-[10.5px] font-semibold leading-none text-mu">
      <span className="flex h-3 w-3 items-center justify-center">{icon}</span>
      {label}
    </span>
  );
}

export function modelMeta(m: ModelInfo) {
  return [m.parameter_size, m.quantization, formatSize(m.size), m.context_length ? `${formatTokens(m.context_length)} context` : null]
    .filter(Boolean)
    .join(" · ");
}

/** ChatGPT/Claude-style model menu shown in the message box. */
export function ModelDropdown({
  models,
  value,
  defaultModel,
  onChange,
  onSetDefault,
  onGetModels,
  onAddCloud,
  compact,
}: {
  models: ModelInfo[];
  value: string;
  defaultModel: string;
  onChange: (m: string) => void;
  onSetDefault: (m: string) => void;
  onGetModels?: () => void;
  /** opens Settings > Models where cloud providers are added */
  onAddCloud?: () => void;
  compact?: boolean;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => models.filter((m) => `${m.name} ${m.cloud?.label ?? ""} ${m.cloud?.providerName ?? ""}`.toLowerCase().includes(q.toLowerCase())), [models, q]);
  // Models are grouped: the ones on this computer first, then one group for each cloud provider.
  const groups = useMemo(() => {
    const g: { key: string; title: string | null; cloud: boolean; items: ModelInfo[] }[] = [];
    const local = list.filter((m) => !m.cloud);
    if (local.length) g.push({ key: "ollama", title: models.some((m) => m.cloud) ? "On this computer" : null, cloud: false, items: local });
    for (const m of list) {
      if (!m.cloud) continue;
      let x = g.find((y) => y.key === m.cloud!.providerId);
      if (!x) g.push((x = { key: m.cloud.providerId, title: m.cloud.providerName, cloud: !m.cloud.local, items: [] }));
      x.items.push(m);
    }
    return g;
  }, [list, models]);
  const selected = models.find((m) => m.name === value);

  return (
    <Popover
      className="w-[380px] overflow-hidden !p-0"
      side={compact ? "top" : "bottom"}
      align={compact ? "right" : "left"}
      trigger={(toggle, open) => (
        <button
          onClick={toggle}
          aria-expanded={open}
          data-testid="model-menu"
          aria-label="Choose model"
          className={`press flex h-8 items-center gap-1.5 rounded-pill pl-2.5 pr-2 text-[13px] font-semibold text-tx hover:bg-hover ${open ? "bg-active" : ""}`}
        >
          {selected?.cloud && !selected.cloud.local ? <Cloud size={15} className="shrink-0 text-warn" /> : <Cpu size={15} className="shrink-0 text-mu" />}
          <span className="max-w-[180px] truncate">{value ? selected?.cloud?.label || displayModel(value) : "Choose a model"}</span>
          <ChevronDown size={14} className={`shrink-0 text-mu transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex h-11 items-center gap-2.5 border-b border-line px-4">
            <Search size={15} className="shrink-0 text-fa" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search models"
              className="h-full flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fa"
            />
          </div>
          <div className="max-h-[420px] overflow-y-auto p-1.5">
            {list.length === 0 && <div className="px-3 py-3 text-[13px] text-mu">{models.length ? "No models match." : "No models yet. Install one with Ollama or connect a cloud provider."}</div>}
            {groups.map((g) => (
              <div key={g.key} data-testid={`model-group-${g.key}`}>
                {g.title && (
                  <div className="flex items-center gap-1.5 px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-fa">
                    {g.cloud ? <Cloud size={12} className="text-warn" /> : <Cpu size={12} />}
                    {g.title}
                    {g.cloud && <span className="rounded-pill bg-warns px-1.5 py-0.5 text-[9.5px] normal-case tracking-normal text-warn">Cloud</span>}
                  </div>
                )}
                {g.items.map((m) => (
                  <button
                    key={m.name}
                    data-testid="model-option"
                    onClick={() => {
                      onChange(m.name);
                      close();
                    }}
                    className={`flex w-full items-center gap-3 rounded-item px-3 py-2 text-left transition-colors duration-100 hover:bg-hover ${m.name === value ? "bg-active" : ""}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13.5px] font-semibold text-tx">{m.cloud ? m.cloud.label || m.cloud.modelId : m.name}</span>
                        {m.name === defaultModel && <Star size={12} className="fill-ac text-ac" aria-label="Default model" />}
                        <CapabilityBadges caps={m.capabilities} />
                      </div>
                      <div className="mt-0.5 truncate text-[12px] text-mu">{m.cloud ? [m.cloud.modelId !== (m.cloud.label || m.cloud.modelId) ? m.cloud.modelId : null, m.context_length ? `${formatTokens(m.context_length)} context` : null].filter(Boolean).join(" · ") || m.cloud.providerName : modelMeta(m)}</div>
                    </div>
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center">{m.name === value && <Check size={16} className="text-ac" />}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          {(onGetModels || onAddCloud || (value && value !== defaultModel)) && (
            <div className="border-t border-line p-1.5">
              {onGetModels && (
                <button
                  onClick={() => {
                    onGetModels();
                    close();
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-item px-3 text-left text-[13px] font-semibold text-ac transition-colors hover:bg-acs"
                >
                  <Download size={15} className="shrink-0" /> Get more models…
                </button>
              )}
              {onAddCloud && (
                <button
                  onClick={() => {
                    onAddCloud();
                    close();
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-item px-3 text-left text-[13px] font-semibold text-ac transition-colors hover:bg-acs"
                >
                  <Cloud size={15} className="shrink-0" /> Connect cloud models…
                </button>
              )}
              {value && value !== defaultModel && (
                <button
                  onClick={() => {
                    onSetDefault(value);
                    close();
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-item px-3 text-left text-[13px] text-mu transition-colors hover:bg-hover hover:text-tx"
                >
                  <Star size={15} className="shrink-0" /> <span className="truncate">Use {displayModel(value)} for new chats by default</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Popover>
  );
}
