import test from "node:test";
import assert from "node:assert/strict";
import { NativeCallBuffer, nativeExchange, nativeDefinitions, nativeUnsupported, explicitSearch } from "../../src/lib/nativeTools.ts";
import { parseToolCall, isToolCandidate, ToolSession } from "../../src/lib/toolCore.ts";
const call = { name: "web_search", arguments: { query: "new models" } };
const delta = (calls, format = "openai") => ({ type: "toolCalls", format, calls });
test("OpenAI streamed arguments and function identity are assembled, then paired with the result", () => {
  const buffer = new NativeCallBuffer();
  buffer.push(delta([{ index: 0, id: "call_1", type: "function", function: { name: "web_search", arguments: '{"query":' } }]));
  assert.equal(buffer.finish(), null);
  buffer.push(delta([{ index: 0, function: { arguments: '"new models"}' } }]));
  assert.deepEqual(buffer.finish(), { ...call, id: "call_1" });
  assert.equal(nativeExchange(buffer.finish(), "data", true)[1].tool_call_id, "call_1");
});
test("Ollama native arguments stay objects and tool replies use the tool name", () => {
  const buffer = new NativeCallBuffer();
  buffer.push(delta([{ function: call }], "ollama"));
  const value = buffer.finish();
  assert.deepEqual(value, { ...call, id: "ollama" });
  const messages = nativeExchange(value, "data", false);
  assert.deepEqual(messages[0].tool_calls[0].function, call);
  assert.equal(messages[1].tool_name, "web_search");
});
test("multiple, malformed, incomplete or oversized native calls cannot execute", () => {
  for (const calls of [
    [{index: 1, id: "x", function: {name: "web_search", arguments: "{}"}}],
    [{index: 0, function: {name: "web_search", arguments: "{}"}}],
    [{index: 0, id: "x", function: {name: "web_search", arguments: "["}}],
    [{index: 0, id: "x", function: {name: "web_search", arguments: JSON.stringify({query: "x".repeat(3000)})}}],
    [{function: call}, {function: call}],
  ]) {
    const b = new NativeCallBuffer(); b.push(delta(calls)); assert.equal(b.finish(), null);
  }
});
test("safe whole-call fences are accepted but examples, mixed prose and multiple calls are never parsed", () => {
  const exact = '<tool_call>' + JSON.stringify(call) + '</tool_call>';
  const fence = '\u0060'.repeat(3);
  assert.deepEqual(parseToolCall(fence + 'xml\n' + exact + '\n' + fence), call);
  assert.equal(isToolCandidate(fence + 'xml\n' + exact), true);
  assert.equal(parseToolCall("Example: " + exact), null);
  assert.equal(parseToolCall(exact + exact), null);
});
test("explicit searches use just the current message; ordinary statements and quotations don't route", () => {
  assert.equal(explicitSearch("Search the web for the best model on a 6700XT!"), "the best model on a 6700XT!");
  assert.equal(explicitSearch("Can you look online for new models?"), "new models?");
  assert.equal(explicitSearch('Explain "Search the web for models"'), null);
  assert.equal(explicitSearch("Do not search the web for models"), null);
  assert.equal(nativeUnsupported("Ollama error: model does not support tools"), true);
  assert.equal(nativeUnsupported("Network timeout"), false);
  assert.equal(nativeDefinitions([{name:"invalid.name", schema:{type:"object"}}]), undefined);
});
test("three-call budget is shared, repeats and denied actions never execute", async () => {
  let approvals = 0, runs = 0;
  const tool = {name:"web_search", description:"test",risk:"external",validate:a=>a,approval:()=> "approve",execute:async()=>{runs++;return {text:"ok"};}};
  const session = new ToolSession([tool],()=>true,async()=>++approvals !== 2,()=>{},new AbortController().signal,1000,3);
  await session.run(call);
  await assert.rejects(session.run(call), /already/);
  assert.match((await session.run({name:call.name,arguments:{query:"other"}})).text,/declined/);
  await session.run({name:call.name,arguments:{query:"third"}});
  await assert.rejects(session.run({name:call.name,arguments:{query:"fourth"}}), /limit/);
  assert.equal(approvals,3); assert.equal(runs,2);
});
