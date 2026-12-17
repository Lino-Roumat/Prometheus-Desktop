import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Copy, Download, FileText, ImageIcon, RefreshCw, RotateCcw, ShieldCheck, Sparkles, X } from "./icons";
import { Markdown } from "./Markdown";
import { Button, IconBtn, IconTile, MenuItem, Popover, Segmented } from "./ui";
import { play } from "../lib/sound";
import { TYPE_LABEL, TypeIcon } from "./CreationCard";
import * as cr from "../lib/creations";

/** Large viewer: Preview and Code tabs, version history, export. The preview runs in a locked sandbox. */
export function CreationPanel({
  creation,
  focusN,
  canFix,
  onFix,
  onClose,
  onChanged,
  onOpenChat,
  onResize,
  full = false,
}: {
  full?: boolean;
  creation: cr.Creation;
  focusN: number | null;
  canFix: boolean;
  onFix: (title: string, problem: string) => void;
  onClose: () => void;
  onChanged: () => void;
  onOpenChat: () => void;
  onResize: (w: number) => void;
}) {
  const [versions, setVersions] = useState<cr.CreationVersion[]>([]);
  const [viewN, setViewN] = useState<number | null>(focusN);
  const [tab, setTab] = useState<"preview" | "code">("preview");
  const [draft, setDraft] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [height, setHeight] = useState(700);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const mdRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cr.listVersions(creation.id).then(setVersions);
  }, [creation.id, creation.version]);
  // a different creation, or a new version arriving, resets what we look at
  useEffect(() => {
    setViewN(focusN);
    setDraft(null);
    setRuntimeError(null);
  }, [creation.id, creation.version, focusN]);
  useEffect(() => setTab("preview"), [creation.id]);

  const latest = versions.length ? versions[versions.length - 1].n : creation.version;
  const shownN = viewN ?? latest;
  const shown = versions.find((v) => v.n === shownN);
  const content = draft ?? shown?.content ?? creation.content;
  const isLatest = shownN === latest;
  const staticErr = useMemo(() => cr.staticProblem(creation.type, content), [creation.type, content]);
  const problem = runtimeError ?? staticErr;

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return;
      const d = e.data as { pm?: string; message?: string; value?: number };
      if (d?.pm === "error") setRuntimeError((cur) => cur ?? String(d.message ?? "Error").slice(0, 300));
      else if (d?.pm === "height" && typeof d.value === "number") setHeight(Math.min(8000, Math.max(200, d.value)));
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const srcDoc = useMemo(() => (creation.type === "markdown" ? "" : cr.previewDoc(creation.type, content)), [creation.type, content, reloadKey]);

  const flash = (t: string) => {
    setNote(t);
    setTimeout(() => setNote(null), 2500);
  };

  const saveVersion = async (text: string) => {
    await cr.addVersion(creation.id, text, null, null);
    setDraft(null);
    setViewN(null);
    onChanged();
  };

  const exportAs = async (kind: "file" | "png") => {
    try {
      if (kind === "file") {
        const ext = cr.extFor(creation.type);
        const path = await saveDialog({ defaultPath: `${cr.safeName(creation.title)}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
        if (!path) return;
        await invoke("write_text_file", { path, contents: content });
        flash(`Saved .${ext}`);
      } else {
        let png: Uint8Array;
        if (creation.type === "svg") png = await cr.svgToPng(content);
        else if (creation.type === "html") png = await cr.htmlToPng(content, 1000, Math.min(4000, height));
        else png = await cr.htmlToPng(`<body style="padding:32px;font-size:16px;line-height:1.6">${mdRef.current?.innerHTML ?? ""}</body>`, 800, Math.min(4000, mdRef.current?.scrollHeight ?? 600));
        const path = await saveDialog({ defaultPath: `${cr.safeName(creation.title)}.png`, filters: [{ name: "PNG", extensions: ["png"] }] });
        if (!path) return;
        await invoke("write_binary_file", { path, bytes: Array.from(png) });
        flash("Saved .png");
      }
    } catch (e) {
      flash("Could not save: " + String(e).slice(0, 80));
    }
  };

  // Esc closes the viewer (unless a dialog or menu is open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId); // keeps events coming even over the preview frame
    const right = window.innerWidth;
    const move = (ev: PointerEvent) => onResize(right - ev.clientX);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      document.body.style.userSelect = "";
    };
    document.body.style.userSelect = "none";
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };

  const idx = versions.findIndex((v) => v.n === shownN);

  const errBtn = "!h-7 !text-err hover:!bg-err/10";

  return (
    <div className={"relative flex min-w-0 flex-1 py-2 pl-2 " + (full ? "pr-2" : "pr-2.5")}>
    <aside data-testid="creation-panel" data-full={full || undefined} className="pm-panel-in @container relative flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-dialog border border-line bg-bg shadow-dialog">
      <style>{`@keyframes pm-panel-in{from{opacity:0;transform:scale(.985)}}.pm-panel-in{animation:pm-panel-in 200ms ease-out both}@media (prefers-reduced-motion:reduce){.pm-panel-in{animation:none}}`}</style>
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line pl-4 pr-2">
        <IconTile size="sm"><TypeIcon type={creation.type} size={16} /></IconTile>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold leading-5 text-tx" data-testid="panel-title">{creation.title}</div>
          <div className="truncate text-[12px] leading-4 text-mu">
            {TYPE_LABEL[creation.type]}
            {versions.length <= 1 ? ` · version ${latest}` : ""}
          </div>
        </div>
        {versions.length > 1 && (
          <div className="flex h-8 shrink-0 items-center rounded-btn border border-line bg-el px-0.5 text-[12px] font-semibold text-mu" data-testid="version-nav">
            <IconBtn size="xs" tip="bottom" label="Previous version" disabled={idx <= 0} onClick={() => setViewN(versions[idx - 1].n)}>
              <ChevronLeft size={14} />
            </IconBtn>
            <span className="min-w-[3.75rem] text-center tabular-nums" data-testid="version-label">v{shownN} of {latest}</span>
            <IconBtn size="xs" tip="bottom" label="Next version" disabled={idx >= versions.length - 1} onClick={() => setViewN(versions[idx + 1].n)}>
              <ChevronRight size={14} />
            </IconBtn>
          </div>
        )}
        <div className="flex shrink-0 items-center">
          <IconBtn
            tip="bottom"
            label={copied ? "Copied" : "Copy"}
            onClick={() => {
              navigator.clipboard.writeText(content);
              play("copy");
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check size={16} className="text-ok" /> : <Copy size={16} />}
          </IconBtn>
          <Popover
            align="right"
            trigger={(toggle, open) => (
              <IconBtn testId="export-btn" tip="bottom" label="Export" active={open} onClick={toggle}>
                <Download size={16} />
              </IconBtn>
            )}
            className="w-56"
          >
            {(close) => (
              <>
                <MenuItem icon={<FileText size={15} />} label={`Save as .${cr.extFor(creation.type)}`} onClick={() => { close(); exportAs("file"); }} />
                <MenuItem icon={<ImageIcon size={15} />} label="Save as picture (.png)" onClick={() => { close(); exportAs("png"); }} />
              </>
            )}
          </Popover>
          <div className="mx-1 h-5 w-px bg-line" />
          <IconBtn testId="panel-close" tip="bottom" label="Close (Esc)" onClick={onClose}>
            <X size={17} />
          </IconBtn>
        </div>
      </div>

      <div className="flex h-12 shrink-0 items-center gap-2 px-4">
        <Segmented size="sm" value={tab} onChange={setTab} testIdPrefix="tab" options={[{ value: "preview", label: "Preview" }, { value: "code", label: "Code" }]} />
        <span
          data-testid="sandbox-note"
          title="The preview runs in a locked box: it cannot read your files, your chats or the internet."
          className="hidden items-center gap-1.5 whitespace-nowrap text-[12px] text-fa @[34rem]:flex"
        >
          <ShieldCheck size={13} />
          Isolated preview
        </span>
        <div className="flex-1" />
        {note && (
          <span className="animate-fade-in text-[12px] font-medium text-mu" data-testid="panel-note">
            {note}
          </span>
        )}
        {!isLatest && (
          <Button data-testid="restore-version" size="sm" variant="secondary" icon={<RotateCcw size={13} />} onClick={() => saveVersion(content)}>
            Restore this version
          </Button>
        )}
      </div>

      {problem && tab === "preview" && (
        <div data-testid="panel-problem" className="mx-4 mb-1 flex animate-fade-in flex-wrap items-center gap-2 rounded-ctl border border-err/25 bg-errs px-3 py-2 text-[13px] text-err">
          <AlertTriangle size={15} className="shrink-0" />
          <span className="min-w-0 flex-1 break-words leading-snug">{problem}</span>
          <div className="flex shrink-0 items-center gap-1">
            {canFix ? (
              <Button data-testid="panel-fix" size="sm" variant="danger" icon={<Sparkles size={13} />} onClick={() => onFix(creation.title, problem)}>
                Fix it
              </Button>
            ) : (
              <Button size="sm" variant="ghost" className={errBtn} onClick={onOpenChat}>
                Open its chat to fix
              </Button>
            )}
            <Button data-testid="panel-retry" size="sm" variant="ghost" className={errBtn} icon={<RefreshCw size={13} />} onClick={() => { setRuntimeError(null); setReloadKey((k) => k + 1); }}>
              Retry
            </Button>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-4 pt-2">
        {tab === "preview" ? (
          creation.type === "markdown" ? (
            <div ref={mdRef} data-testid="md-preview" className="prose max-w-none animate-fade-in rounded-card border border-line bg-el px-7 py-6 text-[15px]">
              <Markdown text={content} />
            </div>
          ) : (
            <iframe
              key={reloadKey}
              ref={frameRef}
              data-testid="creation-frame"
              title={creation.title}
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              {...({ csp: cr.PREVIEW_CSP } as Record<string, string>)}
              srcDoc={srcDoc}
              className="h-full min-h-[320px] w-full animate-fade-in rounded-card border border-line bg-white"
            />
          )
        ) : (
          <div className="flex h-full flex-col gap-3">
            <textarea
              data-testid="code-editor"
              spellCheck={false}
              value={content}
              readOnly={!isLatest}
              onChange={(e) => setDraft(e.target.value)}
              className="field min-h-[300px] w-full flex-1 !resize-none !rounded-card !bg-side !p-4 !text-[12.5px] !leading-relaxed read-only:!text-mu"
              style={{ fontFamily: "var(--font-mono, ui-monospace, monospace)" }}
            />
            <div className="flex min-h-8 items-center gap-2">
              <span className="text-[12px] text-mu">{isLatest ? "Edit the code yourself, or ask for changes in the chat." : "Older version (read only)."}</span>
              <div className="flex-1" />
              {draft !== null && (
                <>
                  <Button size="md" variant="ghost" onClick={() => setDraft(null)}>
                    Discard
                  </Button>
                  <Button data-testid="save-version" size="md" variant="primary" onClick={() => saveVersion(draft)}>
                    Save as new version
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
      {!full && <div
        data-testid="viewer-divider"
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize the chat"
        onPointerDown={startDrag}
        onDoubleClick={() => onResize(400)}
        className="absolute right-0 top-2 z-10 h-[calc(100%-1rem)] w-2.5 cursor-col-resize rounded-btn hover:bg-ac/30 active:bg-ac/40"
      />}
    </div>
  );
}
