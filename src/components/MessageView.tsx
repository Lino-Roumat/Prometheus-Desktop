import { CloudTag } from "./ModelDropdown";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  AtSign,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  FileDown,
  FileText,
  Languages,
  GitBranch,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
  X,
} from "./icons";
import { Markdown } from "./Markdown";
import { play, playCompanion, type CompanionSound } from "../lib/sound";
import { useCompanion } from "./comet";
import { CreationCard, type CreationUi } from "./CreationCard";
import { parseSegments } from "../lib/creations";
import { Button, IconBtn, MenuItem, MenuLabel, Popover, Divider, SectionLabel } from "./ui";
import { UsageBadge } from "./UsageCard";
import { Mascot, type MascotState } from "./Mascot";
import { messageMascotState, MASCOT_LABELS } from "../lib/mascotMotion";
import { CapabilityBadges } from "./ModelDropdown";
import type { Message, ModelInfo } from "../lib/types";
import { parseAttachments } from "../lib/attachments";
import { parseSources } from "../lib/knowledge";
import { STOPPED_RESPONSE } from "../lib/chatStream";
import type { Source } from "../lib/types";

export const LANGUAGES = ["English", "French", "Spanish", "German", "Italian", "Portuguese", "Arabic", "Chinese", "Japanese"];

function useCopy() {
  const [copied, setCopied] = useState(false);
  return {
    copied,
    copy: (text: string) => {
      navigator.clipboard.writeText(text);
      play("copy");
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

/** "4 seconds", "2m 40s", "1h 5m": how long the model thought, the way a person would say it. */
export function formatDuration(ms: number): string {
  const sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 60) return `${sec} second${sec === 1 ? "" : "s"}`;
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  if (m < 60) return r ? `${m}m ${r}s` : `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h ${m % 60}m` : `${h} hour${h === 1 ? "" : "s"}`;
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
  onEdit: (text: string) => Promise<boolean>;
  onDelete: () => void;
  onSavePrompt: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(msg.content);
  const { copied, copy } = useCopy();

  const submitEdit = async () => {
    if (disabled || !text.trim()) return;
    if (await onEdit(text.trim())) setEditing(false);
  };
  if (editing) {
    return (
      <div className="ml-auto w-full max-w-[80%]">
        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submitEdit();
            }
            if (e.key === "Escape") setEditing(false);
          }}
          className="field min-h-[96px] !rounded-[20px] !text-[15px]"
        />
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => { setEditing(false); setText(msg.content); }}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={disabled || !text.trim()}
            onClick={() => { void submitEdit(); }}
          >
            Send
          </Button>
        </div>
      </div>
    );
  }

  const atts = parseAttachments(msg.attachments);
  return (
    <div id={"message-" + msg.id} className={`group/msg flex flex-col items-end ${Date.now() - msg.created_at < 2500 ? "animate-msg-in" : ""}`}>
      {atts.length > 0 && (
        <div className="mb-2 flex max-w-[80%] flex-wrap justify-end gap-2">
          {atts.map((a, i) =>
            a.kind === "image" ? (
              <img key={i} src={`data:${a.mime};base64,${a.data}`} alt={a.name} title={a.name} className="max-h-48 max-w-[16rem] rounded-card border border-line object-cover" />
            ) : (
              <span key={i} className="flex h-11 items-center gap-2.5 rounded-ctl border border-line bg-el pl-1.5 pr-3 text-[13px]" title={a.name}>
                <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-acs text-ac"><FileText size={15} /></span>
                <span className="max-w-[200px] truncate font-medium">{a.name}</span>
              </span>
            ),
          )}
        </div>
      )}
      {msg.content && (
      <div data-testid="user-bubble" className="max-w-[80%] whitespace-pre-wrap break-words rounded-[16px] bg-bub px-4 py-2.5 text-[16px] leading-[1.6] text-bubt">
        {msg.content}
      </div>
      )}
      <div className="msg-tools mt-1 flex h-8 items-center gap-0.5" data-testid="user-actions">
        <IconBtn size="sm" label={copied ? "Copied" : "Copy"} onClick={() => copy(msg.content)}>
          {copied ? <Check size={15} className="text-ok" /> : <Copy size={15} />}
        </IconBtn>
        <IconBtn size="sm" label="Edit and resend" disabled={disabled} onClick={() => { setText(msg.content); setEditing(true); }}>
          <Pencil size={15} />
        </IconBtn>
        <IconBtn size="sm" label="Save as a prompt" onClick={onSavePrompt}>
          <BookmarkPlus size={15} />
        </IconBtn>
        <IconBtn size="sm" label="Delete" disabled={disabled} onClick={onDelete}>
          <Trash2 size={15} />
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
  /** copies the conversation up to this answer into a new chat */
  onBranch?: () => void;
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
  activity,
}: {
  activity?: MascotState;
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
  const [menuOpen, setMenuOpen] = useState(false);
  const { copied, copy } = useCopy();
  const thinking = msg.thinking?.trim();
  const thinkingNow = !!streaming && !msg.content;
  const showThinking = userOpen ?? thoughtsOpen;
  const openFence = ((msg.content.match(/```/g) ?? []).length % 2) === 1;
  const stopped = msg.error === STOPPED_RESPONSE;
  const mascotState = messageMascotState({ failed: !!msg.error, stopped, speaking, streaming: !!streaming, content: msg.content, activity });
  const companion = useCompanion();
  useEffect(() => {
    // Only the states worth hearing: the start of a step, not every word of the answer.
    const audible: Partial<Record<MascotState, CompanionSound>> = { loading: "loading", coding: "coding", running: "running", searching: "searching", memory: "memory", saving: "saving", creating: "creating" };
    const s = streaming ? audible[mascotState] : undefined;
    if (s) playCompanion(companion, s);
  }, [mascotState, streaming, companion]);
  const thoughtLabel = thinkingNow
    ? MASCOT_LABELS[mascotState] + "…"
    : msg.thinking_ms
      ? `Thought for ${formatDuration(msg.thinking_ms)}`
      : "Thoughts";
  const translation = translationDraft ?? (msg.translation ? { lang: msg.translation_lang ?? "", text: msg.translation } : null);

  return (
    <div id={"message-" + msg.id} className={`group/msg flex gap-3 ${streaming ? "animate-msg-in" : ""}`} data-testid="assistant-message">
      <span className="mt-0.5 inline-flex h-8 shrink-0 items-center">
        <Mascot state={mascotState} size={44} />
      </span>
      <div className="min-w-0 flex-1">
      {thinking && (
        <div className="mb-2">
          <button
            onClick={() => setUserOpen(!showThinking)}
            aria-expanded={showThinking}
            className="group/th -ml-2 flex h-8 items-center gap-1.5 rounded-pill pl-2 pr-3 text-[14px] text-mu transition-colors hover:bg-hover hover:text-tx"
          >
            <ChevronRight size={15} className={`shrink-0 transition-transform duration-200 ${showThinking ? "rotate-90" : ""}`} />
            <span className={thinkingNow ? "shimmer-text" : ""}>{thoughtLabel}</span>
          </button>
          <div className="reveal" data-open={showThinking}>
            <div>
              <div className="ml-[7px] mt-1.5 whitespace-pre-wrap border-l-2 border-line pl-4 text-[14px] leading-relaxed text-mu">{thinking}</div>
            </div>
          </div>
        </div>
      )}
      <div className={`prose max-w-none text-[16px] ${thinking ? "" : "pt-0.5"} ${streaming && msg.content && !openFence ? "streaming-caret" : ""}`}>
        {streaming && !msg.content && !thinking && (
          <div className="-mt-1 flex h-8 items-center text-[14px]" data-testid="waiting">
            <span className="shimmer-text">{MASCOT_LABELS[mascotState]}…</span>
          </div>
        )}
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
        <div className="mt-4" data-testid="sources">
          <SectionLabel className="mb-2">Sources</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {parseSources(msg.sources).map((s) => (
              <button
                key={s.n}
                data-testid="source-chip"
                title={s.text.slice(0, 300)}
                onClick={() => actions.onOpenSource(s)}
                className="press flex h-8 max-w-[320px] items-center gap-2 rounded-pill border border-line2 bg-el pl-1.5 pr-3 text-[12.5px] font-medium hover:border-ac/50 hover:bg-acs"
              >
                <span className="flex h-5 min-w-5 items-center justify-center rounded-pill bg-acs px-1 text-[11px] font-bold tabular-nums text-ac">{s.n}</span>
                <span className="truncate">{s.doc}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {stopped && <p role="status" className="mt-2 text-[13px] text-mu">Response stopped. You can regenerate it.</p>}
      {msg.error && !stopped && (
        <div role="alert" className="mt-3 flex animate-fade-in items-start gap-2.5 rounded-ctl border border-err/25 bg-errs px-3.5 py-2.5 text-[13.5px] leading-relaxed text-err">
          <AlertTriangle size={16} className="mt-[3px] shrink-0" />
          <span className="min-w-0 break-words">{msg.error}</span>
        </div>
      )}
      {translation && (
        <div className="mt-4 animate-fade-in rounded-card border border-line bg-side px-4 pb-3.5 pt-2">
          <div className="mb-1.5 flex h-7 items-center gap-2 text-[12px] font-semibold text-mu">
            <Languages size={14} className="text-ac" /> Translation · {translation.lang}
            {!translationDraft && actions && (
              <IconBtn size="xs" label="Remove translation" className="ml-auto -mr-1.5" onClick={actions.onClearTranslation}>
                <X size={13} />
              </IconBtn>
            )}
          </div>
          <div className={`prose max-w-none text-[15px]`}>
            <Markdown text={translation.text} />
          </div>
        </div>
      )}

      {!streaming && actions && (
        <div className="-ml-1.5 mt-2 flex h-8 min-w-0 items-center gap-0.5">
          {versions && versions.count > 1 && (
            <div className="mr-1.5 flex items-center text-[12.5px] font-medium text-mu" data-testid="version-stepper">
              <IconBtn size="sm" label="Previous version" onClick={versions.onPrev} disabled={versions.index === 0 || busy}>
                <ChevronLeft size={15} />
              </IconBtn>
              <span className="min-w-[3.25rem] text-center tabular-nums" aria-live="polite">
                v{versions.index + 1} of {versions.count}
              </span>
              <IconBtn size="sm" label="Next version" onClick={versions.onNext} disabled={versions.index === versions.count - 1 || busy}>
                <ChevronRight size={15} />
              </IconBtn>
            </div>
          )}
          <div data-testid="answer-actions" data-open={!!msg.error || menuOpen} className="msg-tools flex min-w-0 items-center gap-0.5">
            <IconBtn size="sm" label={copied ? "Copied" : "Copy"} onClick={() => copy(msg.content)}>
              {copied ? <Check size={15} className="text-ok" /> : <Copy size={15} />}
            </IconBtn>
            <IconBtn size="sm" label={speaking ? "Stop reading" : "Read aloud"} onClick={actions.onSpeak} active={speaking}>
              {speaking ? <Square size={13} fill="currentColor" /> : <Volume2 size={15} />}
            </IconBtn>
            <IconBtn size="sm" label="Regenerate" onClick={actions.onRegenerate} disabled={busy}>
              <RotateCcw size={15} />
            </IconBtn>
            <Popover
              side="top"
              className="w-80"
              onOpenChange={setMenuOpen}
              trigger={(toggle, open) => (
                <IconBtn size="sm" label="Answer with another model" onClick={toggle} active={open} disabled={busy}>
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
                          {m.cloud ? m.cloud.label || m.cloud.modelId : m.name}
                          {m.cloud ? <CloudTag name={m.cloud.providerName} /> : <span className="rounded-pill bg-oks px-1.5 py-0.5 text-[10px] font-semibold text-ok">Local</span>}
                          <CapabilityBadges caps={m.capabilities} />
                        </span>
                      }
                      hint={m.cloud ? undefined : m.parameter_size ?? undefined}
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
              onOpenChange={setMenuOpen}
              trigger={(toggle, open) => (
                <IconBtn size="sm" label="Translate" onClick={toggle} active={open} disabled={busy}>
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
            {actions.onBranch && (
              <IconBtn size="sm" label="Branch into a new chat" onClick={actions.onBranch} disabled={busy}>
                <GitBranch size={15} />
              </IconBtn>
            )}
            <Popover
              side="top"
              className="w-56"
              onOpenChange={setMenuOpen}
              trigger={(toggle, open) => (
                <IconBtn size="sm" label="More actions" onClick={toggle} active={open}>
                  <MoreHorizontal size={16} />
                </IconBtn>
              )}
            >
              {(close) => (
                <>
                  <MenuItem
                    icon={saved ? <Check size={14} /> : <NotebookPen size={14} />}
                    label={saved ? "Saved to Notes" : "Save to Notes"}
                    onClick={() => {
                      close();
                      actions.onSaveNote();
                      setSaved(true);
                      setTimeout(() => setSaved(false), 2000);
                    }}
                  />
                  <MenuItem icon={<ClipboardList size={14} />} label="Copy as plain text" onClick={() => { close(); copy(plainText(msg.content)); }} />
                  {translation && (
                    <MenuItem icon={<Copy size={14} />} label="Copy translation" onClick={() => { close(); copy(translation.text); }} />
                  )}
                  <MenuItem icon={<FileDown size={14} />} label="Export whole chat…" onClick={() => { close(); actions.onExportChat(); }} />
                  <Divider />
                  <MenuItem icon={<Trash2 size={14} />} label="Delete this answer…" danger disabled={busy} onClick={() => { close(); actions.onDelete(); }} />
                </>
              )}
            </Popover>
          </div>
          <UsageBadge u={msg} />
        </div>
      )}
      </div>
    </div>
  );
}
