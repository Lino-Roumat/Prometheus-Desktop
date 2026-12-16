import { ShieldAlert, ShieldCheck } from "./icons";

export function PrivacyBadge({ ollamaUrl }: { ollamaUrl: string }) {
  let local = true;
  try {
    const h = new URL(ollamaUrl).hostname;
    local = h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
  } catch {
    /* keep local */
  }
  return (
    <div className="group/priv relative">
      <div
        tabIndex={0}
        className={`flex h-7 cursor-default items-center gap-1.5 rounded-pill px-2.5 text-[12px] font-semibold ${
          local ? "bg-oks text-ok" : "bg-warns text-warn"
        }`}
      >
        {local ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
        {local ? "Private" : "Remote model"}
      </div>
      <div className="pointer-events-none absolute right-0 top-full z-40 mt-2 w-72 translate-y-1 rounded-menu border border-line bg-el p-3.5 text-[13px] leading-relaxed opacity-0 shadow-pop transition-[opacity,transform] duration-200 group-hover/priv:translate-y-0 group-hover/priv:opacity-100 group-hover/priv:delay-300 group-focus-within/priv:opacity-100">
        {local ? (
          <>
            <div className="mb-1 font-semibold text-tx">Nothing leaves this PC</div>
            <p className="text-mu">
              Your chats are saved only on this computer, and the AI runs in Ollama on this computer. No account, no cloud.
            </p>
          </>
        ) : (
          <>
            <div className="mb-1 font-semibold text-tx">Using a model on another computer</div>
            <p className="text-mu">Your messages are sent to {ollamaUrl}. You can change this in Settings.</p>
          </>
        )}
      </div>
    </div>
  );
}
