import { useMemo, useState } from "react";
import { Brain, Check, ChevronDown, Cpu, Download, Eye, Search, Star, Wrench } from "./icons";
import type { ModelInfo } from "../lib/types";
import { formatSize, formatTokens } from "../lib/ollama";
import { Popover } from "./ui";

export function CapabilityBadges({ caps }: { caps: string[] }) {
  return (
    <>
      {caps.includes("vision") && <CapBadge icon={<Eye size={11} />} label="Vision" />}
      {caps.includes("thinking") && <CapBadge icon={<Brain size={11} />} label="Thinking" />}
      {caps.includes("tools") && <CapBadge icon={<Wrench size={11} />} label="Tools" />}
    </>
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
  compact,
}: {
  models: ModelInfo[];
  value: string;
  defaultModel: string;
  onChange: (m: string) => void;
  onSetDefault: (m: string) => void;
  onGetModels?: () => void;
  compact?: boolean;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => models.filter((m) => m.name.toLowerCase().includes(q.toLowerCase())), [models, q]);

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
          <Cpu size={15} className="shrink-0 text-mu" />
          <span className="max-w-[180px] truncate">{value || "Choose a model"}</span>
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
            {list.length === 0 && <div className="px-3 py-3 text-[13px] text-mu">No models found in Ollama.</div>}
            {list.map((m) => (
              <button
                key={m.name}
                onClick={() => {
                  onChange(m.name);
                  close();
                }}
                className={`flex w-full items-center gap-3 rounded-item px-3 py-2 text-left transition-colors duration-100 hover:bg-hover ${m.name === value ? "bg-active" : ""}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13.5px] font-semibold text-tx">{m.name}</span>
                    {m.name === defaultModel && <Star size={12} className="fill-ac text-ac" aria-label="Default model" />}
                    <CapabilityBadges caps={m.capabilities} />
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-mu">{modelMeta(m)}</div>
                </div>
                <span className="flex h-4 w-4 shrink-0 items-center justify-center">{m.name === value && <Check size={16} className="text-ac" />}</span>
              </button>
            ))}
          </div>
          {(onGetModels || (value && value !== defaultModel)) && (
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
              {value && value !== defaultModel && (
                <button
                  onClick={() => {
                    onSetDefault(value);
                    close();
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-item px-3 text-left text-[13px] text-mu transition-colors hover:bg-hover hover:text-tx"
                >
                  <Star size={15} className="shrink-0" /> <span className="truncate">Use {value} for new chats by default</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Popover>
  );
}
