import { test } from "node:test";
import assert from "node:assert/strict";
import { messageMascotState } from "../../src/lib/mascotMotion.ts";
const state = (patch = {}) => messageMascotState({ failed:false, stopped:false, speaking:false, streaming:false, content:"", ...patch });
test("companion follows real answer states and rests after completion", () => {
  assert.equal(state(), "idle");
  assert.equal(state({ streaming:true }), "thinking");
  assert.equal(state({ streaming:true, content:"Here is the answer" }), "writing");
  assert.equal(state({ streaming:true, content:"Example:\n```js\nconst x = 1;" }), "coding");
  assert.equal(state({ streaming:true, content:"Example:\n```js\nconst x = 1;\n```" }), "writing");
  assert.equal(state({ content:"```js", streaming:false }), "idle");
  assert.equal(state({ speaking:true }), "speaking");
  assert.equal(state({ failed:true }), "error");
  assert.equal(state({ failed:true, stopped:true }), "idle");
  for (const activity of ["searching","memory","saving"]) assert.equal(state({ streaming:true, activity }), activity);
});
