import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Copy, Download, RefreshCw, RotateCcw, Sparkles, X } from "./icons";
import { Markdown } from "./Markdown";
import { MenuItem, Popover } from "./ui";
import { TYPE_LABEL, TypeIcon } from "./CreationCard";
import * as cr from "../lib/creations";

/** Side panel: Preview and Code tabs, version history, export. The preview runs in a locked sandbox. */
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

  const idx = versions.findIndex((v) => v.n === shownN);

  return (
    <aside data-testid="creation-panel" className="flex h-full w-[46%] min-w-[340px] max-w-[780px] shrink-0 flex-col border-l border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-zinc-200 px-3 dark:border-zinc-800">
        <span className="text-ember-500"><TypeIcon type={creation.type} size={16} /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold" data-testid="panel-title">{creation.title}</div>
          <div className="text-[11px] text-zinc-500">{TYPE_LABEL[creation.type]}</div>
        </div>
        {versions.length > 1 && (
          <div className="flex items-center text-xs text-zinc-500" data-testid="version-nav">
            <button aria-label="Older version" disabled={idx <= 0} onClick={() => setViewN(versions[idx - 1].n)} className="rounded p-1 hover:bg-zinc-200 disabled:opacity-30 dark:hover:bg-zinc-800"><ChevronLeft size={14} /></button>
            <span className="tabular-nums" data-testid="version-label">v{shownN} of {latest}</span>
            <button aria-label="Newer version" disabled={idx >= versions.length - 1} onClick={() => setViewN(versions[idx + 1].n)} className="rounded p-1 hover:bg-zinc-200 disabled:opacity-30 dark:hover:bg-zinc-800"><ChevronRight size={14} /></button>
          </div>
        )}
        <button
          aria-label="Copy"
          title="Copy"
          onClick={() => {
            navigator.clipboard.writeText(content);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>
        <Popover
          align="right"
          trigger={(toggle) => (
            <button data-testid="export-btn" aria-label="Export" title="Save or export" onClick={toggle} className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800">
              <Download size={15} />
            </button>
          )}
          className="w-52"
        >
          {(close) => (
            <>
              <MenuItem label={`Save as .${cr.extFor(creation.type)}`} onClick={() => { close(); exportAs("file"); }} />
              <MenuItem label="Save as picture (.png)" onClick={() => { close(); exportAs("png"); }} />
            </>
          )}
        </Popover>
        <button aria-label="Close panel" data-testid="panel-close" onClick={onClose} className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"><X size={16} /></button>
      </div>

      <div className="flex shrink-0 items-center gap-1 px-3 pt-2">
        {(["preview", "code"] as const).map((t) => (
          <button
            key={t}
            data-testid={`tab-${t}`}
            onClick={() => setTab(t)}
            className={`rounded-full px-3.5 py-1 text-[13px] font-medium ${tab === t ? "bg-zinc-200 text-zinc-900 dark:bg-zinc-700 dark:text-zinc-100" : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}
          >
            {t === "preview" ? "Preview" : "Code"}
          </button>
        ))}
        <div className="flex-1" />
        {note && <span className="text-xs text-zinc-500" data-testid="panel-note">{note}</span>}
        {!isLatest && (
          <button data-testid="restore-version" onClick={() => saveVersion(content)} className="flex items-center gap-1 rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800">
            <RotateCcw size={12} /> Restore this version
          </button>
        )}
      </div>

      {problem && tab === "preview" && (
        <div data-testid="panel-problem" className="mx-3 mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-500">
          <AlertTriangle size={15} className="shrink-0" />
          <span className="min-w-0 flex-1 break-words">{problem}</span>
          {canFix ? (
            <button data-testid="panel-fix" onClick={() => onFix(creation.title, problem)} className="flex items-center gap-1 rounded-full bg-red-500 px-3 py-0.5 text-xs font-semibold text-white hover:bg-red-600">
              <Sparkles size={12} /> Fix it
            </button>
          ) : (
            <button onClick={onOpenChat} className="rounded-full border border-red-500/50 px-3 py-0.5 text-xs font-semibold hover:bg-red-500/10">Open its chat to fix</button>
          )}
          <button data-testid="panel-retry" onClick={() => { setRuntimeError(null); setReloadKey((k) => k + 1); }} className="flex items-center gap-1 rounded-full border border-red-500/50 px-3 py-0.5 text-xs font-semibold hover:bg-red-500/10">
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto p-3">
        {tab === "preview" ? (
          creation.type === "markdown" ? (
            <div ref={mdRef} data-testid="md-preview" className="prose prose-zinc max-w-none rounded-xl border border-zinc-200 p-5 text-[15px] dark:prose-invert dark:border-zinc-700">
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
              className="h-full min-h-[320px] w-full rounded-xl border border-zinc-200 bg-white dark:border-zinc-700"
            />
          )
        ) : (
          <div className="flex h-full flex-col gap-2">
            <textarea
              data-testid="code-editor"
              spellCheck={false}
              value={content}
              readOnly={!isLatest}
              onChange={(e) => setDraft(e.target.value)}
              className="min-h-[300px] w-full flex-1 resize-none rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-[12.5px] leading-relaxed outline-none focus:border-ember-400 dark:border-zinc-700 dark:bg-zinc-950"
              style={{ fontFamily: "var(--font-mono, ui-monospace, monospace)" }}
            />
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500">{isLatest ? "Edit the code yourself, or ask for changes in the chat." : "Older version (read only)."}</span>
              <div className="flex-1" />
              {draft !== null && (
                <>
                  <button onClick={() => setDraft(null)} className="rounded-full px-3 py-1 text-[13px] hover:bg-zinc-200 dark:hover:bg-zinc-800">Discard</button>
                  <button data-testid="save-version" onClick={() => saveVersion(draft)} className="pm-btn rounded-full bg-ember-500 px-4 py-1 text-[13px] font-semibold hover:bg-ember-600" style={{ color: "var(--pm-act, #fff)" }}>
                    Save as new version
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
