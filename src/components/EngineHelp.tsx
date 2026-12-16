import { openUrl } from "@tauri-apps/plugin-opener";
import { Download, ExternalLink, Play, RefreshCw, Terminal } from "./icons";
import { Mascot } from "./Mascot";
import { Button } from "./ui";

export type EngineHelpReason = "none" | "llama-down" | "llama-loading" | "no-models";

/** Shown on the chat screen when there is nothing to chat with yet. Calm: no engine is ever shown as an error. */
export function EngineHelp({
  reason,
  onSetupLlama,
  onStartLlama,
  onGetModels,
  onRetry,
}: {
  reason: EngineHelpReason;
  onSetupLlama: () => void;
  /** set when Prometheus knows how to start llama-server */
  onStartLlama?: () => void;
  onGetModels?: () => void;
  onRetry: () => void;
}) {
  const title =
    reason === "llama-down" ? "llama.cpp isn't running" : reason === "llama-loading" ? "llama.cpp is loading its model" : reason === "no-models" ? "No models yet" : "Connect an engine to start";
  const text =
    reason === "llama-down"
      ? onStartLlama
        ? "Start it here, and your model is ready to chat in a moment."
        : "Start llama-server, then press Check again. Or let Prometheus start it for you."
      : reason === "llama-loading"
        ? "Big models can take a minute. The chat opens as soon as it's ready."
        : reason === "no-models"
          ? "Ollama is running but has no models. Pick one to download, or use llama.cpp with a .gguf file."
          : "Prometheus chats with AI models that run on your PC. Use llama.cpp with any .gguf model file, or Ollama, which downloads models for you.";
  return (
    <div className="mx-auto mt-8 flex max-w-xl animate-rise-in items-start gap-4 rounded-card border border-line bg-el p-5 shadow-card" data-testid="engine-help" data-reason={reason}>
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-card bg-acs">
        <Mascot state={reason === "llama-loading" ? "thinking" : "sleeping"} size={40} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold text-tx">{title}</div>
        <p className="mt-1 text-[13.5px] leading-relaxed text-mu">{text}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {reason === "llama-down" && onStartLlama && (
            <Button variant="primary" icon={<Play size={15} />} onClick={onStartLlama} data-testid="help-start-llama">
              Start llama.cpp
            </Button>
          )}
          {reason !== "llama-loading" && (
            <Button variant={reason === "none" || (reason === "llama-down" && !onStartLlama) ? "primary" : "secondary"} icon={<Terminal size={15} />} onClick={onSetupLlama} data-testid="help-setup-llama">
              {reason === "none" ? "Set up llama.cpp" : "llama.cpp settings"}
            </Button>
          )}
          {reason === "no-models" && onGetModels && (
            <Button variant="primary" icon={<Download size={15} />} onClick={onGetModels}>
              Get a model
            </Button>
          )}
          {reason === "none" && (
            <Button variant="secondary" icon={<ExternalLink size={15} />} onClick={() => openUrl("https://ollama.com/download")} data-testid="help-get-ollama">
              Use Ollama
            </Button>
          )}
          <Button variant="ghost" icon={<RefreshCw size={15} />} onClick={onRetry} data-testid="help-retry">
            Check again
          </Button>
        </div>
      </div>
    </div>
  );
}
