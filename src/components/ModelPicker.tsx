import { useState } from "react";
import { Check, ChevronDown, Cpu } from "lucide-react";
import type { ModelInfo } from "../lib/types";
import { formatSize } from "../lib/ollama";

export function ModelPicker({ models, value, onChange }: { models: ModelInfo[]; value: string; onChange: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onMouseLeave={() => setOpen(false)}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
      >
        <Cpu size={15} className="text-sand-400" />
        {value || "Choose a model"}
        <ChevronDown size={14} className="text-zinc-500" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 max-h-96 w-80 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-1 shadow-xl dark:border-zinc-700 dark:bg-zinc-800">
          {models.length === 0 && <div className="px-3 py-2 text-sm text-zinc-500">No models found in Ollama.</div>}
          {models.map((m) => (
            <button
              key={m.name}
              onClick={() => {
                onChange(m.name);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-700"
            >
              <div className="flex-1">
                <div className="font-medium">{m.name}</div>
                <div className="text-xs text-zinc-500">
                  {[m.parameter_size, m.family, formatSize(m.size)].filter(Boolean).join(" · ")}
                </div>
              </div>
              {m.name === value && <Check size={15} className="text-sand-400" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
