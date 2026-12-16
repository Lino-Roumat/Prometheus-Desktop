import type { Message } from "./types";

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
