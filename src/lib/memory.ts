import type { MascotState } from "./mascotMotion";
import { db, updateChat } from "./db";
import type { Chat, Message, Settings } from "./types";
import { parseCloud } from "./providers";
import { createMemoryStore } from "./memoryStore";
import { extractMemory, matchingMemories, maySendMemory, mayUseMemory, memoryContext, memoryScope, relevantMemories, GLOBAL_SCOPE, type MemoryCommand } from "./memoryCore";

export const memoryStore = createMemoryStore(db);
function endpointFor(settings: Settings, model: string) {
  // Ollama can also proxy models with an explicit cloud tag from its local server.
  if (/(?:^|[:-])cloud$/i.test(model)) return "https://remote-model.invalid";
  const cloud = parseCloud(model);
  return cloud ? settings.providers.find((p) => p.id === cloud.providerId)?.baseUrl ?? null : settings.ollamaUrl;
}
export function canInjectMemory(settings: Settings, chat: Chat, model: string) {
  return maySendMemory(settings.memoryEnabled, chat.memory_disabled, endpointFor(settings, model), settings.memoryAllowRemote);
}
export async function collectMemoryContext(settings: Settings, chat: Chat, model: string, history: Message[]) {
  if (!canInjectMemory(settings, chat, model)) return "";
  const query = [...history].reverse().find((m) => m.role === "user" && !m.memory_local)?.content ?? "";
  const candidates = await memoryStore.candidates(chat.project_id);
  const knownSources = new Set(history.map((m) => m.id));
  const context = relevantMemories(candidates, query, chat.project_id, knownSources);
  // Very small configured contexts receive an even smaller budget.
  return memoryContext(context, Math.min(800, Math.floor(settings.numCtx / 4)));
}

export async function rememberStatement(settings: Settings, chat: Chat, msg: Message, edited = false, onActivity?: (state: MascotState) => void) {
  if (!mayUseMemory(settings.memoryEnabled, chat.memory_disabled) || msg.role !== "user" || msg.memory_local || msg.attachments) return;
  const scope = memoryScope(chat.project_id);
  const candidate = extractMemory(msg.content);
  if (candidate) { onActivity?.("memory"); await memoryStore.save(scope, candidate, msg.id, false, msg.created_at); }
  // Do not remove the previous record until a replacement has been saved successfully.
  if (edited) { onActivity?.("memory"); await memoryStore.removeAutomaticSource(scope, msg.id, candidate?.key ?? null); }
}

/** Commands are resolved locally and never need a model. Forget remains available while disabled. */
export async function executeMemoryCommand(command: MemoryCommand, settings: Settings, chat: Chat, msg: Message, onActivity?: (state: MascotState) => void): Promise<string> {
  const enabled = mayUseMemory(settings.memoryEnabled, chat.memory_disabled);
  if (command.kind === "mode") {
    await updateChat({ id: chat.id, memory_disabled: command.enabled ? 0 : 1 });
    return command.enabled
      ? settings.memoryEnabled ? "Memory is enabled for this conversation." : "This conversation allows memory, but memory is disabled globally in Settings."
      : "Memory is disabled for this conversation. Existing saved memories are unchanged.";
  }
  if (command.kind === "status") {
    return `Memory is ${enabled ? "enabled" : "disabled"} for this conversation. To save a fact: /remember my name is Alex. To update a named fact: /remember city: Paris. To remove it: /forget city. Use /remember global or /forget global inside projects for personal memory. /forget all memories clears only the selected scope. Use /memory list to review the selected scope. Manage remote sharing in Settings > Memory.`;
  }
  const scope = command.global ? GLOBAL_SCOPE : memoryScope(chat.project_id);
  const label = scope === GLOBAL_SCOPE ? "personal" : "project";
  if (command.kind === "list") {
    onActivity?.("searching");
    const rows = await memoryStore.list(scope);
    if (!rows.length) return `No saved ${label} memories.`;
    return `Saved ${label} memories (${rows.length}):\n\n` + rows.slice(0, 30).map((m) => "- " + m.value).join("\n") + (rows.length > 30 ? "\n\nShowing the 30 most recent." : "");
  }
  if (command.kind === "remember") {
    if (!enabled) return "Memory is disabled. Enable it in Settings > Memory and use /memory on for this conversation before saving.";
    const candidate = extractMemory(command.text, true);
    if (!candidate) return "I couldn't safely save that memory. Use one short fact or a named entry such as /remember hobby: chess. Do not store passwords or API keys.";
    onActivity?.("memory");
    const changed = await memoryStore.save(scope, candidate, msg.id, true);
    return changed ? `Saved or updated your ${label} memory locally.` : "That memory is already saved.";
  }
  if (/^all memories[.!]?$/i.test(command.text)) {
    onActivity?.("memory");
    const count = await memoryStore.clear(scope);
    return `Deleted ${count} saved ${label} memories. Existing chat messages are unchanged.`;
  }
  const matches = matchingMemories(await memoryStore.list(scope), command.text);
  if (matches.length !== 1) return matches.length ? "More than one memory matches. Specify its exact label or statement." : `No matching ${label} memory was found.`;
  onActivity?.("memory");
  await memoryStore.remove(scope, matches[0].key);
  return `Forgot that ${label} memory. Existing chat messages are unchanged.`;
}
