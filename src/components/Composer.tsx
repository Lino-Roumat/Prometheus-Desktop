import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { ArrowUp, BookMarked, Check, FileImage, Library, MessageSquareShare, Plus, Settings2, Square, X } from "./icons";
import { MAX_ATTACHMENTS, fileToAttachment, type Attachment } from "../lib/attachments";
import type { Chat, Collection, SavedPrompt } from "../lib/types";
import { Divider, IconBtn, MenuItem, MenuLabel, Popover } from "./ui";

export interface ComposerHandle {
  focus: () => void;
  insert: (text: string) => void;
}

export const Composer = forwardRef<
  ComposerHandle,
  {
    onSend: (text: string, attachments: Attachment[]) => void;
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
    modelName?: string;
    chats: Chat[];
    linkedChats: Chat[];
    onLinkChat: (c: Chat) => void;
    onUnlinkChat: (id: string) => void;
    collections: Collection[];
    knowledgeIds: string[];
    /** collections the open project brings along (cannot be removed here) */
    projectKnowledgeIds?: string[];
    onToggleCollection: (id: string) => void;
  }
>(function Composer(
  { onSend, canSeeImages = true, onGetModels, onStop, streaming, disabled, placeholder, prompts, onManagePrompts, gauge, modelPicker, modelName, chats, linkedChats, onLinkChat, onUnlinkChat, collections, knowledgeIds, projectKnowledgeIds = [], onToggleCollection },
  handle,
) {
  const [panel, setPanel] = useState<null | "chats" | "knowledge">(null);
  const [text, setText] = useState("");
  const [slashIndex, setSlashIndex] = useState(0);
  const [atts, setAtts] = useState<Attachment[]>([]);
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
    if (added.length) setAtts((cur) => [...cur, ...added]);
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
    if ((!t && !atts.length) || streaming || disabled || needsVision) return;
    onSend(t, atts);
    setText("");
    setAtts([]);
    setNotice(null);
  };

  return (
    <div className="mx-auto w-full px-4 pb-3 pt-1" style={{ maxWidth: "var(--chat-w, 48rem)" }}>
      <div
        className={`relative rounded-[26px] border bg-zinc-100 shadow-sm transition-colors duration-200 focus-within:border-ember-400 dark:bg-zinc-800 ${
          dragging ? "border-ember-400 ring-2 ring-ember-400/40" : "border-zinc-300 dark:border-zinc-700"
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
              <span key={i} className="flex items-center gap-2 rounded-lg bg-zinc-200 py-1 pl-1 pr-2 text-xs dark:bg-zinc-700">
                {a.kind === "image" ? (
                  <img src={`data:${a.mime};base64,${a.data}`} alt="" className="h-9 w-9 rounded object-cover" />
                ) : (
                  <FileImage size={16} className="ml-1" />
                )}
                <span className="max-w-[160px] truncate">{a.name}</span>
                <button onClick={() => setAtts((cur) => cur.filter((_, j) => j !== i))} aria-label={`Remove ${a.name}`} title="Remove">
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        {(notice || needsVision) && (
          <div className="px-4 pt-2 text-xs text-amber-500">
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
        {(knowledgeIds.length > 0 || projectKnowledgeIds.length > 0) && (
          <div className="flex flex-wrap gap-1.5 px-3 pt-3" data-testid="knowledge-chips">
            {[...new Set([...projectKnowledgeIds, ...knowledgeIds])].map((id) => {
              const c = collections.find((x) => x.id === id);
              if (!c) return null;
              return (
                <span key={id} className="flex items-center gap-1.5 rounded-lg bg-ember-500/12 px-2 py-1 text-xs text-ember-600">
                  <Library size={12} /> <span className="max-w-[200px] truncate">{c.name}</span>
                  {!projectKnowledgeIds.includes(id) && (
                    <button onClick={() => onToggleCollection(id)} title="Stop using this collection" aria-label={`Stop using ${c.name}`}>
                      <X size={12} />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        )}
        {linkedChats.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-3 pt-3">
            {linkedChats.map((c) => (
              <span key={c.id} className="flex items-center gap-1.5 rounded-lg bg-zinc-200 px-2 py-1 text-xs dark:bg-zinc-700">
                <MessageSquareShare size={12} /> <span className="max-w-[200px] truncate">{c.title}</span>
                <button onClick={() => onUnlinkChat(c.id)} title="Remove">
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
          className="block max-h-[280px] w-full resize-none bg-transparent px-5 pb-1 pt-4 text-[15px] outline-none placeholder:text-zinc-500"
        />
        <div className="flex items-center gap-1 px-3 pb-3">
          <Popover
            side="top"
            className="w-72"
            trigger={(toggle, open) => (
              <IconBtn label="Add to your message" onClick={() => { setPanel(null); toggle(); }} active={open} className="!h-8 !w-8">
                <Plus size={18} />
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
                  {collections.length === 0 && <div className="px-2.5 py-2 text-zinc-500">No collections yet. Make one in Knowledge.</div>}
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
                  {chats.length === 0 && <div className="px-2.5 py-2 text-zinc-500">No other chats yet.</div>}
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
          <div className="flex-1" />
          {gauge}
          {modelPicker}
          {streaming ? (
            <button
              onClick={onStop}
              title="Stop (Esc)"
              className="ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-zinc-700 text-white hover:bg-zinc-600 dark:bg-zinc-200 dark:text-zinc-900"
            >
              <Square size={13} fill="currentColor" />
            </button>
          ) : (
            <button
              onClick={send}
              disabled={(!text.trim() && !atts.length) || disabled || needsVision}
              title="Send (Enter)"
              className="ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-ember-500 transition hover:bg-ember-600 active:scale-95 disabled:opacity-35"
              style={{ color: "var(--pm-act, #fff)" }}
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>
      </div>
      <p className="mt-2 text-center text-[11.5px] text-zinc-500">
        {modelName ? `Prometheus runs ${modelName} on your computer. Nothing leaves your device.` : "Prometheus runs on your computer. Nothing leaves your device."}
      </p>
    </div>
  );
});
