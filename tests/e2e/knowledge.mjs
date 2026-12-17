// Knowledge base: collections, adding and indexing files, quoting sources in chat, reading a document, upgrading to embeddings.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const { server, port } = await startBackend(5194);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 120)); });
page.on("pageerror", (e) => errors.push("PAGEERR " + e.message));
await page.addInitScript(initScript(port));
await page.goto(process.env.APP_URL ?? "http://localhost:1420");
await page.waitForSelector("textarea");
let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };
const side = page.locator("aside");
const fx = (n) => new URL("./fixtures/" + n, import.meta.url).pathname;
const lastReq = () => page.evaluate(() => window.__chatReqs.at(-1));
const system = async () => (await lastReq()).messages.find((m) => m.role === "system").content;

// 1. make a collection
await side.getByText("Knowledge", { exact: true }).click();
await page.click("button:has-text('New collection') >> nth=0");
await page.fill("input[placeholder*='Research papers']", "Camels");
await page.click("button:has-text('Create')");
await page.waitForSelector("h1:has-text('Camels')");
check("collection page opens after creating", await page.isVisible("text=Drop files here"));

// 2. add files (picker) and wait for indexing
await page.setInputFiles('[data-testid="kb-file-input"]', [
  { name: "camel.txt", mimeType: "text/plain", buffer: Buffer.from("Camels store fat in their humps, not water. The hump lets a camel travel for days without food.") },
  { name: "cooking.md", mimeType: "text/markdown", buffer: Buffer.from("# Pasta\n\nBoil salted water, add spaghetti for nine minutes and drain well.") },
]);
await page.setInputFiles('[data-testid="kb-file-input"]', fx("hello.pdf"));
await page.waitForFunction(() => document.querySelectorAll('[data-testid="doc-row"]').length === 3);
await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="doc-row"]')].every((r) => /Ready/.test(r.textContent)), null, { timeout: 15000 });
check("three documents indexed", true);
check("pdf is readable", (await page.locator('[data-testid="doc-row"]:has-text("hello.pdf")').innerText()).includes("Ready"));
check("keyword mode noted", (await page.locator('[data-testid="doc-row"]:has-text("camel.txt")').innerText()).includes("words"));

// unsupported file shows a failure but keeps the others
await page.setInputFiles('[data-testid="kb-file-input"]', { name: "pack.zip", mimeType: "application/zip", buffer: Buffer.from("PK") });
await page.waitForSelector('[data-testid="doc-row"]:has-text("Failed")');
check("unsupported file marked Failed", true);
await page.click('button[aria-label="Remove pack.zip"]');

// 3. back on the home page the card summarises it
await page.click('button[aria-label="Back to Knowledge"]');
check("collection card shows 3 documents", await page.isVisible("text=3 documents"));
check("install-search-model banner", await page.isVisible("text=matching words"));
await page.screenshot({ path: "/tmp/kb-home.png" });

// 4. ask the collection
await page.click('[data-testid="collection-card"]');
check("collection says no project uses it yet", (await page.locator('[data-testid="collection-projects"]').innerText()).includes("No project yet"));
await page.click('[data-testid="collection-study"] >> button:has-text("Quiz me")');
await page.waitForSelector('[data-testid="knowledge-chips"] >> text=Camels');
check("Quiz me starts a chat with the collection and a quiz prompt", (await page.inputValue("textarea")).startsWith("Quiz me on “Camels”"));
await page.fill("textarea", "");
await side.getByText("Knowledge", { exact: true }).click();
await page.click('[data-testid="collection-card"]');
await page.click("button:has-text('Ask this collection')");
await page.waitForSelector('[data-testid="knowledge-chips"] >> text=Camels');
check("chat starts with the collection attached", true);
await page.fill("textarea", "Where do camels store fat in the hump?");
await page.keyboard.press("Enter");
await page.waitForSelector('[data-testid="source-chip"]');
let sys = await system();
check("model gets the camel passage", sys.includes('[1] From "camel.txt"') && sys.includes("store fat in their humps"), sys.slice(-300));
check("unrelated document not quoted", !sys.includes("spaghetti"));
check("source chip names the document", (await page.locator('[data-testid="source-chip"]').first().innerText()).includes("camel.txt"));
await page.screenshot({ path: "/tmp/kb-chat.png" });

// 5. click the source: opens the document at that passage
await page.locator('[data-testid="source-chip"]').first().click();
await page.waitForSelector('[data-testid="passage-hit"]');
check("source opens the highlighted passage", (await page.locator('[data-testid="passage-hit"]').innerText()).includes("store fat in their humps"));
await page.click("button:has-text('Text')");
check("full text readable", (await page.locator('[data-testid="doc-text"]').innerText()).includes("travel for days"));
check("document says which chat quoted it", (await page.locator('[data-testid="quoted-in"]').innerText()).includes("Quoted in"));
await page.screenshot({ path: "/tmp/kb-viewer.png" });
await page.click('button[aria-label="Back to Camels"]');

// 6. install the search model, re-index, ask again (now by meaning)
await page.click('button[aria-label="Back to Knowledge"]');
await page.click("button:has-text('Install')");
await page.waitForSelector("text=indexed by words only", { timeout: 15000 });
check("after installing, offers to re-index", true);
await page.click("button:has-text('Re-index')");
await page.waitForSelector("text=indexed by words only", { state: "detached", timeout: 15000 });
await page.click('[data-testid="collection-card"]');
check("documents now searched by meaning", !(await page.locator('[data-testid="doc-row"]:has-text("camel.txt")').innerText()).includes("words"));
await page.click("button:has-text('Ask this collection')");
await page.fill("textarea", "camels hump fat");
await page.keyboard.press("Enter");
await page.waitForFunction(() => window.__chatReqs.length >= 2);
await page.waitForSelector('[data-testid="source-chip"]');
sys = await system();
check("embedding search finds the passage", sys.includes("store fat in their humps") && (await page.evaluate(() => window.__embedCalls)) > 0, sys.slice(-200));
check("search model hidden from the chat model menu", !(await page.locator("button:has-text('nomic-embed-text')").count()));

// 7. a chat without knowledge gets no passages
await page.click("text=New chat");
await page.fill("textarea", "camels hump fat again");
await page.keyboard.press("Enter");
await page.waitForFunction(() => window.__chatReqs.length >= 3);
check("no collection, no passages", !(await system()).includes("From \"camel.txt\""));

// 8. delete the collection
await side.getByText("Knowledge", { exact: true }).click();
await page.click('[data-testid="collection-card"]');
await page.click('button[aria-label="Collection options"]');
await page.click("text=Delete collection");
await page.click("button:has-text('Delete') >> nth=-1");
await page.waitForSelector("text=New collection");
check("collection deleted", (await page.locator('[data-testid="collection-card"]').count()) === 0);
check("no React errors", errors.length === 0, JSON.stringify(errors.slice(0, 3)));
await browser.close(); server.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
