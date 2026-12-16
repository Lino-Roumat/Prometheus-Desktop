import { openUrl } from "@tauri-apps/plugin-opener";
import { Cpu, Download, RefreshCw } from "./icons";
import { Mascot } from "./Mascot";
import { Button } from "./ui";

export function OllamaHelp({ reason, onRetry, onGetModels, onAddServer }: { reason: "offline" | "no-models"; onRetry: () => void; onGetModels?: () => void; onAddServer?: () => void }) {
  const offline = reason === "offline";
  return (
    <div className="mx-auto mt-8 flex max-w-xl animate-rise-in items-start gap-4 rounded-card border border-line bg-el p-5 shadow-card" data-testid="ollama-help">
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-card bg-acs">
        <Mascot state={offline ? "error" : "sleeping"} size={40} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold text-tx">{offline ? "Prometheus can't find Ollama" : "No models installed yet"}</div>
        <p className="mt-1 text-[13.5px] leading-relaxed text-mu">
          {offline
            ? "Ollama runs your AI models. Make sure it is open (look for the llama icon near the clock). If it isn't installed, download it, install it, then click Retry."
            : "Models are the AI brains Prometheus talks to. Pick one and Prometheus downloads it for you."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {offline ? (
            <Button variant="primary" icon={<Download size={15} />} onClick={() => openUrl("https://ollama.com/download")}>
              Download Ollama
            </Button>
          ) : (
            onGetModels && (
              <Button variant="primary" icon={<Download size={15} />} onClick={onGetModels}>
                Get a model
              </Button>
            )
          )}
          {onAddServer && (
            <Button variant="secondary" icon={<Cpu size={15} />} onClick={onAddServer} data-testid="help-llama-server">
              Use a Llama server instead
            </Button>
          )}
          <Button variant="ghost" icon={<RefreshCw size={15} />} onClick={onRetry}>
            Retry
          </Button>
        </div>
      </div>
    </div>
  );
}
