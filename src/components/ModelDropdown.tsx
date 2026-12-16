import { useMemo, useState } from "react";
import { Brain, Check, ChevronDown, Cpu, Download, Eye, Search, Star, Wrench } from "./icons";
import type { ModelInfo } from "../lib/types";
import { formatSize, formatTokens } from "../lib/ollama";
import { Popover } from "./ui";

export function CapabilityBadges({ caps }: { caps: string[] }) {
  return (
    <>
      {caps.includes("vision") && <Badge icon={<Eye size={11} />} label="Vision" />}
      {caps.includes("thinking") && <Badge icon={<Brain size={11} />} label="Thinking" />}
      {caps.includes("tools") && <Badge icon={<Wrench size={11} />} label="Tools" />}
    </>
  );
}

function Badge({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-zinc-200/80 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">
      {icon}
      {label}
    </span>
  );
}

export function modelMeta(m: ModelInfo) {
  return [m.parameter_size, m.quantization, formatSize(m.size), m.context_length ? `${formatTokens(m.context_length)} context` : null]
    .filter(Boolean)
    .join(" · ");
}

/** ChatGPT/Claude-style model menu shown at the top of the chat. */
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
      className="w-[380px] p-0"
      side={compact ? "top" : "bottom"}
      align={compact ? "right" : "left"}
      trigger={(toggle, open) => (
        <button
          onClick={toggle}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-zinc-700 transition-colors duration-100 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-700 ${
            open ? "bg-zinc-200 dark:bg-zinc-700" : ""
          }`}
        >
          <Cpu size={15} className="text-zinc-500" />
          <span className="max-w-[180px] truncate">{value || "Choose a model"}</span>
          <ChevronDown size={14} className="text-zinc-500" />
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-700">
            <Search size={14} className="text-zinc-500" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search models"
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-500"
            />
          </div>
          <div className="max-h-[420px] overflow-y-auto p-1">
            {list.length === 0 && <div className="px-3 py-3 text-sm text-zinc-500">No models found in Ollama.</div>}
            {list.map((m) => (
              <button
                key={m.name}
                onClick={() => {
                  onChange(m.name);
                  close();
                }}
                className={`flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-700 ${
                  m.name === value ? "bg-zinc-100 dark:bg-zinc-700/60" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">{m.name}</span>
                    {m.name === defaultModel && <Star size={12} className="fill-ember-400 text-ember-400" />}
                    <CapabilityBadges caps={m.capabilities} />
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-500">{modelMeta(m)}</div>
                </div>
                {m.name === value && <Check size={16} className="mt-0.5 text-ember-400" />}
              </button>
            ))}
          </div>
          {onGetModels && (
            <button
              onClick={() => {
                onGetModels();
                close();
              }}
              className="flex w-full items-center gap-2 border-t border-zinc-200 px-4 py-2.5 text-left text-xs text-ember-500 hover:text-ember-400 dark:border-zinc-700"
            >
              <Download size={13} /> Get more models…
            </button>
          )}
          {value && value !== defaultModel && (
            <button
              onClick={() => {
                onSetDefault(value);
                close();
              }}
              className="flex w-full items-center gap-2 border-t border-zinc-200 px-4 py-2.5 text-left text-xs text-zinc-500 hover:text-zinc-200 dark:border-zinc-700"
            >
              <Star size={13} /> Use {value} for new chats by default
            </button>
          )}
        </div>
      )}
    </Popover>
  );
}
