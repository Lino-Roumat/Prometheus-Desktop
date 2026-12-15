import { formatTokens } from "../lib/ollama";

/** Ring that fills as the chat uses the model's context window. */
export function ContextGauge({
  used,
  max,
  model,
  onSummarize,
  busy,
}: {
  used: number;
  max: number;
  model: string;
  onSummarize: () => void;
  busy: boolean;
}) {
  const pct = max ? Math.min(1, used / max) : 0;
  const r = 8;
  const c = 2 * Math.PI * r;
  const color = pct > 0.9 ? "#ef4444" : pct > 0.7 ? "#eab308" : "#fb8a3c";
  return (
    <div className="group/gauge relative flex h-8 w-8 items-center justify-center">
      <svg width="22" height="22" viewBox="0 0 22 22" className="-rotate-90">
        <circle cx="11" cy="11" r={r} fill="none" stroke="currentColor" strokeWidth="2.5" className="text-zinc-300 dark:text-zinc-700" />
        <circle
          cx="11"
          cy="11"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
        />
      </svg>
      <div className="pointer-events-none absolute bottom-full right-0 z-40 mb-2 w-72 rounded-xl border border-zinc-200 bg-white p-3 text-sm opacity-0 shadow-2xl transition group-hover/gauge:pointer-events-auto group-hover/gauge:opacity-100 dark:border-zinc-700 dark:bg-zinc-800">
        <div className="mb-2 font-medium">Context usage</div>
        <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
          <div className="h-full rounded-full" style={{ width: `${pct * 100}%`, background: color }} />
        </div>
        <div className="flex justify-between text-xs text-zinc-500">
          <span>
            {formatTokens(used)} / {formatTokens(max)} ({Math.round(pct * 100)}%)
          </span>
          <span className="truncate pl-2">{model}</span>
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          How much of the model's memory this chat is using. When it is full, the model starts forgetting the
          beginning of the chat.
        </p>
        {pct > 0.5 && (
          <button
            disabled={busy}
            onClick={onSummarize}
            className="mt-2 w-full rounded-lg bg-ember-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-ember-400 disabled:opacity-40"
          >
            Summarize and continue in a new chat
          </button>
        )}
      </div>
    </div>
  );
}
