// Attaching text files and pictures: picker, drag and drop, paste, vision check, what the model receives.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const { server, port } = await startBackend(5195);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 120)); });
page.on("pageerror", (e) => errors.push("PAGEERR " + e.message));
await page.addInitScript(initScript(port));
await page.goto(process.env.APP_URL ?? "http://localhost:1420");
await page.waitForSelector("textarea");
let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADq0mDTLvAAAAAElFTkSuQmCC", "base64");
const lastReq = () => page.evaluate(() => window.__chatReqs.at(-1));
const sendBtn = page.locator('button[title="Send (Enter)"]');

// 1. text file via the picker
await page.setInputFiles('[data-testid="file-input"]', { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Secret code is 4242") });
await page.waitForSelector("text=notes.txt");
check("chip shown for text file", true);
await page.fill("textarea", "what is the code?");
await page.keyboard.press("Enter");
await page.waitForSelector("text=Mock answer to:");
let req = await lastReq();
const lastUser = req.messages.filter((m) => m.role === "user").at(-1);
check("model receives file contents", lastUser.content.includes("Secret code is 4242") && lastUser.content.includes("what is the code?"), lastUser.content);
check("bubble shows the question, not the file text", !(await page.locator("div.rounded-br-md").first().innerText()).includes("4242"));
check("file chip in the sent message", (await page.locator("main, body").first().innerText()).includes("notes.txt"));

// 2. picture with a model that cannot see
await page.setInputFiles('[data-testid="file-input"]', { name: "shot.png", mimeType: "image/png", buffer: PNG });
await page.waitForSelector("text=can't see pictures");
await page.fill("textarea", "describe");
check("send blocked without a vision model", await sendBtn.isDisabled());

// switch to the vision model
await page.click('button:has-text("mock:1b")'); await page.click("text=vision:1b");
await page.waitForTimeout(300);
check("warning gone with vision model", !(await page.isVisible("text=can't see pictures")));
await sendBtn.click();
await page.waitForFunction(() => window.__chatReqs.length >= 2);
req = await lastReq();
const imgMsg = req.messages.filter((m) => m.role === "user").at(-1);
check("model receives the picture", Array.isArray(imgMsg.images) && imgMsg.images.length === 1 && imgMsg.images[0].length > 100);
check("picture shown in chat", (await page.locator("img[alt='shot.png']").count()) === 1);

// 3. drag and drop + unsupported type
await page.waitForSelector("text=Mock answer to: describe");
await page.evaluate(() => {
  const dt = new DataTransfer();
  dt.items.add(new File(["a,b\n1,2"], "table.csv", { type: "text/csv" }));
  dt.items.add(new File(["PK"], "archive.zip", { type: "application/zip" }));
  const box = document.querySelector("textarea").closest("div.relative");
  box.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
});
await page.waitForSelector("text=table.csv");
check("dropped csv attached", true);
check("unsupported type explained", await page.isVisible("text=archive.zip: this kind of file isn't supported yet"));
await page.click('button[aria-label="Remove table.csv"]');
check("chip can be removed", (await page.locator("text=table.csv").count()) === 0);

// 4. pasted image
await page.evaluate(() => {
  const dt = new DataTransfer();
  dt.items.add(new File([new Uint8Array([137,80,78,71])], "image.png", { type: "image/png" }));
  const e = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
  document.querySelector("textarea").dispatchEvent(e);
});
await page.waitForTimeout(500);

// 4b. PDF and Word
const fx = (n) => new URL("./fixtures/" + n, import.meta.url).pathname;
await page.setInputFiles('[data-testid="file-input"]', [fx("hello.pdf"), fx("hello.docx")]);
await page.waitForSelector("text=hello.docx", { timeout: 10000 });
check("pdf and docx chips shown", (await page.locator("text=hello.pdf").count()) >= 1);
await page.fill("textarea", "summarize the documents");
await sendBtn.click();
await page.waitForFunction(() => window.__chatReqs.length >= 3);
const docReq = (await lastReq()).messages.filter((m) => m.role === "user").at(-1).content;
check("model receives PDF text", docReq.includes("Hello PDF 777"), docReq.slice(0, 200));
check("model receives Word text", docReq.includes("Hello Word 888"), docReq.slice(0, 200));
await page.waitForSelector("text=Mock answer to: summarize");

// 5. survives switching chats (stored in the database)
await page.click("text=New chat"); await page.waitForTimeout(300);
await page.click("aside >> text=/Chat|notes|what/ >> nth=0"); await page.waitForTimeout(500);
check("attachments still there after reopening chat", (await page.locator("img[alt='shot.png']").count()) === 1 && (await page.locator("text=notes.txt").count()) >= 1);
check("no React errors", errors.length === 0, JSON.stringify(errors.slice(0, 3)));
await page.screenshot({ path: "/tmp/e2e-att.png" });
await browser.close(); server.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
