import { test } from "node:test";
import assert from "node:assert/strict";
import { buildItems, historyFrom, historyBeforeAnswer, linkedChatTranscript, contextUsage } from "../../src/lib/chatHistory.ts";

const user = (id) => ({ id, role: "user", content: id });
const answer = (id, reply_to, active = 1, content = id, error = null) => ({ id, role: "assistant", reply_to, active, content, error });
const ids = (messages) => messages.map((m) => m.id);

test("regenerated earlier answers stay next to their original question, even if the old version was removed", () => {
  const items = buildItems([user("q1"), user("q2"), answer("a2", "q2"), answer("a1-new", "q1")]);
  assert.deepEqual(ids(historyFrom(items)), ["q1", "a1-new", "q2", "a2"]);
  assert.deepEqual(ids(historyFrom(items, "q2")), ["q1", "a1-new", "q2"]);
});

test("all answer versions stay with their turn, only the selected version is sent", () => {
  const items = buildItems([user("q1"), answer("a1-old", "q1", 0), user("q2"), answer("a2", "q2"), answer("a1-new", "q1")]);
  assert.deepEqual(ids(items[1].versions), ["a1-old", "a1-new"]);
  assert.deepEqual(ids(historyFrom(items)), ["q1", "a1-new", "q2", "a2"]);
});

test("stopped or failed empty answers are visible but not sent as model context", () => {
  const items = buildItems([user("q1"), answer("stopped", "q1", 1, "", "Response stopped.")]);
  assert.equal(items.length, 2);
  assert.deepEqual(ids(historyFrom(items)), ["q1"]);
});

test("legacy unlinked or orphaned answers are retained in order", () => {
  const items = buildItems([user("q1"), answer("legacy", null), answer("orphan", "missing"), user("q2")]);
  assert.deepEqual(ids(historyFrom(items)), ["q1", "legacy", "orphan", "q2"]);
});

test("linked context places regenerated answers in turn order and omits failed empty answers", () => {
  const messages = [user("q1"), answer("old", "q1", 0), user("q2"), answer("empty", "q2", 1, "", "offline"), answer("new", "q1")];
  assert.equal(linkedChatTranscript(messages), "User: q1\n\nAssistant: new\n\nUser: q2");
});

test("regenerating an orphaned answer never sends later turns", () => {
  const items = buildItems([user("q1"), answer("orphan", "missing"), user("q2"), answer("a2", "q2")]);
  assert.deepEqual(ids(historyBeforeAnswer(items, items[1])), ["q1"]);
});

test("context estimate counts only active turns including the latest unanswered question", () => {
  const items = buildItems([user("q1"), answer("old", "q1", 0, "x".repeat(500)), answer("new", "q1", 1, "1234"), user("q2")]);
  assert.deepEqual(contextUsage(items, "model"), { used: 2, estimated: true });
});

test("context usage numbers are reused only on the matching model and unchanged turn order", () => {
  const q1 = { ...user("q1"), created_at: 1 };
  const q2 = { ...user("q2"), created_at: 3 };
  const a1 = { ...answer("a1", "q1"), created_at: 2 };
  const a2 = { ...answer("a2", "q2"), created_at: 4, model: "model", prompt_tokens: 10, output_tokens: 5 };
  assert.deepEqual(contextUsage(buildItems([q1, a1, q2, a2]), "model"), { used: 15, estimated: false });
  assert.equal(contextUsage(buildItems([q1, a1, q2, a2]), "different").estimated, true);
  assert.equal(contextUsage(buildItems([q1, q2, a2, { ...a1, created_at: 5 }]), "model").estimated, true);
});
