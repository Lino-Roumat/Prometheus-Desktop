import type { Message } from "./types";
import { inferenceHistory } from "./memoryCore.ts";

export type AnswerItem = { kind: "answer"; key: string; versions: Message[]; active: Message };
export type Item = { kind: "user"; msg: Message } | AnswerItem;

/** An answer belongs next to its question, even when regenerated much later. */
export function buildItems(messages: Message[]): Item[] {
  const questions = new Set(messages.filter((m) => m.role === "user").map((m) => m.id));
  const groups = new Map<string, AnswerItem>();
  for (const m of messages) {
    if (m.role !== "assistant") continue;
    const key = m.reply_to ?? m.id;
    const group = groups.get(key);
    if (group) group.versions.push(m);
    else groups.set(key, { kind: "answer", key, versions: [m], active: m });
  }
  for (const group of groups.values()) {
    group.active = group.versions.find((m) => m.active) ?? group.versions[group.versions.length - 1];
  }
  const items: Item[] = [];
  const emitted = new Set<string>();
  const append = (key: string) => {
    const group = groups.get(key);
    if (group && !emitted.has(key)) {
      emitted.add(key);
      items.push(group);
    }
  };
  for (const m of messages) {
    if (m.role === "user") {
      items.push({ kind: "user", msg: m });
      append(m.id);
    } else if (m.role === "assistant" && (!m.reply_to || !questions.has(m.reply_to))) {
      // Preserve older records without a valid reply-to link in their original order.
      append(m.reply_to ?? m.id);
    }
  }
  return items;
}

/** The model sees only the chosen answer to each question, never failed empty replies. */
export function historyFrom(items: Item[], uptoUserId?: string): Message[] {
  const out: Message[] = [];
  for (const it of items) {
    if (it.kind === "user") {
      out.push(it.msg);
      if (it.msg.id === uptoUserId) break;
    } else if (!(it.active.error && !it.active.content)) out.push(it.active);
  }
  return out;
}

/** Linked-chat context follows the same turn order and selected versions as normal inference. */
export function linkedChatTranscript(messages: Message[], maxChars = 6000): string {
  return inferenceHistory(historyFrom(buildItems(messages)))
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n\n")
    .slice(-maxChars);
}

/** Regeneration must never use turns that appear after the answer being regenerated.
 * This also handles legacy/orphaned answers whose reply_to is missing or invalid. */
export function historyBeforeAnswer(items: Item[], answer: AnswerItem): Message[] {
  const index = items.findIndex((it) => it.kind === "answer" && it.key === answer.key);
  if (index < 0) throw new Error("This answer is no longer in the conversation.");
  return historyFrom(items.slice(0, index));
}

/** The most recent recorded usage is valid only for the final, unchanged turn on the same model.
 * Otherwise estimate from the active history, not every stored alternative. */
export function contextUsage(items: Item[], model: string): { used: number; estimated: boolean } {
  const history = inferenceHistory(historyFrom(items));
  const last = items[items.length - 1];
  if (last?.kind === "answer" && !last.active.error && last.active.model === model
      && last.active.prompt_tokens != null && last.active.output_tokens != null
      && history.every((m) => m.created_at <= last.active.created_at)) {
    return { used: last.active.prompt_tokens + last.active.output_tokens, estimated: false };
  }
  return { used: Math.ceil(history.reduce((n, m) => n + m.content.length, 0) / 4), estimated: true };
}
