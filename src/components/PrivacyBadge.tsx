import { ShieldAlert, ShieldCheck } from "lucide-react";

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
        className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
          local ? "bg-emerald-500/10 text-emerald-500" : "bg-amber-500/10 text-amber-500"
        }`}
      >
        {local ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
        {local ? "Private" : "Remote model"}
      </div>
      <div className="pointer-events-none absolute right-0 top-full z-40 mt-2 w-72 rounded-xl border border-zinc-200 bg-white p-3 text-sm opacity-0 shadow-2xl transition group-hover/priv:opacity-100 dark:border-zinc-700 dark:bg-zinc-800">
        {local ? (
          <>
            <div className="mb-1 font-medium">Nothing leaves this PC</div>
            <p className="text-zinc-500">
              Your chats are saved only on this computer, and the AI runs in Ollama on this computer. No account, no cloud.
            </p>
          </>
        ) : (
          <>
            <div className="mb-1 font-medium">Using a model on another computer</div>
            <p className="text-zinc-500">Your messages are sent to {ollamaUrl}. You can change this in Settings.</p>
          </>
        )}
      </div>
    </div>
  );
}
