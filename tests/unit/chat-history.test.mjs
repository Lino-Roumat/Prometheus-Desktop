import { test } from "node:test";
import assert from "node:assert/strict";
import { buildItems, historyFrom } from "../../src/lib/chatHistory.ts";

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
