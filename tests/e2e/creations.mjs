// Creations: the AI's creation blocks become cards, a sandboxed floating window with versions, a library page, export, and Fix it / Retry.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const { server, db, port } = await startBackend(5192);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error" && !/Content Security Policy|Refused to|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 140)); });
page.on("pageerror", (e) => { if (e.message !== "boom" && !/^Uncaught Error: boom/.test(e.message)) errors.push("PAGEERR " + e.message); }); // "boom" is thrown on purpose inside a preview
await page.addInitScript(initScript(port));
await page.addInitScript(() => { window.__replies = []; });
await page.goto(process.env.APP_URL ?? "http://localhost:1420");
await page.waitForSelector("textarea");
let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };
const queue = (t) => page.evaluate((x) => window.__replies.push(x), t);
const ask = async (text, expectCards) => {
  const before = await page.locator('[data-testid="creation-card"]').count();
  await page.fill('[data-testid="composer"] textarea', text);
  await page.keyboard.press("Enter");
  if (expectCards != null) await page.waitForFunction(([n]) => document.querySelectorAll('[data-testid="creation-card"]').length >= n && !document.querySelector("main").innerText.includes("Writing…") && !document.querySelector("main").innerText.includes("Stop"), [before + expectCards]);
};
const lastSystem = async () => (await page.evaluate(() => window.__chatReqs.at(-1))).messages.find((m) => m.role === "system").content;
const frame = () => page.frames().find((f) => f !== page.mainFrame());

const HTML1 = "Here is your page.\n\n```creation\ntitle: Hello page\ntype: html\n---\n<!doctype html><html><head><style>h1{color:#e5560a}</style></head><body><h1 id=\"hi\">Hello</h1><script>document.getElementById('hi').textContent='Hello from script';</script></body></html>\n```\n\nEnjoy!";
await queue(HTML1);
await ask("make me a hello page", 1);

// ---- card and panel
check("answer shows a creation card, not a wall of code", await page.locator('[data-testid="creation-card-title"]').first().innerText() === "Hello page" && !(await page.locator("main").innerText()).includes("document.getElementById"));
check("text around the block is kept", (await page.locator("main").innerText()).includes("Here is your page.") && (await page.locator("main").innerText()).includes("Enjoy!"));
await page.waitForSelector('[data-testid="creation-panel"]');
check("panel opens by itself with the title", (await page.locator('[data-testid="panel-title"]').innerText()) === "Hello page");
{
  const box = await page.locator('[data-testid="creation-panel"]').boundingBox();
  const radius = await page.locator('[data-testid="creation-panel"]').evaluate((e) => getComputedStyle(e).borderTopLeftRadius);
  check("viewer floats as an inset rounded card", box.x >= 6 && box.y >= 40 && parseFloat(radius) >= 8, JSON.stringify({ x: box.x, y: box.y, radius }));
  await page.click('[data-testid="panel-close"]');
  const acts = page.locator('[data-testid="answer-actions"]').first();
  const op = () => acts.evaluate((e) => getComputedStyle(e).opacity);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  check("answer actions are hidden until hover", (await op()) === "0");
  await page.locator('[data-testid="creation-card"]').first().locator("xpath=ancestor::div[contains(@class,'group/msg')][1]").hover();
  await page.waitForTimeout(300);
  check("answer actions show on hover", (await op()) === "1");
  await page.locator('[data-testid="creation-open"]').first().click();
  await page.waitForSelector('[data-testid="creation-panel"]');
  await page.mouse.move(5, 5);
  const plusTip = await page.locator('button[aria-label="Add files, prompts or knowledge"] [role="tooltip"]').count();
  check("the + button has no tooltip", plusTip === 0);
  const hdr = await page.locator('[data-testid="sidebar-header"]').boundingBox();
  const strip = await page.locator('[data-testid="window-strip"]').boundingBox();
  check("sidebar header sits at the top-left, window strip starts to its right", hdr.y === 0 && strip.y === 0 && strip.x >= hdr.x + hdr.width - 1, JSON.stringify({ hdr, strip }));
}
const sys1 = await page.evaluate(() => window.__chatReqs.at(-1).messages.find((m) => m.role === "system").content);
check("AI is taught the creation format", sys1.includes("```creation") && sys1.includes("self-contained"));
check("saved in the database", db.prepare("SELECT COUNT(*) n FROM creations").get().n === 1 && db.prepare("SELECT COUNT(*) n FROM creation_versions").get().n === 1);

// ---- sandbox
const frameEl = page.locator('[data-testid="creation-frame"]');
const sandbox = await frameEl.getAttribute("sandbox");
check("preview frame is sandboxed without same-origin", sandbox === "allow-scripts", String(sandbox));
check("preview frame has a CSP with no network", (await frameEl.getAttribute("csp"))?.includes("default-src 'none'"));
await page.waitForTimeout(400);
const fr = frame();
check("page runs in the preview", (await fr.locator("#hi").innerText()) === "Hello from script");
const probe = await fr.evaluate(async (p) => {
  const out = {};
  try { await fetch("http://localhost:" + p + "/"); out.fetch = "allowed"; } catch { out.fetch = "blocked"; }
  try { void window.parent.document.body; out.parent = "allowed"; } catch { out.parent = "blocked"; }
  try { void localStorage.length; out.storage = "allowed"; } catch { out.storage = "blocked"; }
  try { void window.parent.__TAURI_INTERNALS__; out.tauri = "allowed"; } catch { out.tauri = "blocked"; }
  return out;
}, port);
check("preview cannot use the network", probe.fetch === "blocked", JSON.stringify(probe));
check("preview cannot reach the app or its storage", probe.parent === "blocked" && probe.storage === "blocked" && probe.tauri === "blocked", JSON.stringify(probe));
check("viewer says the preview is isolated", await page.isVisible('[data-testid="sandbox-note"]'));
check("no problem banner for a good page", (await page.locator('[data-testid="panel-problem"]').count()) === 0);

// ---- update = new version; next turn the AI sees the existing creation
await queue("Made it bigger.\n\n```creation\ntitle: Hello page\ntype: html\n---\n<h1 id=\"hi\" style=\"font-size:60px\">Hello bigger</h1>\n```");
await ask("make the title bigger", 1);
await page.waitForFunction(() => document.querySelector('[data-testid="version-label"]')?.textContent === "v2 of 2");
check("same title becomes version 2 of the same creation", db.prepare("SELECT COUNT(*) n FROM creations").get().n === 1 && db.prepare("SELECT MAX(n) m FROM creation_versions").get().m === 2);
check("the AI was shown the current creation", (await lastSystem()).includes("Creations that already exist") && (await lastSystem()).includes("Hello from script"));
await page.click('button[aria-label="Previous version"]');
check("older version can be viewed", (await page.locator('[data-testid="version-label"]').innerText()) === "v1 of 2");
await page.click('[data-testid="tab-code"]');
check("code tab shows that version", (await page.inputValue('[data-testid="code-editor"]')).includes("Hello from script"));
await page.click('[data-testid="restore-version"]');
await page.waitForFunction(() => document.querySelector('[data-testid="version-label"]')?.textContent === "v3 of 3");
check("restore makes a new version", db.prepare("SELECT MAX(n) m FROM creation_versions").get().m === 3);
// edit by hand
await page.fill('[data-testid="code-editor"]', "<h1>By hand</h1>");
await page.click('[data-testid="save-version"]');
await page.waitForFunction(() => document.querySelector('[data-testid="version-label"]')?.textContent === "v4 of 4");
check("editing by hand saves a version", db.prepare("SELECT content FROM creation_versions WHERE n=4").get().content === "<h1>By hand</h1>");

// ---- export
await page.click('[data-testid="export-btn"]');
await page.click("text=Save as .html");
await page.waitForFunction(() => (window.__writes || []).length >= 1);
const w1 = await page.evaluate(() => window.__writes.at(-1));
check("export .html writes the file", w1.cmd === "write_text_file" && w1.path.endsWith("Hello page.html") && w1.contents === "<h1>By hand</h1>", JSON.stringify(w1).slice(0, 200));

// ---- svg, png, markdown
await queue("A logo.\n\n```creation\ntitle: Red circle\ntype: svg\n---\n<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 100 100\" width=\"100\" height=\"100\"><circle cx=\"50\" cy=\"50\" r=\"40\" fill=\"red\"/></svg>\n```");
await ask("draw a red circle", 1);
await page.waitForFunction(() => document.querySelector('[data-testid="panel-title"]')?.textContent === "Red circle");
await page.click('[data-testid="export-btn"]');
await page.click("text=Save as picture");
await page.waitForFunction(() => (window.__writes || []).some((x) => x.cmd === "write_binary_file"));
const w2 = await page.evaluate(() => window.__writes.find((x) => x.cmd === "write_binary_file"));
check("export PNG writes a real PNG", w2.path.endsWith("Red circle.png") && w2.bytes[0] === 137 && w2.bytes[1] === 80 && w2.bytes[2] === 78 && w2.bytes[3] === 71, JSON.stringify(w2.bytes?.slice(0, 8)));
await queue("Notes.\n\n````creation\ntitle: Trip notes\ntype: markdown\n---\n# Trip\n\n```js\nconsole.log(1)\n```\n\n- one\n- two\n````");
await ask("write trip notes", 1);
await page.waitForSelector('[data-testid="md-preview"]');
check("markdown renders as a document, code fence inside is kept", (await page.locator('[data-testid="md-preview"] h1').innerText()) === "Trip" && (await page.locator('[data-testid="md-preview"] li').count()) === 2 && (await page.locator('[data-testid="md-preview"]').innerText()).includes("console.log(1)"));

// ---- broken output: Fix it
await queue("Here.\n\n```creation\ntitle: Broken page\ntype: html\n---\n<h1>Oops</h1><script>throw new Error('boom');</script>\n```");
await ask("make a broken page", 1);
await page.waitForSelector('[data-testid="panel-problem"]');
check("a page that crashes shows a problem with the error", (await page.locator('[data-testid="panel-problem"]').innerText()).includes("boom"));
await queue("Fixed.\n\n```creation\ntitle: Broken page\ntype: html\n---\n<h1>All good</h1>\n```");
await page.click('[data-testid="panel-fix"]');
await page.waitForFunction(() => document.querySelector('[data-testid="version-label"]')?.textContent === "v2 of 2");
const fixReq = await page.evaluate(() => window.__chatReqs.at(-1).messages.filter((m) => m.role === "user").at(-1).content);
check("Fix it asks the AI to repair that creation", fixReq.includes('"Broken page"') && fixReq.includes("boom"), fixReq);
await page.waitForTimeout(500);
check("fixed version has no problem", (await page.locator('[data-testid="panel-problem"]').count()) === 0);

// ---- cut off block: Fix it / Retry on the card
await page.click('[data-testid="panel-close"]');
await queue("Here.\n\n```creation\ntitle: Cut page\ntype: html\n---\n<h1>Half");
await ask("make a cut page", 1);
await page.waitForSelector('[data-testid="creation-problem"]');
check("a cut-off creation is flagged on its card", (await page.locator('[data-testid="creation-problem"]').innerText()).includes("cut off"));
await queue("Redone.\n\n```creation\ntitle: Cut page\ntype: html\n---\n<h1>Whole</h1>\n```");
const reqsBefore = await page.evaluate(() => window.__chatReqs.length);
await page.evaluate(() => { window.__replies.unshift("Patched.\n\n```creation\ntitle: Cut page\ntype: html\n---\n<h1>Whole</h1>\n```"); });
const progressSeen = await page.evaluate(async () => {
  const b = document.querySelector('[data-testid="creation-fix"]');
  b.click();
  b.click();
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 10));
    const t = document.querySelector('[data-testid="creation-progress"]');
    if (t) return t.textContent + "|" + !!document.querySelector('[data-testid="creation-retry"]:disabled');
  }
  return false;
});
check("Fix it turns the card into an in-progress state with buttons disabled", progressSeen === "Fixing it…|true", String(progressSeen));
await page.waitForTimeout(800);
check("double-clicking Fix it sends only one request", (await page.evaluate(() => window.__chatReqs.length)) === reqsBefore + 1);
await page.click('[data-testid="creation-retry"]');
await page.waitForFunction((n) => window.__chatReqs.length === n + 2, reqsBefore);
await page.waitForTimeout(800);
check("Retry answers again and the problem is gone", (await page.locator('[data-testid="creation-problem"]').count()) === 0);

// ---- library
await page.locator("aside").getByText("Creations", { exact: true }).click();
await page.waitForSelector('[data-testid="creation-tile"]');
check("library lists every creation", (await page.locator('[data-testid="creation-tile"]').count()) === db.prepare("SELECT COUNT(*) n FROM creations").get().n && db.prepare("SELECT COUNT(*) n FROM creations").get().n === 5);
await page.fill('[data-testid="creations-search"]', "circle");
check("search narrows the library", (await page.locator('[data-testid="creation-tile"]').count()) === 1);
await page.fill('[data-testid="creations-search"]', "");
await page.click('[data-testid="filter-markdown"]');
check("type filter works", (await page.locator('[data-testid="creation-tile"]').count()) === 1 && (await page.locator('[data-testid="creation-tile"]').innerText()).includes("Trip notes"));
await page.click('[data-testid="filter-all"]');
await page.locator('[data-testid="creation-tile"]', { hasText: "Red circle" }).hover();
await page.locator('[data-testid="creation-tile"]', { hasText: "Red circle" }).locator('[data-testid="creation-pin"]').click();
await page.waitForTimeout(300);
check("pinned creation moves to the top", (await page.locator('[data-testid="creation-tile"]').first().innerText()).includes("Red circle"));
await page.locator('[data-testid="creation-tile"]', { hasText: "Trip notes" }).hover();
await page.locator('[data-testid="creation-tile"]', { hasText: "Trip notes" }).locator('[data-testid="creation-delete"]').click();
await page.click('[data-testid="creation-delete-confirm"]');
await page.waitForTimeout(300);
check("delete removes it", db.prepare("SELECT COUNT(*) n FROM creations WHERE title='Trip notes'").get().n === 0 && db.prepare("SELECT COUNT(*) n FROM creation_versions").get().n > 0);
await page.locator('[data-testid="creation-tile"]', { hasText: "Hello page" }).click();
await page.waitForFunction(() => document.querySelector('[data-testid="panel-title"]')?.textContent === "Hello page");
check("opening from the library shows the panel", true);
// The same non-modal floating window overlays the gallery without replacing it.
check("gallery remains mounted beneath the floating viewer", await page.isVisible('[data-testid="main-col"]') && await page.isVisible('[data-testid="creation-tile"]') && !(await page.isVisible('[data-testid="viewer-divider"]')));
await page.click('[data-testid="panel-close"]');
await page.waitForSelector('[data-testid="creation-tile"]');
check("closing returns to the gallery", true);
// From a chat: the viewer floats above the full-width conversation and composer remains accessible.
const helloChat = db.prepare("SELECT c.title FROM creations x JOIN chats c ON c.id = x.chat_id WHERE x.title='Hello page'").get().title;
await page.locator('[data-testid="chat-history"]').getByText(helloChat, { exact: true }).first().click();
const mainBefore = await page.locator('[data-testid="main-col"]').boundingBox();
await page.locator('[data-testid="creation-open"]').first().click();
await page.waitForSelector('[data-testid="creation-panel"]');
await page.waitForTimeout(300);
const wPanel = await page.locator('[data-testid="creation-panel"]').boundingBox();
const wMain = await page.locator('[data-testid="main-col"]').boundingBox();
const comp = await page.getByTestId("composer").boundingBox();
check("viewer floats without squeezing chat or covering composer", Math.abs(wMain.width - mainBefore.width) < 1 && wPanel.y + wPanel.height <= comp.y && wPanel.x >= wMain.x, JSON.stringify({wPanel,wMain,comp}));
const drag = await page.getByTestId("creation-drag").boundingBox();
await page.mouse.move(drag.x + 30, drag.y + 10); await page.mouse.down(); await page.mouse.move(drag.x - 10, drag.y - 5, {steps: 4}); await page.mouse.up();
const moved = await page.getByTestId("creation-panel").boundingBox();
check("dragging moves the floating window", moved.x < wPanel.x - 10 && moved.y < wPanel.y, JSON.stringify({moved,wPanel}));
const handle = await page.getByTestId("creation-resize").boundingBox();
await page.mouse.move(handle.x + 8, handle.y + 8); await page.mouse.down(); await page.mouse.move(handle.x - 112, handle.y - 52, {steps: 4}); await page.mouse.up();
const resized = await page.getByTestId("creation-panel").boundingBox();
check("resize handle changes viewer size, not chat", resized.width < moved.width - 80 && resized.height < moved.height - 30 && Math.abs((await page.getByTestId("main-col").boundingBox()).width - mainBefore.width) < 1, JSON.stringify({resized,moved}));
for (const size of [{width:1280,height:720},{width:860,height:560}]) {
  await page.setViewportSize(size); await page.waitForTimeout(350);
  const box = await page.getByTestId("creation-panel").boundingBox();
  const composer = await page.getByTestId("composer").boundingBox();
  check("floating window fits resized desktop " + size.width, box.x >= 0 && box.x + box.width <= size.width + 1 && box.y + box.height <= composer.y + 1 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), JSON.stringify({box,composer}));
}
await page.keyboard.press("Escape");
await page.waitForSelector('[data-testid="creation-panel"]', { state: "detached" });
check("Esc closes the viewer", true);
check("no React errors", errors.length === 0, JSON.stringify(errors.slice(0, 3)));
await browser.close(); server.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
