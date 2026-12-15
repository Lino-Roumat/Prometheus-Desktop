import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { ArrowUp, BookMarked, Settings2, Square } from "lucide-react";
import type { SavedPrompt } from "../lib/types";
import { IconBtn } from "./ui";

export interface ComposerHandle {
  focus: () => void;
  insert: (text: string) => void;
}

export const Composer = forwardRef<
  ComposerHandle,
  {
    onSend: (text: string) => void;
    onStop: () => void;
    streaming: boolean;
    disabled?: boolean;
    placeholder?: string;
    prompts: SavedPrompt[];
    onManagePrompts: () => void;
    gauge?: React.ReactNode;
  }
>(function Composer({ onSend, onStop, streaming, disabled, placeholder, prompts, onManagePrompts, gauge }, handle) {
  const [text, setText] = useState("");
  const [slashIndex, setSlashIndex] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(handle, () => ({
    focus: () => ref.current?.focus(),
    insert: (t: string) => {
      setText((cur) => (cur.trim() ? cur.replace(/\s*$/, "\n\n") + t : t));
      setTimeout(() => ref.current?.focus(), 0);
    },
  }));

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 280) + "px";
  }, [text]);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  // "/" at the start opens the saved prompts menu
  const slash = text.startsWith("/") && !text.includes("\n") ? text.slice(1).toLowerCase() : null;
  const matches = useMemo(
    () => (slash == null ? [] : prompts.filter((p) => p.title.toLowerCase().includes(slash)).slice(0, 8)),
    [slash, prompts],
  );
  useEffect(() => setSlashIndex(0), [slash]);

  const pick = (p: SavedPrompt) => {
    setText(p.content);
    setTimeout(() => ref.current?.focus(), 0);
  };

  const send = () => {
    const t = text.trim();
    if (!t || streaming || disabled) return;
    onSend(t);
    setText("");
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-3">
      <div className="relative rounded-2xl border border-zinc-300 bg-zinc-50 shadow-sm focus-within:border-ember-400 dark:border-zinc-700 dark:bg-zinc-800">
        {slash != null && (
          <div className="absolute bottom-full left-0 z-30 mb-2 w-full rounded-xl border border-zinc-200 bg-white p-1 text-sm shadow-xl dark:border-zinc-700 dark:bg-zinc-800">
            <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-500">Saved prompts</div>
            {matches.map((p, i) => (
              <button
                key={p.id}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(p);
                }}
                className={`block w-full rounded-lg px-2.5 py-1.5 text-left ${i === slashIndex ? "bg-zinc-100 dark:bg-zinc-700" : ""}`}
              >
                <div className="font-medium">{p.title}</div>
                <div className="truncate text-xs text-zinc-500">{p.content}</div>
              </button>
            ))}
            {matches.length === 0 && (
              <div className="px-2.5 py-1.5 text-zinc-500">{prompts.length ? "No prompt matches." : "You have no saved prompts yet."}</div>
            )}
            <button
              onMouseDown={(e) => {
                e.preventDefault();
                setText("");
                onManagePrompts();
              }}
              className="mt-1 block w-full rounded-lg border-t border-zinc-200 px-2.5 py-1.5 text-left text-xs text-zinc-500 hover:text-zinc-200 dark:border-zinc-700"
            >
              Manage saved prompts…
            </button>
          </div>
        )}
        <textarea
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (slash != null && matches.length) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSlashIndex((i) => (i + 1) % matches.length);
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setSlashIndex((i) => (i - 1 + matches.length) % matches.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                pick(matches[slashIndex]);
                return;
              }
            }
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={placeholder ?? "Message Prometheus…"}
          className="block max-h-[280px] w-full resize-none bg-transparent px-4 pb-1 pt-3 text-[15px] outline-none placeholder:text-zinc-500"
        />
        <div className="flex items-center gap-1 px-2 pb-2">
          <IconBtn label="Saved prompts (type /)" onClick={() => { setText("/"); ref.current?.focus(); }}>
            <BookMarked size={16} />
          </IconBtn>
          <IconBtn label="Manage saved prompts" onClick={onManagePrompts}>
            <Settings2 size={16} />
          </IconBtn>
          <div className="flex-1" />
          {gauge}
          {streaming ? (
            <button
              onClick={onStop}
              title="Stop (Esc)"
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-700 text-white hover:bg-zinc-600 dark:bg-zinc-200 dark:text-zinc-900"
            >
              <Square size={13} fill="currentColor" />
            </button>
          ) : (
            <button
              onClick={send}
              disabled={!text.trim() || disabled}
              title="Send (Enter)"
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-ember-500 text-white transition hover:bg-ember-400 disabled:opacity-30"
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>
      </div>
      <p className="mt-1.5 text-center text-[11px] text-zinc-500">
        Enter to send · Shift+Enter for a new line · / for saved prompts
      </p>
    </div>
  );
});
