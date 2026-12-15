import { openUrl } from "@tauri-apps/plugin-opener";
import { RefreshCw } from "./icons";

export function OllamaHelp({ reason, onRetry, onGetModels }: { reason: "offline" | "no-models"; onRetry: () => void; onGetModels?: () => void }) {
  return (
    <div className="mx-auto mt-6 max-w-xl rounded-xl border border-ember-500/40 bg-ember-500/10 p-5 text-sm">
      {reason === "offline" ? (
        <>
          <div className="mb-1 font-semibold">Prometheus can't find Ollama</div>
          <p className="mb-3 text-zinc-600 dark:text-zinc-300">
            Ollama runs your AI models. Make sure it is open (look for the llama icon near the clock). If it isn't
            installed, download it, install it, then click Retry.
          </p>
          <div className="flex gap-2">
            <button onClick={() => openUrl("https://ollama.com/download")} className="rounded-lg bg-ember-500 px-3 py-1.5 font-medium text-white hover:bg-ember-400">
              Download Ollama
            </button>
            <button onClick={onRetry} className="flex items-center gap-1.5 rounded-lg border border-zinc-400/50 px-3 py-1.5 hover:bg-zinc-500/10">
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="mb-1 font-semibold">No models installed yet</div>
          <p className="mb-3 text-zinc-600 dark:text-zinc-300">
            Models are the AI brains Prometheus talks to. Pick one and Prometheus downloads it for you.
          </p>
          <div className="flex gap-2">
            {onGetModels && (
              <button onClick={onGetModels} className="pm-btn rounded-lg bg-ember-500 px-3 py-1.5 font-medium text-white hover:bg-ember-400">
                Get a model
              </button>
            )}
          <button onClick={onRetry} className="flex items-center gap-1.5 rounded-lg border border-zinc-400/50 px-3 py-1.5 hover:bg-zinc-500/10">
            <RefreshCw size={14} /> Retry
          </button>
          </div>
        </>
      )}
    </div>
  );
}
