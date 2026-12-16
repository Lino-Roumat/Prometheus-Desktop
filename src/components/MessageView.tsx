import { useEffect, useState } from "react";
import {
  AlertTriangle,
  AtSign,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  FileDown,
  FileImage,
  Languages,
  Menu,
  NotebookPen,
  Pencil,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
  X,
} from "./icons";
import { Markdown } from "./Markdown";
import { CreationCard, type CreationUi } from "./CreationCard";
import { parseSegments } from "../lib/creations";
import { IconBtn, MenuItem, MenuLabel, Popover, Divider } from "./ui";
import { UsageBadge } from "./UsageCard";
import { Mascot, type MascotState } from "./Mascot";
import { CapabilityBadges } from "./ModelDropdown";
import type { Message, ModelInfo } from "../lib/types";
import { parseAttachments } from "../lib/attachments";
import { parseSources } from "../lib/knowledge";
import type { Source } from "../lib/types";

export const LANGUAGES = ["English", "French", "Spanish", "German", "Italian", "Portuguese", "Arabic", "Chinese", "Japanese"];

function useCopy() {
  const [copied, setCopied] = useState(false);
  return {
    copied,
    copy: (text: string) => {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    },
  };
}

function plainText(md: string) {
  return md
    .replace(/(`{3,})\s*creation[\s\S]*?(\n\1\s*(\n|$)|$)/g, "(a creation)")
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```\w*\n?/g, ""))
    .replace(/[*_`#>]/g, "")
    .replace(/\[(.*?)\]\(.*?\)/g, "$1");
}

/** Read text aloud with the voices built into Windows. */
export function useSpeech() {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  const speak = (id: string, text: string, lang?: string) => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    if (speakingId === id) {
      setSpeakingId(null);
      return;
    }
    const u = new SpeechSynthesisUtterance(plainText(text));
    if (lang) u.lang = lang;
    u.onend = () => setSpeakingId((s) => (s === id ? null : s));
    u.onerror = () => setSpeakingId((s) => (s === id ? null : s));
    setSpeakingId(id);
    synth.speak(u);
  };
  return { speakingId, speak };
}

// ---------------------------------------------------------------- user message

export function UserMessage({
  msg,
  disabled,
  onEdit,
  onDelete,
  onSavePrompt,
}: {
  msg: Message;
  disabled: boolean;
  onEdit: (text: string) => void;
  onDelete: () => void;
  onSavePrompt: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(msg.content);
  const { copied, copy } = useCopy();

  if (editing) {
    return (
      <div className="ml-auto w-full max-w-[80%]">
        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (text.trim()) {
                setEditing(false);
                onEdit(text.trim());
              }
            }
            if (e.key === "Escape") setEditing(false);
          }}
          className="min-h-[90px] w-full resize-y rounded-2xl border border-ember-400 bg-zinc-50 px-4 py-3 text-[15px] outline-none dark:bg-zinc-800"
        />
        <div className="mt-2 flex justify-end gap-2">
          <button onClick={() => { setEditing(false); setText(msg.content); }} className="rounded-lg px-3 py-1.5 text-sm hover:bg-zinc-200 dark:hover:bg-zinc-800">
            Cancel
          </button>
          <button
            disabled={!text.trim()}
            onClick={() => {
              setEditing(false);
              onEdit(text.trim());
            }}
            className="rounded-lg bg-ember-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-ember-400 disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </div>
    );
  }

  const atts = parseAttachments(msg.attachments);
  return (
    <div className="flex flex-col items-end">
      {atts.length > 0 && (
        <div className="mb-1.5 flex max-w-[80%] flex-wrap justify-end gap-2">
          {atts.map((a, i) =>
            a.kind === "image" ? (
              <img key={i} src={`data:${a.mime};base64,${a.data}`} alt={a.name} title={a.name} className="max-h-48 max-w-[16rem] rounded-xl object-cover" />
            ) : (
              <span key={i} className="flex items-center gap-1.5 rounded-lg bg-zinc-200 px-2.5 py-1.5 text-xs dark:bg-zinc-700" title={a.name}>
                <FileImage size={14} /> <span className="max-w-[200px] truncate">{a.name}</span>
              </span>
            ),
          )}
        </div>
      )}
      {msg.content && (
      <div className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-ember-600/25 px-4 py-2.5 text-[15px] leading-relaxed dark:bg-ember-500/20">
        {msg.content}
      </div>
      )}
      <div className="mt-1 flex items-center gap-0.5">
        <IconBtn label={copied ? "Copied" : "Copy"} onClick={() => copy(msg.content)}>
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </IconBtn>
        <IconBtn label="Edit and resend" disabled={disabled} onClick={() => setEditing(true)}>
          <Pencil size={14} />
        </IconBtn>
        <IconBtn label="Save as a prompt" onClick={onSavePrompt}>
          <BookmarkPlus size={14} />
        </IconBtn>
        <IconBtn label="Delete" disabled={disabled} onClick={onDelete}>
          <Trash2 size={14} />
        </IconBtn>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- assistant message

export interface AssistantActions {
  onRegenerate: () => void;
  onAnswerWith: (model: string) => void;
  onTranslate: (lang: string) => void;
  onClearTranslation: () => void;
  onSaveNote: () => void;
  onDelete: () => void;
  onExportChat: () => void;
  onSpeak: () => void;
  onOpenSource: (s: Source) => void;
}

export function AssistantMessage({
  msg,
  streaming,
  busy,
  speaking,
  versions,
  models,
  translateLang,
  translationDraft,
  actions,
  thoughtsOpen = false,
  creationUi,
}: {
  creationUi?: CreationUi;
  msg: Message;
  streaming?: boolean;
  busy: boolean;
  speaking: boolean;
  versions?: { index: number; count: number; onPrev: () => void; onNext: () => void };
  models: ModelInfo[];
  translateLang: string;
  translationDraft?: { lang: string; text: string } | null;
  actions?: AssistantActions;
  thoughtsOpen?: boolean;
}) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const [saved, setSaved] = useState(false);
  const { copied, copy } = useCopy();
  const thinking = msg.thinking?.trim();
  const thinkingNow = !!streaming && !msg.content;
  const showThinking = userOpen ?? thoughtsOpen;
  const openFence = ((msg.content.match(/```/g) ?? []).length % 2) === 1;
  const mascotState: MascotState = msg.error
    ? "error"
    : streaming
      ? msg.content
        ? openFence
          ? "coding"
          : "speaking"
        : "thinking"
      : "idle";
  const thoughtLabel = thinkingNow
    ? "Thinking…"
    : msg.thinking_ms
      ? `Thought for ${(msg.thinking_ms / 1000).toFixed(1)} seconds`
      : "Thoughts";
  const translation = translationDraft ?? (msg.translation ? { lang: msg.translation_lang ?? "", text: msg.translation } : null);

  return (
    <div className="flex gap-3">
      <Mascot state={mascotState} size={32} className="mt-0.5" />
      <div className="min-w-0 flex-1">
      {thinking && (
        <div className="mb-3">
          <button
            onClick={() => setUserOpen(!showThinking)}
            className="flex items-center gap-2 text-[15px] text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
          >
            {showThinking ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            <span className={thinkingNow ? "shimmer-text" : ""}>{thoughtLabel}</span>
          </button>
          {showThinking && (
            <div className="mt-3 whitespace-pre-wrap pl-[23px] text-[14.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">{thinking}</div>
          )}
        </div>
      )}
      <div className={`prose prose-zinc max-w-none text-[15px] leading-relaxed dark:prose-invert`}>
        {msg.content
          ? parseSegments(msg.content).map((seg, i) =>
              seg.kind === "text" ? (
                seg.text.trim() ? <Markdown key={i} text={seg.text} /> : null
              ) : (
                <CreationCard key={i} block={seg.block} idx={seg.idx} streaming={streaming} ui={streaming ? undefined : creationUi} />
              ),
            )
          : null}
      </div>
      {!streaming && actions && parseSources(msg.sources).length > 0 && (
        <div className="mt-3" data-testid="sources">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Sources</div>
          <div className="flex flex-wrap gap-2">
            {parseSources(msg.sources).map((s) => (
              <button
                key={s.n}
                data-testid="source-chip"
                title={s.text.slice(0, 300)}
                onClick={() => actions.onOpenSource(s)}
                className="flex max-w-[320px] items-center gap-1.5 rounded-full border border-zinc-300 px-3 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                <span className="font-semibold text-ember-600">[{s.n}]</span>
                <span className="truncate">{s.doc}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {msg.error && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>{msg.error}</span>
        </div>
      )}
      {translation && (
        <div className="mt-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-700/70 dark:bg-zinc-800/50">
          <div className="mb-1 flex items-center gap-2 text-xs text-zinc-500">
            <Languages size={13} /> Translation · {translation.lang}
            {!translationDraft && actions && (
              <button className="ml-auto hover:text-zinc-200" title="Remove translation" onClick={actions.onClearTranslation}>
                <X size={13} />
              </button>
            )}
          </div>
          <div className={`prose prose-zinc max-w-none text-[15px] dark:prose-invert`}>
            <Markdown text={translation.text} />
          </div>
        </div>
      )}

      {!streaming && actions && (
        <div className="mt-2 flex items-center gap-0.5">
          {versions && versions.count > 1 && (
            <div className="mr-1 flex items-center text-xs text-zinc-500">
              <IconBtn label="Previous answer" onClick={versions.onPrev} disabled={versions.index === 0 || busy}>
                <ChevronLeft size={14} />
              </IconBtn>
              <span className="tabular-nums">
                {versions.index + 1}/{versions.count}
              </span>
              <IconBtn label="Next answer" onClick={versions.onNext} disabled={versions.index === versions.count - 1 || busy}>
                <ChevronRight size={14} />
              </IconBtn>
            </div>
          )}
          <IconBtn label={copied ? "Copied" : "Copy"} onClick={() => copy(msg.content)}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </IconBtn>
          <IconBtn label={speaking ? "Stop reading" : "Read aloud"} onClick={actions.onSpeak} active={speaking}>
            {speaking ? <Square size={13} fill="currentColor" /> : <Volume2 size={15} />}
          </IconBtn>
          <IconBtn label="Regenerate" onClick={actions.onRegenerate} disabled={busy}>
            <RotateCcw size={15} />
          </IconBtn>
          <Popover
            side="top"
            className="w-80"
            trigger={(toggle, open) => (
              <IconBtn label="Answer with another model" onClick={toggle} active={open} disabled={busy}>
                <AtSign size={15} />
              </IconBtn>
            )}
          >
            {(close) => (
              <div className="max-h-80 overflow-y-auto">
                <MenuLabel>Answer again with</MenuLabel>
                {models.map((m) => (
                  <MenuItem
                    key={m.name}
                    label={
                      <span className="flex flex-wrap items-center gap-1.5">
                        {m.name} <CapabilityBadges caps={m.capabilities} />
                      </span>
                    }
                    hint={m.parameter_size ?? undefined}
                    checked={m.name === msg.model}
                    onClick={() => {
                      close();
                      actions.onAnswerWith(m.name);
                    }}
                  />
                ))}
              </div>
            )}
          </Popover>
          <Popover
            side="top"
            className="w-52"
            trigger={(toggle, open) => (
              <IconBtn label="Translate" onClick={toggle} active={open} disabled={busy}>
                <Languages size={15} />
              </IconBtn>
            )}
          >
            {(close) => (
              <div className="max-h-80 overflow-y-auto">
                <MenuLabel>Translate into</MenuLabel>
                {LANGUAGES.map((l) => (
                  <MenuItem
                    key={l}
                    label={l}
                    checked={l === translateLang}
                    onClick={() => {
                      close();
                      actions.onTranslate(l);
                    }}
                  />
                ))}
              </div>
            )}
          </Popover>
          <IconBtn
            label={saved ? "Saved to Notes" : "Save to Notes"}
            onClick={() => {
              actions.onSaveNote();
              setSaved(true);
              setTimeout(() => setSaved(false), 2000);
            }}
          >
            {saved ? <Check size={15} /> : <NotebookPen size={15} />}
          </IconBtn>
          <IconBtn label="Delete" onClick={actions.onDelete} disabled={busy}>
            <Trash2 size={15} />
          </IconBtn>
          <Popover
            side="top"
            className="w-56"
            trigger={(toggle, open) => (
              <IconBtn label="More actions" onClick={toggle} active={open}>
                <Menu size={15} />
              </IconBtn>
            )}
          >
            {(close) => (
              <>
                <MenuItem icon={<ClipboardList size={14} />} label="Copy as plain text" onClick={() => { close(); copy(plainText(msg.content)); }} />
                {translation && (
                  <MenuItem icon={<Copy size={14} />} label="Copy translation" onClick={() => { close(); copy(translation.text); }} />
                )}
                <Divider />
                <MenuItem icon={<FileDown size={14} />} label="Export whole chat…" onClick={() => { close(); actions.onExportChat(); }} />
              </>
            )}
          </Popover>
          <UsageBadge u={msg} />
        </div>
      )}
      </div>
    </div>
  );
}
