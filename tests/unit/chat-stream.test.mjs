import { test } from "node:test";
import assert from "node:assert/strict";
import { awaitChatTerminal } from "../../src/lib/chatStream.ts";

const done = { type: "done", promptTokens: 2, outputTokens: 1, evalDurationNs: 10, promptEvalDurationNs: null, loadDurationNs: null, totalDurationNs: null };
const token = { type: "token", text: "hello" };

test("one terminal result wins, late chunks and duplicate terminal events are ignored", async () => {
  const received = [];
  const result = await awaitChatTerminal(async (emit) => {
    emit(token);
    emit(done);
    emit(token);
    emit({ type: "error", message: "late error" });
    throw new Error("late command rejection");
  }, (event) => received.push(event));
  assert.deepEqual(result, done);
  assert.deepEqual(received, [token]);
});

test("backend rejection before any event produces a retryable error", async () => {
  const result = await awaitChatTerminal(async () => { throw new Error("offline"); }, () => {});
  assert.equal(result.type, "error");
  assert.match(result.message, /offline/);
});

test("synchronous invocation exceptions settle the operation", async () => {
  const result = await awaitChatTerminal(() => { throw new Error("removed provider"); }, () => {});
  assert.equal(result.type, "error");
  assert.match(result.message, /removed provider/);
});

test("a command returning without a terminal event cannot leave chat permanently busy", async () => {
  const result = await awaitChatTerminal(async (emit) => emit(token), () => {}, 5);
  assert.equal(result.type, "error");
  assert.match(result.message, /disconnected/);
});

test("cancellation before the first word is distinct from failure", async () => {
  const result = await awaitChatTerminal(async (emit) => emit({ type: "cancelled" }), () => assert.fail("unexpected delta"));
  assert.deepEqual(result, { type: "cancelled" });
});

test("channel events may arrive after the invocation returns", async () => {
  const result = await awaitChatTerminal(async (emit) => { setTimeout(() => emit(done), 5); }, () => {}, 500);
  assert.deepEqual(result, done);
});

test("a delta handler failure is surfaced instead of stranding the operation", async () => {
  const result = await awaitChatTerminal(async (emit) => { emit(token); emit(done); }, () => { throw new Error("render failure"); });
  assert.equal(result.type, "error");
  assert.match(result.message, /render failure/);
});
