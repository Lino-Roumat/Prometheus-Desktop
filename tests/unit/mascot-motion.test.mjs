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
test("an open creation block shows the creating animation, other open fences show coding", () => {
  assert.equal(state({ streaming:true, content:"Here you go:\n```creation\ntitle: Poster" }), "creating");
  assert.equal(state({ streaming:true, content:"```creation\nx\n```\nDone" }), "writing");
  assert.equal(state({ streaming:true, content:"```python\nprint(1)" }), "coding");
  for (const activity of ["loading","running","creating"]) assert.equal(state({ streaming:true, activity }), activity);
});
