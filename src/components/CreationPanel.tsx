import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
}: {
  creation: cr.Creation;
  focusN: number | null;
  canFix: boolean;
  onFix: (title: string, problem: string) => void;
  onClose: () => void;
  onChanged: () => void;
  onOpenChat: () => void;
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
  const areaRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [position, setPosition] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const gesture = useRef<{ pointerId: number; x: number; y: number; rect: { x: number; y: number; w: number; h: number }; resize: boolean } | null>(null);

  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const measure = () => setArea({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Fit the floating window to the available content area, even during desktop resizing.
  const w = Math.min(area.w, position?.w ?? Math.min(1040, area.w * .92));
  const h = Math.min(area.h, position?.h ?? Math.min(740, area.h * .92));
  const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max));
  const rect = { x: clamp(position?.x ?? (area.w - w) / 2, area.w - w), y: clamp(position?.y ?? (area.h - h) / 2, area.h - h), w, h };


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

  const startGesture = (e: React.PointerEvent<HTMLElement>, resize: boolean) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, rect, resize };
  };
  const moveGesture = (e: React.PointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (g.resize) {
      const maxW = area.w - g.rect.x, maxH = area.h - g.rect.y;
      setPosition({ ...g.rect, w: Math.min(maxW, Math.max(Math.min(400, maxW), g.rect.w + dx)), h: Math.min(maxH, Math.max(Math.min(240, maxH), g.rect.h + dy)) });
    } else {
      setPosition({ ...g.rect, x: clamp(g.rect.x + dx, area.w - g.rect.w), y: clamp(g.rect.y + dy, area.h - g.rect.h) });
    }
  };
  const endGesture = () => { gesture.current = null; };

  const idx = versions.findIndex((v) => v.n === shownN);

  const errBtn = "!h-7 !text-err hover:!bg-err/10";

  return (
    <div ref={areaRef} className="pointer-events-none absolute inset-3 z-10" data-testid="creation-window-area">
    <aside data-testid="creation-panel" aria-label={`Creation: ${creation.title}`} style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} className="pm-panel-in @container pointer-events-auto absolute flex min-h-0 min-w-0 flex-col overflow-hidden rounded-dialog border border-line bg-bg shadow-dialog">
      <style>{`@keyframes pm-panel-in{from{opacity:0;transform:scale(.985)}}.pm-panel-in{animation:pm-panel-in 200ms ease-out both}@media (prefers-reduced-motion:reduce){.pm-panel-in{animation:none}}`}</style>
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line pl-4 pr-2">
        <IconTile size="sm"><TypeIcon type={creation.type} size={16} /></IconTile>
        <div data-testid="creation-drag" title="Drag to move · double-click to reset size" onPointerDown={(e) => startGesture(e, false)} onPointerMove={moveGesture} onLostPointerCapture={endGesture} onDoubleClick={() => setPosition(null)} className="min-w-0 flex-1 cursor-move select-none touch-none">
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

      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 px-4 py-1">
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
              className="h-full min-h-0 w-full animate-fade-in rounded-card border border-line bg-white"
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
              className="field min-h-0 w-full flex-1 !resize-none !rounded-card !bg-side !p-4 !text-[12.5px] !leading-relaxed read-only:!text-mu"
              style={{ fontFamily: "var(--font-mono, ui-monospace, monospace)" }}
            />
            <div className="flex min-h-8 flex-wrap items-center gap-2">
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
      <div data-testid="creation-resize" aria-hidden="true" title="Drag to resize" onPointerDown={(e) => startGesture(e, true)} onPointerMove={moveGesture} onLostPointerCapture={endGesture} className="absolute bottom-0 right-0 z-10 flex h-5 w-5 cursor-nwse-resize touch-none items-center justify-center rounded-tl-btn text-fa hover:bg-hover hover:text-tx">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M3 10 10 3M7 10 10 7" /></svg>
      </div>
    </aside>
    </div>
  );
}
