// A real UI and SQLite database, with controlled model and database failures.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }
const { server, db, port } = await startBackend(5196);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.message));
await page.addInitScript(initScript(port));
const composer = page.locator("textarea").last();
const stop = page.getByRole("button", { name: "Stop", exact: true });
const sendButton = page.getByRole("button", { name: "Send", exact: true });
const newChat = () => page.getByText("New chat", { exact: true }).first().click();
const openChat = (title) => page.locator("aside").getByText(title, { exact: true }).first().click();
const send = async (text) => {
  await composer.fill(text);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="Send"]')?.disabled && !!document.querySelector('button[aria-label="Send"]'));
  await composer.press("Enter");
};
const waitSaved = async (answer) => {
  await page.getByText(answer, { exact: false }).first().waitFor();
  await stop.waitFor({ state: "detached" });
};
const userMessage = (content) => db.prepare("SELECT * FROM messages WHERE role='user' AND content=?").get(content);
const answers = (id) => db.prepare("SELECT * FROM messages WHERE role='assistant' AND reply_to=?").all(id);
try {
  await page.goto(process.env.APP_URL ?? "http://localhost:1420");
  await composer.waitFor();
  await send("alpha first");
  await waitSaved("Mock answer to: alpha first");
  await page.locator("aside").getByText("Chat alpha", { exact: true }).waitFor();
  const alpha = userMessage("alpha first");
  assert.ok(alpha);

  // A slow generation can run while navigating, but another send must not disappear.
  await send("alpha slow");
  await stop.waitFor();
  await page.waitForFunction(() => window.__chatReqs.some((r) => r.messages.at(-1)?.content === "alpha slow"));
  await newChat();
  await composer.fill("beta draft kept");
  assert.equal(await sendButton.isDisabled(), true);
  await composer.press("Enter");
  assert.equal(await composer.inputValue(), "beta draft kept");
  assert.equal(userMessage("beta draft kept"), undefined);
  await openChat("Chat alpha");
  assert.equal(await composer.inputValue(), "");
  await stop.click();
  await waitSaved("Response stopped. You can regenerate it.");
  assert.equal(answers(userMessage("alpha slow").id).length, 1);
  assert.equal(answers(userMessage("alpha slow").id)[0].error, "Response stopped.");
  await newChat();
  assert.equal(await composer.inputValue(), "beta draft kept");
  await composer.press("Enter");
  await waitSaved("Mock answer to: beta draft kept");
  assert.notEqual(userMessage("beta draft kept").chat_id, alpha.chat_id);
  console.log("PASS switched chat draft retained; stopped response saved exactly once");

  // Failed DB writes preserve the composer's input and allow retry.
  await page.evaluate(() => { window.__failUserInsert = true; });
  await send("keep after write failure");
  await page.getByText(/Could not send your message:/).waitFor();
  await stop.waitFor({ state: "detached" });
  assert.equal(await composer.inputValue(), "keep after write failure");
  assert.equal(userMessage("keep after write failure"), undefined);
  await composer.press("Enter");
  await waitSaved("Mock answer to: keep after write failure");
  console.log("PASS failed send keeps input and can be retried");

  // Errors, missing terminal signals, and duplicate terminals never strand the chat.
  for (const [fault, prompt, output] of [
    ["reject", "backend rejection", "Mock model unavailable"],
    ["missing-terminal", "missing terminal", "The model disconnected before completing its answer"],
    ["duplicate-terminal", "duplicate terminal", "One answer"],
  ]) {
    await page.evaluate((f) => { window.__chatFault = f; }, fault);
    await send(prompt);
    await waitSaved(output);
    assert.equal(answers(userMessage(prompt).id).length, 1);
  }
  await send("after failures");
  await waitSaved("Mock answer to: after failures");
  console.log("PASS failed and duplicate terminal events recover without duplicate answers");

  // A regenerated first answer must not be erased when editing a later question.
  await openChat("Chat alpha");
  const regenerate = page.getByRole("button", { name: "Regenerate", exact: true }).first();
  await regenerate.click({ force: true });
  await page.waitForFunction(async (p) => {
    const result = await fetch(`http://localhost:${p}/`, { method: "POST", body: JSON.stringify({ op: "select", query: "SELECT COUNT(*) AS n FROM messages WHERE role='assistant' AND content LIKE 'Mock answer to: alpha first%'", values: [] }) });
    return (await result.json())[0].n === 2;
  }, port);
  await stop.waitFor({ state: "detached" });
  const edit = page.getByRole("button", { name: "Edit and resend", exact: true }).last();
  await edit.click({ force: true });
  const editor = page.locator("textarea").first();
  await editor.fill("alpha corrected");
  await editor.press("Enter");
  await waitSaved("Mock answer to: alpha corrected");
  assert.equal(answers(alpha.id).length, 2);
  assert.equal(answers(userMessage("alpha corrected").id).length, 1);
  assert.equal(userMessage("alpha slow"), undefined);
  assert.deepEqual(pageErrors, []);
  console.log("PASS editing a later turn preserves earlier answer versions");
} finally {
  await browser.close();
  server.close();
  db.close();
}
