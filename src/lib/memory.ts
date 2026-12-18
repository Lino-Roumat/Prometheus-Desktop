import type { MascotState } from "./mascotMotion";
import { db, updateChat } from "./db";
import type { Chat, Message, Settings } from "./types";
import { parseCloud } from "./providers";
import { createMemoryStore } from "./memoryStore";
import { extractMemories, resolveMemoryRequest, currentMemories, memorySlot, memoryKeyForForget, matchingMemories, maySendMemory, mayUseMemory, memoryContext, memoryScope, relevantMemories, GLOBAL_SCOPE, type MemoryCommand } from "./memoryCore";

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
  if (!mayUseMemory(settings.memoryEnabled, chat.memory_disabled) || msg.role !== "user" || msg.memory_local || msg.attachments) return 0;
  const scope = memoryScope(chat.project_id);
  const candidates = extractMemories(msg.content);
  let saved = 0;
  if (candidates.length || edited) onActivity?.("memory");
  for (const candidate of candidates) if (await memoryStore.save(scope, candidate, msg.id, false, msg.created_at)) saved++;
  // Preserve all facts still present in an edited statement, not just the first.
  if (edited) await memoryStore.removeAutomaticSource(scope, msg.id, candidates.map(c => c.key));
  return saved;
}

/** Commands are resolved locally and never need a model. Forget remains available while disabled. */
export async function executeMemoryCommand(command: MemoryCommand, settings: Settings, chat: Chat, msg: Message, previous: Message[] = [], onActivity?: (state: MascotState) => void): Promise<string> {
  const enabled = mayUseMemory(settings.memoryEnabled, chat.memory_disabled);
  if (command.kind === "mode") {
    await updateChat({ id: chat.id, memory_disabled: command.enabled ? 0 : 1 });
    return command.enabled
      ? settings.memoryEnabled ? "Memory is enabled for this conversation." : "This conversation allows memory, but memory is disabled globally in Settings."
      : "Memory is disabled for this conversation. Existing saved memories are unchanged.";
  }
  if (command.kind === "status") {
    return `Memory is ${enabled ? "enabled" : "disabled"} for this conversation. To save a fact, say \"Remember that my name is Alex\" or use /remember my name is Alex. To update a named fact: /remember city: Paris. To remove it: /forget city. Use /remember global or /forget global inside projects for personal memory. /forget all memories clears only the selected scope. Use /memory list to review the selected scope. Manage remote sharing in Settings > Memory.`;
  }
  const scope = command.global ? GLOBAL_SCOPE : memoryScope(chat.project_id);
  const label = scope === GLOBAL_SCOPE ? "personal" : "project";
  if (command.kind === "list") {
    onActivity?.("searching");
    const rows = currentMemories(await memoryStore.list(scope));
    if (!rows.length) return `No saved ${label} memories.`;
    return `Saved ${label} memories (${rows.length}):\n\n` + rows.slice(0, 30).map((m) => "- " + m.value).join("\n") + (rows.length > 30 ? "\n\nShowing the 30 most recent." : "");
  }
  if (command.kind === "remember") {
    if (!enabled) return "Memory is disabled. Enable it in Settings > Memory and use /memory on for this conversation before saving.";
    const { facts, missing } = resolveMemoryRequest(command.text, previous, await memoryStore.list(scope), settings.displayName);
    if (!facts.length) return missing.length
      ? "I don't have a confirmed " + missing.join(" or ") + " to save. Tell me the fact directly and I'll save it across chats."
      : "Tell me a short fact you'd like to save across chats, for example: Remember that my name is Alex. Do not store passwords or API keys.";
    onActivity?.("memory");
    const saved: string[] = [];
    const failed: string[] = [];
    for (const fact of facts) {
      try {
        const changed = await memoryStore.save(scope, fact, msg.id, true);
        if (changed || (await memoryStore.list(scope)).some(m => m.key === fact.key && m.value === fact.value)) saved.push(fact.value);
        else failed.push(fact.key);
      } catch { failed.push(fact.key); }
    }
    const parts: string[] = [];
    if (saved.length) parts.push("Saved or updated your " + label + " memory locally.\n\n" + saved.map(v => "- " + v).join("\n"));
    if (failed.length) parts.push("Could not save: " + failed.join(", ") + ". Please try again.");
    if (missing.length) parts.push("I still need you to tell me your " + missing.join(" and ") + ".");
    return parts.join("\n\n");
  }
  if (/^all memories[.!]?$/i.test(command.text)) {
    onActivity?.("memory");
    const count = await memoryStore.clear(scope);
    return `Deleted ${count} saved ${label} memories. Existing chat messages are unchanged.`;
  }
  const matches = matchingMemories(await memoryStore.list(scope), command.text);
  if (matches.length > 1 && memoryKeyForForget(command.text) === "age" && matches.every(m => memorySlot(m) === "age")) {
    onActivity?.("memory");
    for (const match of matches) await memoryStore.remove(scope, match.key);
    return `Forgot that ${label} memory. Existing chat messages are unchanged.`;
  }
  if (matches.length !== 1) return matches.length ? "More than one memory matches. Specify its exact label or statement." : `No matching ${label} memory was found.`;
  onActivity?.("memory");
  await memoryStore.remove(scope, matches[0].key);
  return `Forgot that ${label} memory. Existing chat messages are unchanged.`;
}
