import { Cpu } from "lucide-react";
import type { Message } from "../lib/types";
import { formatMs, formatTokens } from "../lib/ollama";

export type Usage = Pick<
  Message,
  "model" | "prompt_tokens" | "output_tokens" | "tokens_per_sec" | "ttft_ms" | "total_ms" | "created_at"
>;

/** "18.7K tokens · 34.5 tok/s" with a hover card of details. */
export function UsageBadge({ u }: { u: Usage }) {
  const total = (u.prompt_tokens ?? 0) + (u.output_tokens ?? 0);
  if (!total && !u.tokens_per_sec) return null;
  const e2e = u.output_tokens && u.total_ms ? u.output_tokens / (u.total_ms / 1000) : null;
  return (
    <div className="group/usage relative ml-auto">
      <span className="cursor-default whitespace-nowrap text-xs text-zinc-500 hover:text-zinc-300">
        {total ? `${formatTokens(total)} tokens` : ""}
        {total && u.tokens_per_sec ? " · " : ""}
        {u.tokens_per_sec ? `${u.tokens_per_sec.toFixed(1)} tok/s` : ""}
      </span>
      <div className="pointer-events-none absolute bottom-full right-0 z-40 mb-2 w-[420px] rounded-xl border border-zinc-200 bg-white p-4 opacity-0 shadow-2xl transition group-hover/usage:pointer-events-auto group-hover/usage:opacity-100 dark:border-zinc-700 dark:bg-zinc-850 dark:bg-zinc-800">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-ember-500/20 text-ember-400">
            <Cpu size={18} />
          </div>
          <div className="flex-1">
            <div className="font-medium">{u.model ?? "Unknown model"}</div>
            <div className="text-xs text-zinc-500">Ollama · on this PC</div>
          </div>
          <div className="text-xs text-zinc-500">
            {new Date(u.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
          </div>
        </div>
        <div className="mb-3 grid grid-cols-3 gap-2">
          <Tile label="Input tokens" value={u.prompt_tokens?.toLocaleString() ?? "–"} />
          <Tile label="Output tokens" value={u.output_tokens?.toLocaleString() ?? "–"} />
          <Tile label="Speed" value={u.tokens_per_sec ? `${u.tokens_per_sec.toFixed(1)} tok/s` : "–"} />
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-700">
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
    <div className="rounded-lg bg-zinc-100 px-3 py-2 dark:bg-zinc-900/70">
      <div className="truncate text-xs text-zinc-500">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="text-zinc-700 dark:text-zinc-300">{value}</div>
    </div>
  );
}
