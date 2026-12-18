import { Brain, ChevronDown } from "./icons";
import type { ThinkingOption } from "../lib/thinking";

export function ThinkingPicker({ options, value, onChange, disabled }: { options: ThinkingOption[]; value?: string; onChange: (v: string) => void; disabled?: boolean }) {
  if (!options.length) return null;
  const selected = options.find(o => o.id === value) ?? options[0];
  return <label className="relative flex h-9 min-w-0 shrink-0 items-center gap-1.5 rounded-[16px] border border-line2 px-2.5 text-[13px] text-mu hover:border-ac focus-within:ring-2 focus-within:ring-ac has-[:disabled]:opacity-50" title="Thinking effort: higher levels can take longer and use more tokens. Auto uses the model's default.">
    <Brain size={16} className={selected.id === "auto" ? "" : "text-ac"} aria-hidden />
    <select className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label="Thinking effort" data-testid="thinking-effort" disabled={disabled} value={selected.id} onChange={e => onChange(e.target.value)}>
      {options.map(o => <option value={o.id} key={o.id}>{o.label}</option>)}
    </select>
    <span className="font-medium text-tx" aria-hidden>{selected.label}</span>
    <ChevronDown size={13} aria-hidden />
  </label>;
}
