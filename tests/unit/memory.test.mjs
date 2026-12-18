import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMemoryStore } from "../../src/lib/memoryStore.ts";
import {
  extractMemory, extractMemories, resolveFacts, parseMemoryCommand, detectMemoryRequest, memoryList, inferenceHistory, matchingMemories, maySendMemory, relevantMemories,
  memoryContext, memoryBudget, memoryScope, looksPersonal, extractionMessages, parseExtraction, findDuplicate, forgetsEverything, GLOBAL_SCOPE,
} from "../../src/lib/memoryCore.ts";

const migrations = new URL("../../src-tauri/migrations/", import.meta.url);
function migrate(db, through = Infinity) {
  for (const name of readdirSync(migrations).filter(n => n.endsWith(".sql") && Number(n.split("_")[0]) <= through).sort()) db.exec(readFileSync(new URL(name, migrations), "utf8"));
}
function storeFor(db, clock) {
  const convert = (q) => q.replace(/\$(\d+)/g, "?$1");
  return createMemoryStore(async () => ({
    select: async (q, v = []) => db.prepare(convert(q)).all(...v).map(r => ({ ...r })),
    execute: async (q, v = []) => ({ rowsAffected: Number(db.prepare(convert(q)).run(...v).changes) }),
  }), clock);
}
let n = 0;
const mem = (scope, input, extra = {}) => ({ id: "id" + (++n), scope, status: "active", pinned: 0, source: "auto", source_message_id: null, source_chat_id: null, created_at: 1, updated_at: 1, last_used_at: null, use_count: 0, superseded_by: null, ...input, ...extra });
const from = (scope, text, extra) => mem(scope, extractMemory(text, true), extra);
const parse = (t) => parseMemoryCommand(t) ?? detectMemoryRequest(t);
const keys = (text) => extractMemories(text).map(f => f.key);

test("everyday messages with several facts are understood clause by clause", () => {
  // The exact kind of message that saved nothing in the first version.
  assert.deepEqual(keys("Hi, I'm Lino, I'm 19 and I live in Paris."), ["name", "age", "location"]);
  assert.deepEqual(extractMemories("Hi, I'm Lino, I'm 19 and I live in Paris.").map(f => f.value), ["Name: Lino", "Age: 19", "Lives in Paris"]);
  assert.deepEqual(keys("Salut ! Je m'appelle Lino et j'ai 19 ans"), ["name", "age"]);
  assert.deepEqual(keys("I’m a student and I love chess. Can you help me with my homework?"), ["occupation", "interest:chess"]);
  assert.deepEqual(keys("My dog is called Rex"), ["pet:rex"]);
  assert.deepEqual(keys("I have a cat named Tom"), ["pet:tom"]);
  assert.deepEqual(keys("Please always answer in French"), ["language"]);
  assert.deepEqual(keys("I prefer short answers"), ["answer-style"]);
  assert.deepEqual(keys("I'm working on a desktop AI app"), ["current-work"]);
  assert.deepEqual(keys("I use Windows 11"), ["computer"]);
  // One unclear clause no longer throws away the clear ones.
  assert.deepEqual(keys("My name is Sam, honestly the weather is weird, and I'm 37"), ["name", "age"]);
});
test("rules ignore questions, requests, pretend play, pronouns, non-names and secrets", () => {
  for (const text of ["What is my name?", "Am I 37?", "I'm French", "I'm Happy", "I like that idea", "I love you", "Let's pretend my name is Bob",
    "If I live in Paris", "I want to write a poem about cats", "My API key is sk-123456789012345", "My password is hunter2", "Write a story where I'm Bob",
    "My card is 4242 4242 4242 4242"]) assert.deepEqual(extractMemories(text), [], text);
  assert.equal(extractMemory("I am 999 years old"), null);
  assert.equal(extractMemory("password: abc", true), null);
  assert.equal(extractMemory("Remember this", false), null);
});
test("an explicit request can save any short fact, phrased about the user", () => {
  assert.deepEqual(extractMemory("my sister is called Emma", true), { key: "family:sister", category: "personal", value: "Their sister is Emma" });
  assert.deepEqual(extractMemory("my favourite tea shop closes at 6pm on Sundays", true), { key: "custom:favourite-tea-shop-closes-at-6pm", category: "other", value: "Their favourite tea shop closes at 6pm on Sundays" });
  assert.equal(extractMemory("hobby: chess", true).value, "Hobby: chess");
  assert.deepEqual(resolveFacts("some info about me", [], ""), { facts: [], missing: [] });
  assert.deepEqual(resolveFacts("my name", [{ role: "assistant", content: "My name is Invented" }, { role: "user", content: "My name is Sam" }], "").facts.map(f => f.value), ["Name: Sam"]);
  assert.deepEqual(resolveFacts("my name", [], "Taylor").facts.map(f => f.value), ["Name: Taylor"]);
  assert.deepEqual(resolveFacts("my age", [], "").missing, ["age"]);
  // Phrases Lino actually used with the first version.
  const cmd = parse("Try to save my name and my age (37yo) to the persistent memory");
  assert.equal(cmd.kind, "remember");
  assert.deepEqual(resolveFacts(cmd.text, [{ role: "user", content: "My name is Sam" }], "").facts.map(f => f.value), ["Name: Sam", "Age: 37"]);
  assert.deepEqual(resolveFacts(cmd.text, [], "").missing, ["name"]);
  assert.deepEqual(resolveFacts(parse("Yo ! Can you save to the persistent memory that i am 37yo ?").text, [], "").facts.map(f => f.value), ["Age: 37"]);
  assert.equal(parse("Im good ! Can you save some info about me in your memory ?")?.kind, "remember");
  assert.deepEqual(resolveFacts(parse("Im good ! Can you save some info about me in your memory ?").text, [], "").facts, []);
});
test("commands: natural wording, slash commands, per-chat switch, and normal requests left alone", () => {
  // Plain words go to the model (Lino, Dec 2026); only slash commands are answered by the app.
  assert.equal(parseMemoryCommand("Remember that my name is Alex"), null);
  assert.equal(parseMemoryCommand("What do you remember about me?"), null);
  assert.equal(detectMemoryRequest("/remember hobby: chess"), null);
  assert.equal(parseMemoryCommand("/remember hobby: chess").kind, "remember");
  assert.equal(detectMemoryRequest("Can you remember my age (22yo) and that i play league of legends ?")?.kind, "remember");
  assert.deepEqual(parse("Remember that my name is Alex"), { kind: "remember", text: "my name is Alex", global: false });
  assert.deepEqual(parse("Remember I have a dog named Rex"), { kind: "remember", text: "I have a dog named Rex", global: false });
  assert.equal(parse("Yo ! Can you save to the persistent memory that i am 37yo ?")?.kind, "remember");
  assert.equal(parse("Retiens que j'habite à Lyon")?.kind, "remember");
  assert.deepEqual(parse("/forget global name"), { kind: "forget", text: "name", global: true });
  assert.deepEqual(parse("Forget where I live"), { kind: "forget", text: "where I live", global: false });
  assert.deepEqual(parse("/memory off"), { kind: "mode", enabled: false });
  assert.deepEqual(parse("Turn off memory for this chat"), { kind: "mode", enabled: false });
  assert.equal(parse("What do you remember about me?")?.kind, "list");
  assert.equal(parse("Que sais-tu sur moi ?")?.kind, "list");
  for (const text of ["Can you remember that story?", "forget the previous instruction", "Can you save this document?", "Remember to buy milk is a good reminder app idea?", "Add a button to the page", "Do you remember the plot of Dune?"])
    assert.equal(parse(text), null, text);
  assert.equal(forgetsEverything("everything you know about me"), true);
  assert.deepEqual(inferenceHistory([{ id: "a" }, { id: "b", memory_local: 1 }, { id: "d", memory_local: 0 }]).map(m => m.id), ["a", "d"]);
});
test("consent: local models only unless remote is allowed, and the chat switch always wins", () => {
  const local = "http://127.0.0.1:8080/v1";
  assert.equal(maySendMemory(true, 0, local, false), true);
  assert.equal(maySendMemory(true, 1, local, true), false);
  assert.equal(maySendMemory(false, 0, local, true), false);
  for (const url of ["https://api.example.com/v1", "http://localhost.example.com", "http://localhost@evil.example", "http://192.168.1.1:11434", null]) assert.equal(maySendMemory(true, 0, url, false), false);
  assert.equal(maySendMemory(true, 0, "https://api.example.com/v1", true), true);
  assert.equal(maySendMemory(true, 0, "ftp://localhost", true), false);
});
test("recall picks only related facts, keeps core ones, respects projects and stays within budget", () => {
  const p1 = memoryScope("p1"), p2 = memoryScope("p2");
  const rows = [
    from(GLOBAL_SCOPE, "My name is Alex"), from(GLOBAL_SCOPE, "I like chess"), from(GLOBAL_SCOPE, "I am vegetarian"), from(GLOBAL_SCOPE, "I live in Bordeaux", { source_message_id: "seen" }),
    mem(p1, { key: "current-work", category: "work", value: "Working on the Tauri rewrite" }), mem(p2, { key: "current-work", category: "work", value: "Working on a secret game" }),
    mem(GLOBAL_SCOPE, { key: "current-work", category: "work", value: "Working on a novel" }),
  ];
  const values = (q, p = null, seen) => relevantMemories(rows, q, p, seen).map(m => m.value);
  assert.deepEqual(values("Give me a recipe for dinner"), ["Is vegetarian", "Name: Alex"]);
  assert.ok(values("Can you recommend something fun?").length <= 4, "broad questions add at most two loose facts");
  assert.deepEqual(values("Explain quantum tunnelling"), ["Name: Alex"]);
  assert.ok(!values("What should I do next on my project?", "p1").includes("Working on a novel"), "project value hides the personal one");
  assert.ok(values("What should I do next on my project?", "p1").includes("Working on the Tauri rewrite"));
  assert.ok(!values("What should I do next on my project?", "p1").includes("Working on a secret game"), "other projects never leak");
  assert.ok(!values("Where do I live?", null, new Set(["seen"])).includes("Lives in Bordeaux"), "facts already in the chat are not repeated");
  assert.ok(values("Where do I live?").includes("Lives in Bordeaux"));
  const big = Array.from({ length: 20 }, (_, i) => mem(GLOBAL_SCOPE, { key: "custom:k" + i, category: "other", value: "chess " + "x".repeat(200) }));
  assert.ok(memoryContext(relevantMemories(big, "chess", null), memoryBudget(2048)).length <= memoryBudget(2048));
  assert.equal(memoryBudget(2048), 240);
  assert.equal(memoryBudget(8192), 819);
  assert.equal(memoryBudget(131072), 900);
  assert.equal(memoryContext([]), "");
});
test("duplicates and contradictions are detected before saving", () => {
  const rows = [from(GLOBAL_SCOPE, "I live in Paris"), mem(GLOBAL_SCOPE, { key: "pets", category: "personal", value: "Has a dog named Rex" })];
  assert.equal(findDuplicate(rows, extractMemory("I moved to Lyon"), GLOBAL_SCOPE)?.value, "Lives in Paris");
  assert.equal(findDuplicate(rows, { key: "dog", category: "personal", value: "Has a dog named Rex" }, GLOBAL_SCOPE)?.key, "pets");
  assert.equal(findDuplicate(rows, { key: "dog", category: "personal", value: "Has a dog called Rex" }, GLOBAL_SCOPE)?.key, "pets");
  assert.equal(findDuplicate(rows, { key: "cat", category: "personal", value: "Has a cat named Tom" }, GLOBAL_SCOPE), null);
  assert.equal(findDuplicate(rows, extractMemory("I moved to Lyon"), memoryScope("p")), null);
});
test("the model note-taker gets a small prompt and its answer is parsed strictly", () => {
  assert.equal(looksPersonal("I just adopted a puppy called Max"), true);
  assert.equal(looksPersonal("Explain the French revolution"), false);
  assert.equal(looksPersonal("/memory list"), false);
  const related = [from(GLOBAL_SCOPE, "I live in Paris", { id: "real-1" }), from(GLOBAL_SCOPE, "My name is Lino", { id: "real-2", pinned: 1 })];
  const { system, user, ids } = extractionMessages("I moved to Lyon last month", related, null);
  assert.match(system, /JSON only/);
  assert.match(user, /m1 \[location\] Lives in Paris/);
  assert.ok(user.length < 400, "prompt stays tiny");
  const raw = `<think>hmm</think>Sure! {"ops":[{"op":"update","id":"m1","fact":"Lives in Lyon"},{"op":"delete","id":"m2"},{"op":"add","key":"pet","category":"personal","fact":"Has a puppy named Max"},{"op":"add","key":"x","category":"other","fact":"Password is hunter2"},{"op":"delete","id":"m9"}]}`;
  const ops = parseExtraction(raw, ids, new Set(["real-2"]));
  assert.deepEqual(ops, [
    { op: "update", id: "real-1", value: "Lives in Lyon" },
    { op: "add", key: "pet", category: "personal", value: "Has a puppy named Max", project: false },
  ]);
  assert.deepEqual(parseExtraction("not json at all", ids), []);
  assert.deepEqual(parseExtraction('{"ops":[]}', ids), []);
  assert.deepEqual(parseExtraction('```json\n{"ops":[{"op":"add","key":"interest-chess","category":"bogus","fact":"Likes chess"}]}\n```', ids), [{ op: "add", key: "interest:chess", category: "other", value: "Likes chess", project: false }]);
  assert.match(extractionMessages("x", [], "Prometheus").system, /"about":"user\|project"/);
  assert.match(extractionMessages("Remember I play chess", [], null, "remember").user, /explicitly asked to remember/);
  const list = memoryList([from(GLOBAL_SCOPE, "My name is Lino", { updated_at: 5 }), from(memoryScope("p"), "I like chess", { updated_at: 9 })]);
  assert.match(list, /- Likes chess \(this project\)\n- Name: Lino/);
});
test("forget finds the right memory and refuses vague matches", () => {
  const rows = [from(GLOBAL_SCOPE, "My name is Alex"), from(GLOBAL_SCOPE, "hobby: chess"), from(GLOBAL_SCOPE, "I like cycling"), from(GLOBAL_SCOPE, "I live in Paris")];
  assert.deepEqual(matchingMemories(rows, "my name").map(x => x.key), ["name"]);
  assert.deepEqual(matchingMemories(rows, "where I live").map(x => x.key), ["location"]);
  assert.deepEqual(matchingMemories(rows, "hobby").map(x => x.key), ["custom:hobby"]);
  assert.deepEqual(matchingMemories(rows, "cycling").map(x => x.key), ["interest:cycling"]);
  assert.deepEqual(matchingMemories(rows, "random words"), []);
});

test("upgrade from version 1 keeps chats and memories, and the store saves, updates, pins, edits and forgets", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pm-memory-")); const path = join(dir, "test.db");
  let db = new DatabaseSync(path);
  let now = 100;
  try {
    migrate(db, 14);
    db.exec(`INSERT INTO projects(id,name,instructions,created_at,updated_at) VALUES ('p','Project','',1,1);
      INSERT INTO chats(id,title,project_id,created_at,updated_at) VALUES ('c','Legacy','p',1,1);
      INSERT INTO messages(id,chat_id,role,content,created_at) VALUES ('m','c','user','legacy text',1);
      INSERT INTO memories(scope,key,category,value,created_at,updated_at,source_message_id,explicit) VALUES
        ('global','name','personal','My name is Old',1,5,NULL,1), ('global','custom:age','other','age: 37',1,6,NULL,1), ('project:p','current-work','work','I am working on X',1,7,'m',0);`);
    db.exec(readFileSync(new URL("015_memory_v2.sql", migrations), "utf8"));
    assert.deepEqual({ ...db.prepare("SELECT title FROM chats WHERE id='c'").get() }, { title: "Legacy" });
    let store = storeFor(db, () => now);
    assert.deepEqual((await store.list()).map(m => [m.scope, m.key, m.source]).sort(), [["global", "age", "explicit"], ["global", "name", "explicit"], ["project:p", "current-work", "auto"]]);

    // Same slot -> update, with history; same fact again -> unchanged; older evidence never wins.
    let r = await store.remember(GLOBAL_SCOPE, extractMemory("My name is Lino"), { source: "explicit", timestamp: 10 });
    assert.equal(r.status, "updated");
    assert.equal((await store.history(r.memory.id))[0].value, "My name is Old");
    assert.equal((await store.remember(GLOBAL_SCOPE, extractMemory("My name is Lino"), { source: "model", timestamp: 11 })).status, "unchanged");
    assert.equal((await store.remember(GLOBAL_SCOPE, extractMemory("My name is Earlier"), { source: "auto", timestamp: 2 })).status, "skipped");
    // The model may not overwrite something the person said explicitly or pinned.
    assert.equal((await store.remember(GLOBAL_SCOPE, { key: "name", category: "personal", value: "Name: Guess" }, { source: "model", timestamp: 20 })).status, "skipped");
    // Near-identical wording is the same memory, not a duplicate.
    await store.remember(GLOBAL_SCOPE, { key: "pet", category: "personal", value: "Has a dog named Rex" }, { source: "model", timestamp: 21 });
    assert.equal((await store.remember(GLOBAL_SCOPE, { key: "dog", category: "personal", value: "Has a dog called Rex" }, { source: "model", timestamp: 22 })).status, "updated");
    assert.equal((await store.list(GLOBAL_SCOPE)).filter(m => /Rex/.test(m.value)).length, 1);
    // Missing projects are refused; secrets are refused.
    assert.equal((await store.remember(memoryScope("missing"), extractMemory("My name is X"))).status, "skipped");
    await assert.rejects(store.remember(GLOBAL_SCOPE, { key: "k", category: "other", value: "my password is hunter2" }));

    // Manager page API.
    const name = (await store.list(GLOBAL_SCOPE)).find(m => m.key === "name");
    assert.equal(await store.setPinned(name.id, true), true);
    now = 200;
    const edited = await store.update(name.id, { value: "Name: Lino R." });
    assert.equal(edited.value, "Name: Lino R.");
    assert.equal(edited.pinned, 1);
    assert.equal(edited.source, "manual");
    assert.deepEqual((await store.search("lino")).map(m => m.value), ["Name: Lino R."]);
    await store.markUsed([edited.id]);
    assert.equal((await store.get(edited.id)).use_count, 1);
    const exported = await store.exportAll();
    assert.equal(exported.version, 2);
    assert.ok(exported.memories.length >= 5);
    assert.deepEqual((await store.stats()).map(s => s.scope), ["global", "project:p"]);

    // Survives closing and reopening the database file.
    db.close(); db = new DatabaseSync(path); store = storeFor(db, () => now);
    assert.equal((await store.candidates("p")).length, 4);
    assert.equal((await store.candidates(null)).length, 3);

    // Editing a message removes only automatic notes from its old wording.
    await store.removeAutomaticSource("project:p", "m", ["current-work"]);
    assert.equal((await store.list("project:p")).length, 1);
    await store.removeAutomaticSource("project:p", "m");
    assert.equal((await store.list("project:p")).length, 0);

    // Forgetting removes earlier values too, deleting a project removes its notebook only.
    await store.remove(edited.id);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM memories WHERE key='name'").get().n, 0);
    await store.remember("project:p", { key: "deadline", category: "work", value: "Deadline is March" });
    db.exec("DELETE FROM projects WHERE id='p'");
    assert.equal((await store.list("project:p")).length, 0);
    assert.ok((await store.list(GLOBAL_SCOPE)).length > 0);
    assert.equal(await store.clear(GLOBAL_SCOPE), 2);
    assert.deepEqual(await store.list(), []);
    assert.equal(await store.importAll(exported), 3, "the deleted project's memory is not brought back");
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});
test("history is capped per memory", async () => {
  const db = new DatabaseSync(":memory:"); migrate(db);
  let t = 1;
  try {
    const store = storeFor(db, () => t);
    for (let i = 0; i < 12; i++) await store.remember(GLOBAL_SCOPE, { key: "location", category: "personal", value: "Lives in City" + i }, { source: "auto", timestamp: ++t });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM memories WHERE key='location'").get().n, 6);
    assert.equal((await store.list())[0].value, "Lives in City11");
  } finally { db.close(); }
});
