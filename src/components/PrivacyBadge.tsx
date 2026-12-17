import { Cloud, ShieldAlert, ShieldCheck } from "./icons";
import type { Privacy } from "../lib/providers";

/** Says where the words of this chat go: only this PC, another computer, or a cloud provider. */
export function PrivacyBadge({ privacy }: { privacy: Privacy }) {
  const mode = privacy.mode;
  // Comet: a quiet label when everything stays on this PC; colour (plus the cloud icon and words) only when it does not.
  const tone = mode === "device" || mode === "local-server" ? "text-mu hover:bg-hover hover:text-tx" : "bg-warns text-warn";
  const icon = mode === "device" ? <ShieldCheck size={14} /> : mode === "cloud" ? <Cloud size={14} /> : <ShieldAlert size={14} />;
  const label = mode === "device" ? "Private" : mode === "cloud" ? `Cloud · ${privacy.provider}` : mode === "lan" ? "Remote model" : "Your server";
  return (
    <div className="group/priv relative">
      <div data-testid="privacy-badge" data-mode={mode} tabIndex={0} className={`flex h-7 max-w-[240px] cursor-default items-center gap-1.5 rounded-btn px-2 text-[12.5px] font-medium ${tone}`}>
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="pointer-events-none absolute right-0 top-full z-40 mt-2 w-80 translate-y-1 rounded-menu border border-line bg-el p-3.5 text-[13px] leading-relaxed opacity-0 shadow-pop transition-[opacity,transform] duration-200 group-hover/priv:translate-y-0 group-hover/priv:opacity-100 group-hover/priv:delay-300 group-focus-within/priv:opacity-100">
        {mode === "device" && (
          <>
            <div className="mb-1 font-semibold text-tx">Nothing leaves this PC</div>
            <p className="text-mu">Your chats are saved only on this computer, and the AI runs in {privacy.mode === "device" && privacy.engine ? privacy.engine : "an engine"} on this computer. No account, no cloud.</p>
          </>
        )}
        {mode === "lan" && (
          <>
            <div className="mb-1 font-semibold text-tx">Using a model on another computer</div>
            <p className="text-mu">Your messages are sent to {privacy.address}. You can change this in Settings.</p>
          </>
        )}
        {mode === "local-server" && (
          <>
            <div className="mb-1 font-semibold text-tx">Using {privacy.provider} on this computer</div>
            <p className="text-mu">This model runs on a server on your own computer. Your messages stay on this PC.</p>
          </>
        )}
        {mode === "cloud" && (
          <>
            <div className="mb-1 font-semibold text-tx">This chat uses the cloud</div>
            <p className="text-mu">
              Your messages, pictures, files and any knowledge passages used in this chat are sent over the internet to {privacy.provider} to get an answer. {privacy.provider} handles them under its own terms. Your chats are still saved only on this computer. Pick a model on this PC (llama.cpp or Ollama) to keep everything local.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
