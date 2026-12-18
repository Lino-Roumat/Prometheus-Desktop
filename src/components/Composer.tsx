import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { BookMarked, Check, FileImage, FileText, Library, MessageSquareShare, Settings2, Square, X } from "./icons";
import { ClipIcon, SendIcon } from "./comet";
import { MAX_ATTACHMENTS, fileToAttachment, type Attachment } from "../lib/attachments";
import type { Chat, Collection, SavedPrompt } from "../lib/types";
import type { Privacy } from "../lib/providers";
import { Divider, IconBtn, MenuItem, MenuLabel, Popover, menuPanel } from "./ui";

export interface ComposerDraft {
  text: string;
  attachments: Attachment[];
  linkedChatIds: string[];
}

export interface ComposerHandle {
  focus: () => void;
  insert: (text: string) => void;
}

function privacyNote(modelName: string | undefined, p: Privacy | undefined) {
  if (p?.mode === "cloud") return `${modelName} runs in the cloud at ${p.provider}. Your messages in this chat are sent to ${p.provider}.`;
  if (p?.mode === "local-server") return `${modelName} runs on ${p.provider}, a server you set up. Your messages go to that address.`;
  if (p?.mode === "lan") return `${modelName} runs on another computer (${p.address}). Your messages are sent there.`;
  const via = p?.mode === "device" && p.engine ? ` with ${p.engine}` : "";
  return modelName ? `Prometheus runs ${modelName} on your computer${via}. Nothing leaves your device.` : "Prometheus runs on your computer. Nothing leaves your device.";
}

export const Composer = forwardRef<
  ComposerHandle,
  {
    onSend: (text: string, attachments: Attachment[]) => Promise<boolean>;
    draft: ComposerDraft;
    onDraftChange: (change: (draft: ComposerDraft) => ComposerDraft) => void;
    blockedReason?: string;
    operationNotice?: string;
    operationTone?: "warn" | "info";
    stopDisabled?: boolean;
    stopLabel?: string;
    canSeeImages?: boolean;
    onGetModels?: () => void;
    onStop: () => void;
    streaming: boolean;
    disabled?: boolean;
    placeholder?: string;
    prompts: SavedPrompt[];
    onManagePrompts: () => void;
    gauge?: React.ReactNode;
    modelPicker?: React.ReactNode;
    thinkingPicker?: React.ReactNode;
    modelName?: string;
    privacy?: Privacy;
    chats: Chat[];
    linkedChats: Chat[];
    onLinkChat: (c: Chat) => void;
    onUnlinkChat: (id: string) => void;
    collections: Collection[];
    knowledgeIds: string[];
    /** collections the open project brings along (cannot be removed here) */
    projectKnowledgeIds?: string[];
    onToggleCollection: (id: string) => void;
    /** Home: allow extra room for the first message */
    home?: boolean;
  }
>(function Composer(
  { home = false, onSend, draft, onDraftChange, blockedReason, operationNotice, operationTone = "warn", stopDisabled, stopLabel, canSeeImages = true, onGetModels, onStop, streaming, disabled, placeholder, prompts, onManagePrompts, gauge, modelPicker, thinkingPicker, modelName, privacy, chats, linkedChats, onLinkChat, onUnlinkChat, collections, knowledgeIds, projectKnowledgeIds = [], onToggleCollection },
  handle,
) {
  const [panel, setPanel] = useState<null | "chats" | "knowledge">(null);
  const { text, attachments: atts } = draft;
  const setText = (value: string | ((current: string) => string)) =>
    onDraftChange((d) => ({ ...d, text: typeof value === "function" ? value(d.text) : value }));
  const setAtts = (value: Attachment[] | ((current: Attachment[]) => Attachment[])) =>
    onDraftChange((d) => ({ ...d, attachments: typeof value === "function" ? value(d.attachments) : value }));
  const [slashIndex, setSlashIndex] = useState(0);
  const sending = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const hasImage = atts.some((a) => a.kind === "image");
  const needsVision = hasImage && !canSeeImages;

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setNotice(null);
    const added: Attachment[] = [];
    const problems: string[] = [];
    for (const f of list) {
      if (atts.length + added.length >= MAX_ATTACHMENTS) {
        problems.push(`You can attach up to ${MAX_ATTACHMENTS} files per message.`);
        break;
      }
      const r = await fileToAttachment(f);
      if (r.attachment) added.push(r.attachment);
      else if (r.error) problems.push(r.error);
    }
    if (added.length) setAtts((cur) => [...cur, ...added].slice(0, MAX_ATTACHMENTS));
    if (problems.length) setNotice(problems.join(" "));
  };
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
    el.style.height = Math.max(home ? 72 : 0, Math.min(el.scrollHeight, 280)) + "px";
  }, [text, home]);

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

  const canSend = (!!text.trim() || atts.length > 0) && !disabled && !needsVision;
  const send = async () => {
    const t = text.trim();
    if ((!t && !atts.length) || streaming || disabled || needsVision || sending.current) return;
    sending.current = true;
    try {
      // Only clear what was actually accepted. A failed or blocked send keeps the draft intact.
      if (await onSend(t, atts)) {
        onDraftChange((d) => ({ ...d,
          text: d.text === text ? "" : d.text,
          attachments: d.attachments.filter((a) => !atts.includes(a)),
        }));
        setNotice(null);
      }
    } catch (error) {
      setNotice(`Could not send: ${String(error)}`);
    } finally {
      sending.current = false;
    }
  };

  return (
    <div className={`mx-auto w-full shrink-0 px-6 ${home ? "pb-4 pt-0" : "pb-4 pt-1"}`} style={{ maxWidth: "calc(var(--chat-w, 50rem) + 3rem)" }} data-testid="composer" data-home={home}>
      <div
        className={`relative rounded-[16px] border bg-el transition-[border-color,box-shadow] duration-150 focus-within:border-[color-mix(in_srgb,var(--pm-mu)_45%,var(--pm-line2))] ${home ? "shadow-[0_8px_28px_-14px_rgb(0_0_0/0.18)]" : "shadow-[0_2px_10px_-6px_rgb(0_0_0/0.12)]"} ${
          dragging ? "border-ac shadow-[0_0_0_4px_var(--pm-ring-soft)]" : "border-line2"
        }`}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          if (e.dataTransfer.files.length) {
            e.preventDefault();
            setDragging(false);
            addFiles(e.dataTransfer.files);
          }
        }}
      >
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          data-testid="file-input"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        {atts.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            {atts.map((a, i) => (
              <span key={i} className="group/att flex h-12 animate-pop-in items-center gap-2.5 rounded-ctl border border-line bg-side py-1 pl-1 pr-1.5 text-[12.5px]">
                {a.kind === "image" ? (
                  <img src={`data:${a.mime};base64,${a.data}`} alt="" className="h-10 w-10 rounded-[8px] object-cover" />
                ) : (
                  <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-acs text-ac"><FileText size={17} /></span>
                )}
                <span className="max-w-[160px] truncate font-medium">{a.name}</span>
                <button onClick={() => setAtts((cur) => cur.filter((_, j) => j !== i))} aria-label={`Remove ${a.name}`} title="Remove" className="press flex h-6 w-6 items-center justify-center rounded-pill text-mu hover:bg-hover hover:text-tx">
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        )}
        {(blockedReason || operationNotice || stopLabel) && (
          <div role="status" data-testid="chat-operation-status" className={`px-5 pt-3 text-[12.5px] leading-relaxed ${operationNotice && operationTone === "warn" ? "text-warn" : "text-mu"}`}>
            {[operationNotice, blockedReason, stopLabel].filter(Boolean).join(" ")}
          </div>
        )}
        {(notice || needsVision) && (
          <div className="px-5 pt-3 text-[12.5px] leading-relaxed text-warn">
            {needsVision ? (
              <>
                The selected model can't see pictures. Choose a model with the Vision badge
                {onGetModels && (
                  <>
                    {" "}
                    or{" "}
                    <button onClick={onGetModels} className="underline">
                      get one
                    </button>
                  </>
                )}
                .
              </>
            ) : (
              notice
            )}
          </div>
        )}
        {slash != null && (
          <div className={`absolute bottom-full left-0 z-30 mb-2 w-full origin-bottom animate-pop-up ${menuPanel}`}>
            <MenuLabel>Saved prompts</MenuLabel>
            {matches.map((p, i) => (
              <button
                key={p.id}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(p);
                }}
                className={`block w-full rounded-item px-2.5 py-1.5 text-left transition-colors ${i === slashIndex ? "bg-hover" : "hover:bg-hover"}`}
              >
                <div className="font-semibold">{p.title}</div>
                <div className="truncate text-[12px] text-mu">{p.content}</div>
              </button>
            ))}
            {matches.length === 0 && (
              <div className="px-2.5 py-2 text-mu">{prompts.length ? "No prompt matches." : "You have no saved prompts yet."}</div>
            )}
            <button
              onMouseDown={(e) => {
                e.preventDefault();
                setText("");
                onManagePrompts();
              }}
              className="mt-1.5 block w-full rounded-item border-t border-line px-2.5 pb-1 pt-2.5 text-left text-[12px] font-medium text-mu hover:text-tx"
            >
              Manage saved prompts…
            </button>
          </div>
        )}
        {(knowledgeIds.length > 0 || projectKnowledgeIds.length > 0) && (
          <div className="flex flex-wrap gap-1.5 px-3 pt-3" data-testid="knowledge-chips">
            {[...new Set([...projectKnowledgeIds, ...knowledgeIds])].map((id) => {
              const c = collections.find((x) => x.id === id);
              if (!c) return null;
              return (
                <span key={id} className="flex h-7 animate-pop-in items-center gap-1.5 rounded-pill bg-acs pl-2.5 pr-1 text-[12px] font-semibold text-ac">
                  <Library size={13} /> <span className="max-w-[200px] truncate">{c.name}</span>
                  {!projectKnowledgeIds.includes(id) ? (
                    <button onClick={() => onToggleCollection(id)} title="Stop using this collection" aria-label={`Stop using ${c.name}`} className="press flex h-5 w-5 items-center justify-center rounded-pill hover:bg-ac/15">
                      <X size={12} />
                    </button>
                  ) : (
                    <span className="pr-1.5" />
                  )}
                </span>
              );
            })}
          </div>
        )}
        {linkedChats.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-3 pt-3">
            {linkedChats.map((c) => (
              <span key={c.id} className="flex h-7 animate-pop-in items-center gap-1.5 rounded-pill bg-hover pl-2.5 pr-1 text-[12px] font-semibold text-tx">
                <MessageSquareShare size={13} className="text-mu" /> <span className="max-w-[200px] truncate">{c.title}</span>
                <button onClick={() => onUnlinkChat(c.id)} title="Remove" aria-label={`Remove ${c.title}`} className="press flex h-5 w-5 items-center justify-center rounded-pill text-mu hover:bg-active hover:text-tx">
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        <textarea
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files);
            if (files.length) {
              e.preventDefault();
              addFiles(files);
            }
          }}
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
              if ((e.key === "Enter" || e.key === "Tab") && !e.nativeEvent.isComposing) {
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
          aria-label="Message"
          className="block max-h-[280px] w-full resize-none bg-transparent px-4 pb-1 pt-3.5 text-[15px] leading-relaxed outline-none placeholder:text-fa"
        />
        <div className="flex h-[52px] items-center gap-1 px-2 pb-1">
          <div className="min-w-0 shrink">{modelPicker}</div>
          {thinkingPicker}
          <div className="flex-1" />
          {gauge}
          <Popover
            side="top"
            align="right"
            className="w-72"
            trigger={(toggle, open) => (
              <IconBtn label="Attach files, prompts or knowledge" size="lg" onClick={() => { setPanel(null); toggle(); }} active={open}>
                <ClipIcon size={19} />
              </IconBtn>
            )}
          >
            {(close) =>
              panel === "knowledge" ? (
                <div className="max-h-72 overflow-y-auto">
                  <MenuLabel>Let chats quote these collections</MenuLabel>
                  {collections.map((c) => {
                    const fromProject = projectKnowledgeIds.includes(c.id);
                    const on = fromProject || knowledgeIds.includes(c.id);
                    return (
                      <MenuItem
                        key={c.id}
                        icon={on ? <Check size={15} /> : <span className="inline-block w-[15px]" />}
                        label={<span className="block max-w-[190px] truncate">{c.name}{fromProject ? " (project)" : ""}</span>}
                        onClick={() => !fromProject && onToggleCollection(c.id)}
                      />
                    );
                  })}
                  {collections.length === 0 && <div className="px-2.5 py-2 text-[13px] text-mu">No collections yet. Make one in Knowledge.</div>}
                </div>
              ) : panel === "chats" ? (
                <div className="max-h-72 overflow-y-auto">
                  <MenuLabel>Use another chat as context</MenuLabel>
                  {chats.slice(0, 30).map((c) => (
                    <MenuItem
                      key={c.id}
                      label={<span className="block max-w-[210px] truncate">{c.title}</span>}
                      onClick={() => {
                        close();
                        setPanel(null);
                        onLinkChat(c);
                      }}
                    />
                  ))}
                  {chats.length === 0 && <div className="px-2.5 py-2 text-[13px] text-mu">No other chats yet.</div>}
                </div>
              ) : (
                <>
                  <MenuItem icon={<FileImage size={15} />} label="Add files or pictures" onClick={() => { close(); fileInput.current?.click(); }} />
                  <Divider />
                  <MenuItem
                    icon={<BookMarked size={15} />}
                    label="Insert a saved prompt"
                    hint="/"
                    onClick={() => {
                      close();
                      setText("/");
                      setTimeout(() => ref.current?.focus(), 0);
                    }}
                  />
                  <MenuItem icon={<Settings2 size={15} />} label="Manage saved prompts" onClick={() => { close(); onManagePrompts(); }} />
                  <Divider />
                  <MenuItem icon={<Library size={15} />} label="Use knowledge…" onClick={() => setPanel("knowledge")} />
                  <MenuItem icon={<MessageSquareShare size={15} />} label="Use another chat as context…" onClick={() => setPanel("chats")} />
                </>
              )
            }
          </Popover>
          {streaming ? (
            <button
              onClick={onStop}
              title={stopLabel ?? "Stop (Esc)"}
              aria-label="Stop"
              disabled={stopDisabled}
              className="press ml-1 flex h-9 w-9 animate-pop-in items-center justify-center rounded-[10px] bg-pri text-prit hover:bg-pri2 disabled:opacity-50"
            >
              <Square size={12} fill="currentColor" />
            </button>
          ) : (
            <button
              onClick={send}
              disabled={!canSend}
              title="Send (Enter)"
              aria-label="Send"
              className={`press ml-1 flex h-9 w-9 items-center justify-center rounded-[10px] border transition-[background-color,color,border-color] duration-150 ${
                canSend ? "border-pri bg-pri text-prit hover:bg-pri2" : "border-line2 bg-el text-fa"
              }`}
            >
              <SendIcon size={18} />
            </button>
          )}
        </div>
      </div>
      {/* Disclosure before anything leaves the PC. On-device chats need no permanent status line, so it is kept for screen readers only. */}
      <p data-testid="privacy-note" data-mode={privacy?.mode ?? "device"} className={!privacy || privacy.mode === "device" ? "sr-only" : `mt-2 text-center text-[12px] ${privacy.mode === "cloud" ? "font-medium text-warn" : "text-mu"}`}>
        {privacyNote(modelName, privacy)}
      </p>
    </div>
  );
});
