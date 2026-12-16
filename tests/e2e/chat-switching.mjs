// Regression test: switching between chats (also while answers stream) must never show one chat's
// messages in another chat or on the New chat screen.
// Root cause it guards: a user message and its answer shared one React key, so React left old messages on screen.
// Run: npm run dev (in another terminal), then: node tests/e2e/chat-switching.mjs
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const URL = process.env.APP_URL ?? "http://localhost:1420";
const { server, db, port } = await startBackend();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.addInitScript(initScript(port));
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
const reactErrors = [];
page.on("console", (m) => { if (m.type() === "error") reactErrors.push(m.text().slice(0, 120)); });
await page.goto(URL);
await page.waitForSelector("textarea");

const userBubbles = async () => page.$$eval("[data-testid=\"user-bubble\"]", (els) => els.map((e) => e.textContent.trim()));
const send = async (t) => { await page.fill("textarea", t); await page.keyboard.press("Enter"); };
const newChat = async () => page.click("text=New chat");
const openChat = async (title) => page.click(`aside >> text=${title}`, { timeout: 3000 }).catch(() => page.click(`text=${title}`));
const settle = (ms = 400) => page.waitForTimeout(ms);
let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };

// chat A and chat B
await send("alpha one"); await page.waitForSelector("text=Mock answer to: alpha one"); await settle();
await newChat(); await settle();
check("new chat screen empty after chat A", (await userBubbles()).length === 0, JSON.stringify(await userBubbles()));
await send("bravo one"); await page.waitForSelector("text=Mock answer to: bravo one"); await settle();
await send("bravo two slow"); // streaming while we switch
await settle(150);
await page.screenshot({ path: "/tmp/e2e-1.png" });
const chats = db.prepare("select id,title from chats order by created_at").all();
console.log("chats:", chats.map((c) => c.title));
const msgs = () => db.prepare("select chat_id, role, content from messages order by created_at").all().map((m) => m.role[0] + ":" + m.content.slice(0, 22) + "@" + chats.findIndex((c) => c.id === m.chat_id));
console.log("db:", msgs());
for (let round = 0; round < 3; round++) {
  await page.click(`text=${chats[0].title} >> nth=0`); await settle(100);
  let b = await userBubbles();
  check(`round ${round}: chat A shows only alpha`, b.every((x) => x.includes("alpha")), JSON.stringify(b));
  await page.click(`text=${chats[1].title} >> nth=0`); await settle(100);
  b = await userBubbles();
  check(`round ${round}: chat B shows only bravo`, b.every((x) => x.includes("bravo")), JSON.stringify(b));
  await newChat(); await settle(100);
  b = await userBubbles();
  check(`round ${round}: New chat screen has no messages`, b.length === 0, JSON.stringify(b));
}
await settle(2500);
console.log("db end:", msgs());
await page.screenshot({ path: "/tmp/e2e-2.png" });
check("no React errors (e.g. duplicate keys)", reactErrors.length === 0, JSON.stringify(reactErrors.slice(0, 2)));
await browser.close(); server.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
