import { useEffect, useRef, useState } from "react";
import { displayModel, isLocalUrl, providerOf } from "../lib/providers";
import { Cpu } from "./icons";
import type { Message } from "../lib/types";
import { formatMs, formatTokens } from "../lib/ollama";

const where = (model: string | null) => {
  const p = providerOf(model);
  return p ? `${p.name} · ${isLocalUrl(p.baseUrl) ? "on this PC" : "cloud"}` : "Ollama · on this PC";
};

export type Usage = Pick<
  Message,
  "model" | "prompt_tokens" | "output_tokens" | "tokens_per_sec" | "ttft_ms" | "total_ms" | "created_at"
>;

/** "2.2K tokens · 85.0 tok/s", quiet, opposite the answer actions. Hover, focus or click opens the details card,
 *  which flips below the readout when there is no room above it. Missing values show as a dash. */
export function UsageBadge({ u }: { u: Usage }) {
  const [pinned, setPinned] = useState(false);
  const [below, setBelow] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const total = (u.prompt_tokens ?? 0) + (u.output_tokens ?? 0);
  useEffect(() => {
    if (!pinned) return;
    const down = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setPinned(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setPinned(false);
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [pinned]);
  if (!total && !u.tokens_per_sec) return null;
  const e2e = u.output_tokens && u.total_ms ? u.output_tokens / (u.total_ms / 1000) : null;
  const measure = () => {
    const r = box.current?.getBoundingClientRect();
    if (r) setBelow(r.top < 330);
  };
  return (
    <div ref={box} className="group/usage relative ml-auto min-w-0 pl-2" data-testid="usage" onMouseEnter={measure} onFocus={measure}>
      <button
        type="button"
        aria-expanded={pinned}
        aria-label={`Answer details: ${total ? `${formatTokens(total)} tokens` : ""}${u.tokens_per_sec ? `, ${u.tokens_per_sec.toFixed(1)} tokens per second` : ""}`}
        onClick={() => { measure(); setPinned((p) => !p); }}
        className="block max-w-full truncate whitespace-nowrap rounded-btn px-2 py-1 text-[12px] tabular-nums text-fa transition-colors hover:bg-hover hover:text-mu"
      >
        {total ? `${formatTokens(total)} tokens` : ""}
        {total && u.tokens_per_sec ? " · " : ""}
        {u.tokens_per_sec ? `${u.tokens_per_sec.toFixed(1)} tok/s` : ""}
      </button>
      <div
        role="group"
        aria-label="Answer details"
        data-open={pinned}
        className={`pointer-events-none absolute right-0 z-40 w-[400px] max-w-[calc(100vw-2rem)] rounded-menu border border-line bg-el p-4 opacity-0 shadow-pop transition-[opacity,transform] duration-150 group-hover/usage:pointer-events-auto group-hover/usage:translate-y-0 group-hover/usage:opacity-100 group-hover/usage:delay-300 group-focus-within/usage:pointer-events-auto group-focus-within/usage:translate-y-0 group-focus-within/usage:opacity-100 data-[open=true]:pointer-events-auto data-[open=true]:translate-y-0 data-[open=true]:opacity-100 ${
          below ? "top-full mt-2 -translate-y-1" : "bottom-full mb-2 translate-y-1"
        }`}
      >
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-ctl bg-hover text-mu">
            <Cpu size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{displayModel(u.model) || "Unknown model"}</div>
            <div className="text-xs text-mu">{where(u.model)}</div>
          </div>
          <div className="text-right text-xs text-mu">
            {new Date(u.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
          </div>
        </div>
        <div className="mb-3 grid grid-cols-3 gap-2">
          <Tile label="Input tokens" value={u.prompt_tokens?.toLocaleString() ?? "–"} />
          <Tile label="Output tokens" value={u.output_tokens?.toLocaleString() ?? "–"} />
          <Tile label="Speed" value={u.tokens_per_sec ? `${u.tokens_per_sec.toFixed(1)} tok/s` : "–"} />
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line pt-3 text-[13px]">
          <Stat label="Time to first word" value={formatMs(u.ttft_ms)} />
          <Stat label="Total time" value={formatMs(u.total_ms)} />
          <Stat label="End-to-end speed" value={e2e ? `${e2e.toFixed(1)} tok/s` : "–"} />
          <Stat label="Total tokens" value={total ? total.toLocaleString() : "–"} />
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-ctl bg-side px-3 py-2">
      <div className="truncate text-[11.5px] text-mu">{label}</div>
      <div className="font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-mu">{label}</div>
      <div className="tabular-nums text-tx">{value}</div>
    </div>
  );
}
