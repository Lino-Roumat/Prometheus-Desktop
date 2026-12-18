import type { MascotState } from "./mascotMotion";
import { db, updateChat, uid } from "./db";
import type { Chat, Message, Settings } from "./types";
import { parseCloud } from "./providers";
import { ollamaCancel, ollamaChat, type StreamEvent } from "./ollama";
import { createMemoryStore } from "./memoryStore";
import {
  extractMemories, extractionMessages, forgetsEverything, looksPersonal, matchingMemories, maySendMemory, mayUseMemory,
  memoryBudget, memoryContext, memoryScope, parseExtraction, relevantMemories, resolveFacts, similarity, type MemoryHistory, GLOBAL_SCOPE, type Memory, type MemoryCommand, type MemoryInput,
} from "./memoryCore";

export const memoryStore = createMemoryStore(db);

/** Where this model actually runs, to decide whether saved facts may be sent to it. */
function endpointFor(settings: Settings, model: string) {
  // Ollama can proxy models with an explicit cloud tag from its local server.
  if (/(?:^|[:-])cloud$/i.test(model)) return "https://remote-model.invalid";
  const cloud = parseCloud(model);
  return cloud ? settings.providers.find((p) => p.id === cloud.providerId)?.baseUrl ?? null : settings.ollamaUrl;
}
export function canInjectMemory(settings: Settings, chat: Chat, model: string) {
  return maySendMemory(settings.memoryEnabled, chat.memory_disabled, endpointFor(settings, model), settings.memoryAllowRemote);
}

/** The short "what you know about the user" note for this turn, or "" when memory may not be used. */
export async function collectMemoryContext(settings: Settings, chat: Chat, model: string, history: Message[]) {
  if (!canInjectMemory(settings, chat, model)) return "";
  const users = history.filter((m) => m.role === "user" && !m.memory_local);
  // The latest message decides; the one before helps with short follow-ups ("and for dinner?").
  const query = users.slice(-2).map((m) => m.content.slice(0, 1500)).reverse().join("\n");
  const candidates = await memoryStore.candidates(chat.project_id);
  if (!candidates.length) return "";
  const picked = relevantMemories(candidates, query, chat.project_id, new Set(history.map((m) => m.id)));
  const text = memoryContext(picked, memoryBudget(settings.numCtx));
  if (text) void memoryStore.markUsed(picked.map((m) => m.id)).catch(() => {});
  return text;
}

/** Instant rule-based notes from the message just sent. Returns the facts it saved. */
export async function rememberStatement(settings: Settings, chat: Chat, msg: Message, edited = false, onActivity?: (state: MascotState) => void): Promise<string[]> {
  if (!mayUseMemory(settings.memoryEnabled, chat.memory_disabled) || msg.role !== "user" || msg.memory_local) return [];
  const facts = extractMemories(msg.content);
  const saved: string[] = [];
  if (facts.length || edited) onActivity?.("memory");
  for (const fact of facts) {
    const scope = scopeFor(fact, chat, false);
    const r = await memoryStore.remember(scope, fact, { source: "auto", messageId: msg.id, chatId: chat.id, timestamp: msg.created_at });
    if (r.status === "added" || r.status === "updated") saved.push(fact.value);
  }
  if (edited) {
    for (const scope of new Set([GLOBAL_SCOPE, memoryScope(chat.project_id)])) await memoryStore.removeAutomaticSource(scope, msg.id, facts.map((f) => f.key));
  }
  return saved;
}
/** Personal facts belong to the person everywhere; only project facts stay inside the project. */
function scopeFor(fact: MemoryInput, chat: Chat, aboutProject: boolean) {
  if (!chat.project_id) return GLOBAL_SCOPE;
  return aboutProject || fact.category === "work" ? memoryScope(chat.project_id) : GLOBAL_SCOPE;
}

// ---------------------------------------------------------------------------------------------
// The model note-taker. Runs after an answer, with the model already loaded, and is cancelled as soon as
// the person sends something else so it never slows the chat down.
// ---------------------------------------------------------------------------------------------
let running: { requestId: string; cancelled: boolean } | null = null;
export function cancelMemoryLearning() {
  if (!running) return;
  running.cancelled = true;
  void ollamaCancel(running.requestId).catch(() => {});
  running = null;
}
export const smartLearning = (settings: Settings) => settings.memoryLearning !== "basic";

export async function learnWithModel(
  settings: Settings, chat: Chat, msg: Message, model: string, projectName: string | null,
  opts: { numCtx: number; baseUrl: string; thinking?: boolean | string; already?: string[] },
): Promise<string[]> {
  if (!smartLearning(settings) || !mayUseMemory(settings.memoryEnabled, chat.memory_disabled) || msg.role !== "user" || msg.memory_local) return [];
  if (!looksPersonal(msg.content)) return [];
  // The note-taker sees saved facts, so it follows the same rule as recall: local models, or remote ones the person allowed.
  if (!canInjectMemory(settings, chat, model)) return [];
  cancelMemoryLearning();
  const job = { requestId: "memory-" + uid(), cancelled: false };
  running = job;
  try {
    const candidates = await memoryStore.candidates(chat.project_id);
    const related = [...candidates]
      .map((m) => ({ m, s: similarity(m.value + " " + m.key.replace(/[:-]/g, " "), msg.content) + (m.pinned ? 0 : 0.01) }))
      .sort((a, b) => b.s - a.s || b.m.updated_at - a.m.updated_at)
      .slice(0, 12).map((x) => x.m);
    const { system, user, ids } = extractionMessages(msg.content, related, projectName);
    let raw = "";
    const done = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => { void ollamaCancel(job.requestId).catch(() => {}); resolve(false); }, 60_000);
      const finish = (ok: boolean) => { clearTimeout(timer); resolve(ok); };
      ollamaChat(
        { requestId: job.requestId, baseUrl: opts.baseUrl, model, messages: [{ role: "system", content: system }, { role: "user", content: user }], temperature: 0, numCtx: opts.numCtx, ...(opts.thinking !== undefined ? { thinking: opts.thinking } : {}) },
        (e: StreamEvent) => {
          if (job.cancelled) return;
          if (e.type === "token") {
            raw += e.text;
            // A runaway answer is not a memory update; stop paying for it.
            if (raw.length > 2500) { void ollamaCancel(job.requestId).catch(() => {}); finish(false); }
          } else if (e.type === "done") finish(true);
          else if (e.type === "error" || e.type === "cancelled") finish(false);
        },
      ).catch(() => finish(false));
    });
    if (!done || job.cancelled) return [];
    const protectedIds = new Set(related.filter((m) => m.pinned || m.source === "explicit" || m.source === "manual").map((m) => m.id));
    const ops = parseExtraction(raw, ids, protectedIds);
    const saved: string[] = [];
    const already = new Set((opts.already ?? []).map((v) => v.toLowerCase()));
    for (const op of ops) {
      if (job.cancelled) break;
      try {
        if (op.op === "delete") {
          const target = related.find((m) => m.id === op.id);
          if (target && !protectedIds.has(target.id)) { await memoryStore.remove(target.id); saved.push("Forgot: " + target.value); }
        } else if (op.op === "update") {
          const target = related.find((m) => m.id === op.id);
          if (!target) continue;
          const r = await memoryStore.remember(target.scope, { key: target.key, category: target.category, value: op.value }, { source: "model", messageId: msg.id, chatId: chat.id, timestamp: msg.created_at });
          if (r.status === "updated" && !already.has(op.value.toLowerCase())) saved.push(op.value);
        } else {
          const r = await memoryStore.remember(scopeFor(op, chat, op.project), { key: op.key, category: op.category, value: op.value }, { source: "model", messageId: msg.id, chatId: chat.id, timestamp: msg.created_at });
          if ((r.status === "added" || r.status === "updated") && !already.has(op.value.toLowerCase())) saved.push(op.value);
        }
      } catch { /* one bad fact never blocks the others */ }
    }
    return saved;
  } finally {
    if (running === job) running = null;
  }
}

// ---------------------------------------------------------------------------------------------
// Explicit commands: answered by the app itself, never by the model.
// ---------------------------------------------------------------------------------------------
export async function executeMemoryCommand(command: MemoryCommand, settings: Settings, chat: Chat, msg: Message, previous: MemoryHistory[] = [], onActivity?: (state: MascotState) => void): Promise<string> {
  const enabled = mayUseMemory(settings.memoryEnabled, chat.memory_disabled);
  if (command.kind === "mode") {
    await updateChat({ id: chat.id, memory_disabled: command.enabled ? 0 : 1 });
    return command.enabled
      ? settings.memoryEnabled ? "Memory is on for this chat." : "This chat allows memory, but memory is turned off in Settings > Memory."
      : "Memory is off for this chat. Nothing new will be saved or used here. Your saved memories are unchanged.";
  }
  if (command.kind === "status") {
    return `Memory is ${enabled ? "on" : "off"} for this chat.\n\n- Say "Remember that I live in Lyon" to save something, or "Forget where I live" to remove it.\n- Ask "What do you remember about me?" to see what's saved.\n- In a project, add "globally" to save or forget personal memory: /remember global ...\n- "/memory off" or "/memory on" turns memory off or on for this chat only.\n\nPrometheus also notices useful facts on its own. Everything stays on this PC. Manage it in Settings > Memory.`;
  }
  const projectScope = memoryScope(chat.project_id);
  if (command.kind === "list") {
    onActivity?.("searching");
    const personal = await memoryStore.list(GLOBAL_SCOPE);
    const project = chat.project_id && !command.global ? await memoryStore.list(projectScope) : [];
    if (!personal.length && !project.length) return enabled ? "I haven't saved anything about you yet. Tell me about yourself, or say \"Remember that ...\"." : "Nothing is saved, and memory is off for this chat.";
    const fmt = (rows: Memory[]) => rows.slice(0, 30).map((m) => "- " + m.value + (m.pinned ? " (pinned)" : "")).join("\n") + (rows.length > 30 ? `\n- …and ${rows.length - 30} more` : "");
    const parts = [];
    if (personal.length) parts.push(`**About you** (${personal.length})\n${fmt(personal)}`);
    if (project.length) parts.push(`**This project** (${project.length})\n${fmt(project)}`);
    return parts.join("\n\n") + "\n\nTo remove something, say \"Forget ...\".";
  }
  if (command.kind === "remember") {
    if (!enabled) return "Memory is off" + (settings.memoryEnabled ? " for this chat. Say \"/memory on\" to turn it back on." : ". Turn it on in Settings > Memory.");
    const { facts, missing } = resolveFacts(command.text, previous, settings.displayName);
    if (!facts.length) return missing.length
      ? `What's your ${missing.join(" or ")}? Tell me and I'll remember it.`
      : "Tell me a short fact to remember, for example: \"Remember that I live in Lyon\". I never save passwords or keys.";
    onActivity?.("memory");
    const saved: string[] = [], failed: string[] = [];
    for (const fact of facts) {
      try {
        const scope = command.global ? GLOBAL_SCOPE : scopeFor(fact, chat, false);
        const r = await memoryStore.remember(scope, fact, { source: "explicit", messageId: msg.id, chatId: chat.id });
        if (r.status === "skipped") failed.push(fact.value); else saved.push((r.status === "updated" ? "Updated: " : "") + fact.value);
      } catch { failed.push(fact.value); }
    }
    const parts: string[] = [];
    if (saved.length) parts.push("Got it, I'll remember that.\n\n" + saved.map((v) => "- " + v).join("\n"));
    if (failed.length) parts.push("I couldn't save: " + failed.join(", ") + ". Passwords, keys and card numbers are never saved.");
    return parts.join("\n\n");
  }
  // forget
  const scopes = command.global ? [GLOBAL_SCOPE] : [...new Set([GLOBAL_SCOPE, projectScope])];
  if (forgetsEverything(command.text)) {
    onActivity?.("memory");
    const target = command.global || !chat.project_id ? GLOBAL_SCOPE : projectScope;
    const count = await memoryStore.clear(target);
    return `Done. I forgot ${count} ${target === GLOBAL_SCOPE ? "personal" : "project"} ${count === 1 ? "memory" : "memories"}. Your chats are unchanged.`;
  }
  const rows = (await Promise.all(scopes.map((s) => memoryStore.list(s)))).flat();
  const matches = matchingMemories(rows, command.text);
  if (!matches.length) return "I couldn't find a saved memory like that. Ask \"What do you remember about me?\" to see the list.";
  if (matches.length > 1 && new Set(matches.map((m) => m.key)).size > 1) return "A few memories match:\n\n" + matches.slice(0, 6).map((m) => "- " + m.value).join("\n") + "\n\nSay exactly which one to forget.";
  onActivity?.("memory");
  for (const m of matches) await memoryStore.remove(m.id);
  return `Done, I forgot: ${matches[0].value}. Your chats are unchanged.`;
}
