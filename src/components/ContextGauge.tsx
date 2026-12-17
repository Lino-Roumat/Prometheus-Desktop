import { useEffect, useRef, useState } from "react";
import { formatTokens } from "../lib/ollama";
import { Button, Progress } from "./ui";

/** Small ring inside the composer that fills as the chat uses the model's context window.
 *  Hover, focus or click opens the "Context usage" card. */
export function ContextGauge({
  used,
  max,
  model,
  onSummarize,
  busy,
  estimated = false,
  canSummarize = true,
}: {
  used: number;
  max: number;
  model: string;
  onSummarize: () => void;
  busy: boolean;
  /** true when the count is a guess (the engine reported no token numbers) */
  estimated?: boolean;
  /** false on a new chat: there is nothing to summarize yet */
  canSummarize?: boolean;
}) {
  const [pinned, setPinned] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pct = max ? Math.min(1, used / max) : 0;
  const r = 7;
  const c = 2 * Math.PI * r;
  const tone = pct > 0.9 ? "text-err" : pct > 0.7 ? "text-warn" : "text-ac";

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

  return (
    <div ref={box} className="group/gauge relative" data-testid="context-gauge">
      <button
        type="button"
        aria-label={`Context usage ${Math.round(pct * 100)}%`}
        aria-expanded={pinned}
        onClick={() => setPinned((p) => !p)}
        className="press flex h-9 w-9 items-center justify-center rounded-btn text-mu hover:bg-hover"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" className="-rotate-90" aria-hidden>
          <circle cx="10" cy="10" r={r} fill="none" stroke="currentColor" strokeWidth="2" className="text-line2" />
          {pct > 0 && <circle
            cx="10"
            cy="10"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={`${c * pct} ${c}`}
            className={`${tone} transition-[stroke-dasharray] duration-500`}
          />}
        </svg>
      </button>
      <div
        role="group"
        aria-label="Context usage"
        data-open={pinned}
        className="pointer-events-none absolute bottom-full right-0 z-40 mb-2 w-72 translate-y-1 rounded-menu border border-line bg-el p-4 text-[13px] opacity-0 shadow-pop transition-[opacity,transform] duration-150 group-hover/gauge:pointer-events-auto group-hover/gauge:translate-y-0 group-hover/gauge:opacity-100 group-hover/gauge:delay-200 group-focus-within/gauge:pointer-events-auto group-focus-within/gauge:translate-y-0 group-focus-within/gauge:opacity-100 data-[open=true]:pointer-events-auto data-[open=true]:translate-y-0 data-[open=true]:opacity-100"
      >
        <div className="mb-2.5 flex items-baseline justify-between gap-2">
          <span className="font-semibold text-tx">Context usage</span>
          <span className={`text-[12px] font-semibold tabular-nums ${tone}`}>{Math.round(pct * 100)}%</span>
        </div>
        <Progress value={pct * 100} />
        <div className="mt-2 flex justify-between gap-2 text-[12px] text-mu">
          <span className="tabular-nums">
            {estimated && used ? "About " : ""}
            {formatTokens(used)} / {formatTokens(max)} tokens
          </span>
          <span className="truncate">{model}</span>
        </div>
        <p className="mt-2.5 text-[12px] leading-relaxed text-mu">
          How much of the model's memory this chat uses. When it is full, the model starts forgetting the beginning.
          {estimated && used ? " This is an estimate: the engine did not report exact numbers." : ""}
        </p>
        <Button variant="secondary" size="sm" disabled={busy || !canSummarize} onClick={() => { setPinned(false); onSummarize(); }} className="mt-3 w-full">
          Summarize and continue in a new chat
        </Button>
      </div>
    </div>
  );
}
