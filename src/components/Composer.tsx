import { useEffect, useRef, useState } from "react";
import { ArrowUp, Square } from "lucide-react";

export function Composer({
  onSend,
  onStop,
  streaming,
  disabled,
  placeholder,
}: {
  onSend: (text: string) => void;
  onStop: () => void;
  streaming: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 260) + "px";
  }, [text]);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const send = () => {
    const t = text.trim();
    if (!t || streaming || disabled) return;
    onSend(t);
    setText("");
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4">
      <div className="flex items-end gap-2 rounded-2xl border border-zinc-300 bg-zinc-50 px-3 py-2 shadow-sm focus-within:border-sand-400 dark:border-zinc-700 dark:bg-zinc-800">
        <textarea
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={placeholder ?? "Message CamelAi…"}
          className="max-h-[260px] flex-1 resize-none bg-transparent py-1.5 text-[15px] outline-none placeholder:text-zinc-500"
        />
        {streaming ? (
          <button
            onClick={onStop}
            title="Stop"
            className="mb-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-700 text-white hover:bg-zinc-600 dark:bg-zinc-200 dark:text-zinc-900"
          >
            <Square size={14} fill="currentColor" />
          </button>
        ) : (
          <button
            onClick={send}
            disabled={!text.trim() || disabled}
            title="Send (Enter)"
            className="mb-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-sand-500 text-white transition hover:bg-sand-400 disabled:opacity-30"
          >
            <ArrowUp size={18} />
          </button>
        )}
      </div>
      <p className="mt-1.5 text-center text-[11px] text-zinc-500">
        Runs fully on your computer. Enter to send, Shift+Enter for a new line.
      </p>
    </div>
  );
}
