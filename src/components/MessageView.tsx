import { useState } from "react";
import { AlertTriangle, Brain, Check, ChevronDown, ChevronRight, Copy, RotateCcw } from "lucide-react";
import { Markdown } from "./Markdown";
import type { Message } from "../lib/types";

export function MessageView({
  msg,
  streaming,
  isLast,
  onRegenerate,
}: {
  msg: Pick<Message, "role" | "content" | "thinking" | "error" | "model" | "tokens_per_sec">;
  streaming?: boolean;
  isLast?: boolean;
  onRegenerate?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [showThinking, setShowThinking] = useState(false);

  if (msg.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-sand-600/25 px-4 py-2.5 text-[15px] leading-relaxed dark:bg-sand-500/20">
          {msg.content}
        </div>
      </div>
    );
  }

  const thinking = msg.thinking?.trim();
  const showCursor = streaming && !msg.content;

  return (
    <div className="group">
      {thinking && (
        <div className="mb-2">
          <button
            onClick={() => setShowThinking((s) => !s)}
            className="flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300"
          >
            <Brain size={13} />
            {streaming && !msg.content ? "Thinking…" : "Thoughts"}
            {showThinking ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
          {showThinking && (
            <div className="mt-2 whitespace-pre-wrap border-l-2 border-zinc-700 pl-3 text-sm text-zinc-500">{thinking}</div>
          )}
        </div>
      )}
      <div
        className={`prose prose-zinc max-w-none text-[15px] leading-relaxed dark:prose-invert ${
          streaming ? "cursor-blink" : ""
        }`}
      >
        {msg.content ? <Markdown text={msg.content} /> : showCursor && !thinking ? <span className="text-zinc-500" /> : null}
      </div>
      {msg.error && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>{msg.error}</span>
        </div>
      )}
      {!streaming && (
        <div className="mt-1.5 flex items-center gap-3 text-xs text-zinc-500 opacity-0 transition group-hover:opacity-100">
          <button
            className="flex items-center gap-1 hover:text-zinc-200"
            onClick={() => {
              navigator.clipboard.writeText(msg.content);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
          </button>
          {isLast && onRegenerate && (
            <button className="flex items-center gap-1 hover:text-zinc-200" onClick={onRegenerate}>
              <RotateCcw size={13} /> Regenerate
            </button>
          )}
          {msg.model && <span>{msg.model}</span>}
          {msg.tokens_per_sec ? <span>{msg.tokens_per_sec.toFixed(1)} tok/s</span> : null}
        </div>
      )}
    </div>
  );
}
