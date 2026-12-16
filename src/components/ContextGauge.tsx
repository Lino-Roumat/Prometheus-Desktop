import { formatTokens } from "../lib/ollama";
import { Button, Progress } from "./ui";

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
  const r = 7.5;
  const c = 2 * Math.PI * r;
  const tone = pct > 0.9 ? "text-err" : pct > 0.7 ? "text-warn" : "text-ac";
  return (
    <div className="group/gauge relative">
      <button type="button" aria-label={`Context ${Math.round(pct * 100)}% used`} className="press flex h-8 w-8 items-center justify-center rounded-pill hover:bg-hover">
        <svg width="20" height="20" viewBox="0 0 20 20" className="-rotate-90">
          <circle cx="10" cy="10" r={r} fill="none" stroke="currentColor" strokeWidth="2.5" className="text-line2" />
          <circle
            cx="10"
            cy="10"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={`${c * pct} ${c}`}
            className={`${tone} transition-[stroke-dasharray] duration-500`}
          />
        </svg>
      </button>
      <div className="pointer-events-none absolute bottom-full right-0 z-40 mb-2 w-72 translate-y-1 rounded-menu border border-line bg-el p-4 text-[13px] opacity-0 shadow-pop transition-[opacity,transform] duration-200 group-hover/gauge:pointer-events-auto group-hover/gauge:translate-y-0 group-hover/gauge:opacity-100 group-hover/gauge:delay-200 group-focus-within/gauge:pointer-events-auto group-focus-within/gauge:opacity-100">
        <div className="mb-2.5 flex items-baseline justify-between gap-2">
          <span className="font-semibold text-tx">Context usage</span>
          <span className={`text-[12px] font-semibold tabular-nums ${tone}`}>{Math.round(pct * 100)}%</span>
        </div>
        <Progress value={pct * 100} />
        <div className="mt-2 flex justify-between gap-2 text-[12px] text-mu">
          <span className="tabular-nums">
            {formatTokens(used)} / {formatTokens(max)} tokens
          </span>
          <span className="truncate">{model}</span>
        </div>
        <p className="mt-2.5 text-[12px] leading-relaxed text-mu">
          How much of the model's memory this chat is using. When it is full, the model starts forgetting the beginning of the chat.
        </p>
        {pct > 0.5 && (
          <Button variant="primary" size="sm" disabled={busy} onClick={onSummarize} className="mt-3 w-full">
            Summarize and continue in a new chat
          </Button>
        )}
      </div>
    </div>
  );
}
