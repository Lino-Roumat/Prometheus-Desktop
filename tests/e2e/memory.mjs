// Memory v2 integration: real migrated SQLite, the real app in Chromium, a fake model engine.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
import { startMockOpenAI, KEY } from "./mock-openai.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }
const { server, db, port } = await startBackend(5192);
const ai = await startMockOpenAI(5193);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", e => errors.push(e.message));
await page.addInitScript(initScript(port));
const composer = page.locator("textarea").last();
const side = page.locator("aside");
const newChat = async () => { await side.getByText("New chat", { exact: true }).first().click(); await composer.waitFor(); };
const stop = page.getByRole("button", { name: "Stop", exact: true });
const send = async (text, reply) => {
  await composer.fill(text);
  await page.waitForFunction(() => !!document.querySelector('button[aria-label="Send"]') && !document.querySelector('button[aria-label="Send"]').disabled);
  await composer.press("Enter");
  await page.getByText(reply, { exact: false }).first().waitFor();
  await stop.waitFor({ state: "detached" });
};
const normal = (text) => send(text, "Mock answer to: " + text);
const all = () => db.prepare("SELECT * FROM memories WHERE status='active' ORDER BY key").all();
const value = (key) => all().find(m => m.key === key)?.value;
const requests = () => page.evaluate(() => window.__chatReqs.length);
const memoryRequests = () => page.evaluate(() => (window.__memoryReqs || []).length);
const payload = () => page.evaluate(() => window.__chatReqs.at(-1).messages);
const sys = async () => (await payload())[0].content;
const queueNote = (json) => page.evaluate((j) => { (window.__memoryReplies = window.__memoryReplies || []).push(j); }, json);
const waitFor = async (fn, what) => { for (let i = 0; i < 100; i++) { if (fn()) return; await page.waitForTimeout(50); } throw new Error("Timed out waiting for " + what); };
const notice = page.getByTestId("chat-operation-status");
try {
  await page.goto(process.env.APP_URL ?? "http://localhost:1420");
  await composer.waitFor();

  // On by default (Lino's choice), with remote models still off.
  await side.getByText("Settings", { exact: true }).click();
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  assert.equal(await page.getByRole("switch", { name: "Remember across chats" }).getAttribute("aria-checked"), "true");
  assert.equal(await page.getByRole("switch", { name: "Allow memory with remote models" }).getAttribute("aria-checked"), "false");

  // A normal, chatty message with several facts: the case that saved nothing before.
  await newChat();
  await normal("Hi, I'm Alex, I'm 19 and I live in Bordeaux.");
  assert.equal(value("name"), "Name: Alex");
  assert.equal(value("age"), "Age: 19");
  assert.equal(value("location"), "Lives in Bordeaux");
  assert.match(await sys(), /Prometheus just saved from this message: Name: Alex; Age: 19; Lives in Bordeaux/);

  // Recall in a new chat: only related facts, as a short note.
  await newChat();
  await normal("Where do I live?");
  let s = await sys();
  assert.match(s, /What you know about the user/);
  assert.match(s, /- Lives in Bordeaux/);
  assert.match(s, /- Name: Alex/, "the name is a core fact");
  assert.doesNotMatch(s, /Age: 19/, "unrelated facts stay out");

  // Smart notes: after the answer, the model writes down what the rules can't catch.
  await queueNote('{"ops":[{"op":"add","key":"pet","category":"personal","fact":"Has a puppy named Max"}]}');
  await normal("We adopted a puppy last week, his name is Max and he is so cute");
  await waitFor(() => value("pet") === "Has a puppy named Max", "the model note");
  await notice.getByText("Saved to memory: Has a puppy named Max").waitFor();
  const memReq = await page.evaluate(() => window.__memoryReqs.at(-1));
  assert.equal(memReq.temperature, 0);
  assert.match(memReq.messages[1].content, /USER MESSAGE:\nWe adopted a puppy/);

  // The model updates a contradicted memory instead of adding a second one.
  await queueNote('{"ops":[{"op":"update","id":"{{id:Lives in}}","fact":"Lives in Lyon"}]}');
  await normal("Big news: we just finished moving our whole family down to Lyon");
  await waitFor(() => value("location") === "Lives in Lyon", "the updated city");
  assert.equal(all().filter(m => /Lives in/.test(m.value)).length, 1);
  assert.equal(db.prepare("SELECT value FROM memories WHERE key='location' AND status='superseded'").get().value, "Lives in Bordeaux");

  // Questions that are not about the person never wake the note-taker.
  const beforeNotes = await memoryRequests();
  await normal("Explain how volcanoes form");
  await page.waitForTimeout(200);
  assert.equal(await memoryRequests(), beforeNotes);

  // Slash commands are still handled by the app itself.
  const before = await requests();
  await send("/remember hobby: chess", "Got it, I'll remember that.");
  assert.equal(await requests(), before);
  await normal("Can you suggest a new hobby?");
  assert.match(await sys(), /Hobby: chess/);
  assert.equal((await payload()).some(m => m.role === "user" && m.content.includes("/remember")), false);

  // Plain words go to the model, which answers; Prometheus saves right after (Lino, Dec 2026).
  await queueNote('{"ops":[{"op":"update","id":"{{id:Age}}","fact":"Age: 22"},{"op":"add","key":"interest:league-of-legends","category":"interest","fact":"Plays League of Legends"}]}');
  await normal("Can you remember my age (22yo) and that i play league of legends ?");
  assert.match(await sys(), /The user is asking you to remember something/);
  await waitFor(() => value("age") === "Age: 22" && value("interest:league-of-legends") === "Plays League of Legends", "the requested memories");
  await notice.getByText("Saved to memory: Age: 22 · Plays League of Legends").waitFor();
  assert.equal(all().find(m => m.key === "age").source, "explicit");
  // If the model gives nothing usable, the app's own understanding still saves what was asked.
  await normal("Remember that my sister is called Emma");
  await waitFor(() => value("family:sister") === "Their sister is Emma", "the fallback save");
  await notice.getByText("Saved to memory: Their sister is Emma").waitFor();
  await queueNote('{"ops":[{"op":"delete","id":"{{id:Hobby}}"}]}');
  await normal("Forget my hobby please");
  assert.match(await sys(), /The user is asking you to forget something/);
  await waitFor(() => value("custom:hobby") === undefined, "the forgotten hobby");
  await notice.getByText("Memory updated: forgot Hobby: chess").waitFor();
  await normal("What do you remember about me?");
  assert.match(await sys(), /Everything saved about the user/);
  assert.match(await sys(), /- Has a puppy named Max/);

  // Per-chat switch from the sidebar menu.
  await newChat();
  await normal("Tell me a joke");
  const row = side.getByText("Chat Tell", { exact: false }).first();
  await row.click({ button: "right" });
  await page.getByText("Memory in this chat", { exact: true }).click();
  await waitFor(() => db.prepare("SELECT COUNT(*) AS n FROM chats WHERE memory_disabled=1").get().n === 1, "the chat switch");
  await normal("My name is Ignored");
  assert.equal(value("name"), "Name: Alex");
  await normal("What is my name?");
  assert.doesNotMatch(await sys(), /What you know about the user/);
  await send("/memory on", "Memory is on for this chat.");
  await normal("What is my name?");
  assert.match(await sys(), /Name: Alex/);

  // Phrases Lino used with the first version: the model answers, the app saves what it can.
  await newChat();
  await normal("Im good ! Can you save some info about me in your memory ?");
  await normal("Try to save my name and my age (37yo) to the persistent memory");
  await waitFor(() => value("age") === "Age: 37", "the age");
  assert.equal(value("name"), "Name: Alex");

  // Basic mode: no model notes at all.
  await side.getByText("Settings", { exact: true }).click();
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  await page.getByTestId("memory-learning-basic").click();
  await newChat();
  const beforeBasic = await memoryRequests();
  await normal("We are thinking about getting a second puppy soon");
  await page.waitForTimeout(200);
  assert.equal(await memoryRequests(), beforeBasic);

  // Remote models: nothing saved is sent until the person allows it.
  const provider = { id: "memory-test", kind: "openai", name: "Memory test cloud", baseUrl: "http://127.0.0.2:5193/v1", models: [{ id: "gpt-4o", name: "gpt-4o", vision: false, thinking: false, context_length: 8192 }], enabled: ["gpt-4o"] };
  const pref = db.prepare("INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  pref.run("providers", JSON.stringify([provider]));
  pref.run("defaultModel", JSON.stringify("cloud::memory-test::gpt-4o"));
  pref.run("memoryLearning", JSON.stringify("smart"));
  await page.addInitScript(key => { window.__keys = { "memory-test": key }; }, KEY);
  await page.reload();
  await newChat();
  const remoteSystem = () => page.evaluate(() => window.__providerReqs.at(-1).messages[0].content);
  const remoteNotes = () => page.evaluate(() => (window.__memoryReqs || []).filter(r => r.cmd === "provider_chat").length);
  await send("How old am I? I'm turning 38 next month", "Cloud answer to:");
  assert.doesNotMatch(await remoteSystem(), /Age: 37/);
  await page.waitForTimeout(200);
  assert.equal(await remoteNotes(), 0, "the note-taker does not send saved facts to a remote model");
  await side.getByText("Settings", { exact: true }).click();
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  await page.getByRole("switch", { name: "Allow memory with remote models" }).click();
  await newChat();
  await send("How old am I?", "Cloud answer to: How old am I?");
  assert.match(await remoteSystem(), /Age: 37/);
  await send("Could you forget my age?", "Cloud answer to: Could you forget my age?");
  await waitFor(() => value("age") === undefined, "the forgotten age");

  // Memory manager in Settings > Memory: add, edit, pin, delete, search.
  await side.getByText("Settings", { exact: true }).click();
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  const manager = page.getByTestId("memory-manager");
  await manager.getByText("Plays League of Legends").waitFor();
  await manager.getByRole("button", { name: "Add memory" }).click();
  await manager.getByLabel("Memory", { exact: true }).fill("Favourite food is ramen");
  await manager.getByLabel("Kind").selectOption("preference");
  await manager.getByRole("button", { name: "Save" }).click();
  await manager.getByText("Favourite food is ramen").waitFor();
  assert.equal(all().find(m => m.value === "Favourite food is ramen").source, "manual");
  await manager.getByTestId("memory-row").filter({ hasText: "Favourite food is ramen" }).getByTestId("memory-edit").click();
  await manager.getByLabel("Memory", { exact: true }).fill("Favourite food is spicy ramen");
  await manager.getByRole("button", { name: "Save" }).click();
  await manager.getByText("Favourite food is spicy ramen").waitFor();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM memories WHERE value='Favourite food is ramen' AND status='superseded'").get().n, 1);
  await manager.getByTestId("memory-row").filter({ hasText: "spicy ramen" }).getByTestId("memory-pin").click();
  await waitFor(() => all().find(m => /spicy ramen/.test(m.value))?.pinned === 1, "the pin");
  await manager.getByTestId("memory-row").filter({ hasText: "Their sister is Emma" }).getByTestId("memory-delete").click();
  await waitFor(() => value("family:sister") === undefined, "the deleted memory");
  await manager.getByPlaceholder("Search memories").fill("league");
  await waitFor(() => true, "");
  assert.equal(await manager.getByTestId("memory-row").count(), 1);
  await manager.getByPlaceholder("Search memories").fill("");

  // Survives a restart.
  await page.reload();
  await composer.waitFor();
  assert.equal(value("name"), "Name: Alex");
  await side.getByText("Settings", { exact: true }).click();
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  await page.getByRole("button", { name: "Delete all memories" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete all" }).click();
  await page.getByText("Nothing saved yet").waitFor();
  assert.equal(all().length, 0);
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log("PASS memory v2 + manager: on by default, multi-fact notes, smart model notes and updates, relevant recall, commands, per-chat switch, Basic mode, remote consent");
} finally {
  await browser.close();
  server.close();
  ai.server.close();
}
