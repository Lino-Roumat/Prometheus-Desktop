import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronRight, FileImage, FileText, Globe, Loader2, RotateCcw, Sparkles } from "./icons";
import { Button, IconTile } from "./ui";
import { blockProblem, type BlockRef, type CreationType, type ParsedBlock } from "../lib/creations";

export const TYPE_LABEL: Record<CreationType, string> = { html: "Web page", svg: "Picture", markdown: "Document" };

export function TypeIcon({ type, size = 18 }: { type: CreationType; size?: number }) {
  return type === "html" ? <Globe size={size} /> : type === "svg" ? <FileImage size={size} /> : <FileText size={size} />;
}

export interface CreationUi {
  refs: BlockRef[];
  busy: boolean;
  messageId: string;
  onOpen: (creationId: string, n: number) => void;
  onFix: (title: string, problem: string) => void;
  onRetry: () => void;
}

/** The small card that stands in for a creation block inside an answer. */
export function CreationCard({ block, idx, streaming, ui }: { block: ParsedBlock; idx: number; streaming?: boolean; ui?: CreationUi }) {
  const [pending, setPending] = useState<"fix" | "retry" | null>(null);
  const sawBusy = useRef(false);
  const busy = !!ui?.busy;
  // the card stays "in progress" until the new attempt has finished (or failed)
  useEffect(() => {
    if (!pending) return;
    if (busy) sawBusy.current = true;
    else if (sawBusy.current) {
      sawBusy.current = false;
      setPending(null);
    }
  }, [busy, pending]);
  const start = (kind: "fix" | "retry", run: () => void) => {
    if (pending || busy) return;
    sawBusy.current = false;
    setPending(kind);
    run();
  };
  const ref = ui?.refs.find((r) => r.message_id === ui.messageId && r.block_idx === idx);
  const writing = !!streaming && !block.closed;
  const problem = writing ? null : blockProblem(block);
  const lines = block.content ? block.content.split("\n").length : 0;
  const open = ref ? () => ui!.onOpen(ref.creation_id, ref.n) : undefined;
  return (
    <div
      data-testid="creation-card"
      className={`not-prose group/cc my-4 max-w-[30rem] animate-fade-in overflow-hidden rounded-card border bg-el transition-[border-color,box-shadow] duration-200 ${
        problem ? "border-err/35" : "border-line hover:border-line2 hover:shadow-card"
      }`}
    >
      <div
        className={`flex items-center gap-3 p-3 ${open ? "cursor-pointer" : ""}`}
        onClick={open}
        role={open ? "button" : undefined}
        tabIndex={open ? -1 : undefined}
      >
        <IconTile>{writing ? <Loader2 size={18} className="animate-spin" /> : <TypeIcon type={block.type} />}</IconTile>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold leading-5 text-tx" data-testid="creation-card-title">
            {block.title}
          </div>
          <div className="truncate text-[12.5px] leading-5 text-mu">
            {writing ? (
              <span className="shimmer-text">{`Writing… ${lines} ${lines === 1 ? "line" : "lines"}`}</span>
            ) : (
              `${TYPE_LABEL[block.type]}${ref ? ` · version ${ref.n}` : ""}`
            )}
          </div>
        </div>
        {ref && (
          <Button
            data-testid="creation-open"
            size="sm"
            variant="secondary"
            onClick={(e) => {
              e.stopPropagation();
              open!();
            }}
            className="pr-2"
          >
            Open <ChevronRight size={14} className="-ml-0.5 transition-transform duration-150 group-hover/cc:translate-x-0.5" />
          </Button>
        )}
      </div>
      {problem && (
        <div className="border-t border-err/20 bg-errs px-3 py-2.5 text-[13px] text-err" data-testid="creation-problem">
          <div className="flex items-start gap-2">
            {pending ? <Loader2 size={15} className="mt-[2px] shrink-0 animate-spin" /> : <AlertTriangle size={15} className="mt-[2px] shrink-0" />}
            <span className="min-w-0 flex-1 leading-snug" data-testid={pending ? "creation-progress" : undefined}>
              {pending === "fix" ? "Fixing it…" : pending === "retry" ? "Retrying…" : problem}
            </span>
          </div>
          {ui && (
            <div className="mt-2 flex items-center gap-1.5 pl-[23px]">
              <Button data-testid="creation-fix" size="sm" variant="danger" disabled={!!pending || busy} loading={pending === "fix"} icon={<Sparkles size={13} />} onClick={() => start("fix", () => ui.onFix(block.title, problem))}>
                {pending === "fix" ? "Fixing…" : "Fix it"}
              </Button>
              <Button data-testid="creation-retry" size="sm" variant="ghost" icon={<RotateCcw size={13} />} disabled={!!pending || busy} onClick={() => start("retry", ui.onRetry)} className="!text-err hover:!bg-err/10">
                {pending === "retry" ? "Retrying…" : "Retry"}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
