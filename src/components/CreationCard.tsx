import { AlertTriangle, FileImage, FileText, Globe, Loader2, RotateCcw, Sparkles } from "./icons";
import { IconTile } from "./PageHeader";
import { blockProblem, type BlockRef, type CreationType, type ParsedBlock } from "../lib/creations";

export const TYPE_LABEL: Record<CreationType, string> = { html: "Web page", svg: "Picture", markdown: "Document" };

export function TypeIcon({ type, size = 18 }: { type: CreationType; size?: number }) {
  return type === "html" ? <Globe size={size} /> : type === "svg" ? <FileImage size={size} /> : <FileText size={size} />;
}

export interface CreationUi {
  refs: BlockRef[];
  messageId: string;
  onOpen: (creationId: string, n: number) => void;
  onFix: (title: string, problem: string) => void;
  onRetry: () => void;
}

/** The small card that stands in for a creation block inside an answer. */
export function CreationCard({ block, idx, streaming, ui }: { block: ParsedBlock; idx: number; streaming?: boolean; ui?: CreationUi }) {
  const ref = ui?.refs.find((r) => r.message_id === ui.messageId && r.block_idx === idx);
  const writing = !!streaming && !block.closed;
  const problem = writing ? null : blockProblem(block);
  const lines = block.content ? block.content.split("\n").length : 0;
  return (
    <div
      data-testid="creation-card"
      className="not-prose my-3 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-800/60"
    >
      <div className="flex items-center gap-3">
        <IconTile>{writing ? <Loader2 size={18} className="animate-spin" /> : <TypeIcon type={block.type} />}</IconTile>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold" data-testid="creation-card-title">{block.title}</div>
          <div className="text-xs text-zinc-500">
            {writing ? `Writing… ${lines} ${lines === 1 ? "line" : "lines"}` : `${TYPE_LABEL[block.type]}${ref ? ` · version ${ref.n}` : ""}`}
          </div>
        </div>
        {ref && (
          <button
            data-testid="creation-open"
            onClick={() => ui!.onOpen(ref.creation_id, ref.n)}
            className="rounded-full border border-zinc-300 px-3.5 py-1 text-[13px] font-medium hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-700"
          >
            Open
          </button>
        )}
      </div>
      {problem && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-500" data-testid="creation-problem">
          <AlertTriangle size={15} className="shrink-0" />
          <span className="flex-1">{problem}</span>
          {ui && (
            <>
              <button data-testid="creation-fix" onClick={() => ui.onFix(block.title, problem)} className="flex items-center gap-1 rounded-full bg-red-500 px-3 py-0.5 text-xs font-semibold text-white hover:bg-red-600">
                <Sparkles size={12} /> Fix it
              </button>
              <button data-testid="creation-retry" onClick={ui.onRetry} className="flex items-center gap-1 rounded-full border border-red-500/50 px-3 py-0.5 text-xs font-semibold hover:bg-red-500/10">
                <RotateCcw size={12} /> Retry
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
