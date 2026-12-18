// Workspace pages, search and companion appearance controls.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const { server, db, port } = await startBackend(5198);
const now = Date.now();
db.exec(`INSERT INTO projects (id,name,instructions,created_at,updated_at) VALUES ('p1','Spanish learning','',${now},${now}),('p2','Camping trip','',${now},${now});
INSERT INTO chats (id,project_id,title,created_at,updated_at) VALUES ('c1','p1','Spanish verb drills',${now},${now}),('c2',NULL,'How camels survive',${now},${now});
INSERT INTO notes (id,title,content,created_at,updated_at) VALUES ('n1','Camel facts','humps store fat',${now},${now});`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 120)); });
page.on("pageerror", (e) => errors.push("PAGEERR " + e.message));
await page.addInitScript(initScript(port));
await page.goto(process.env.APP_URL ?? "http://localhost:1420");
await page.waitForSelector("textarea");
let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };
const side = page.locator("aside");

check("no flame in the top bar", (await page.locator("[data-tauri-drag-region] > img").count()) === 0);
for (const n of ["New chat", "Search", "Projects", "Knowledge", "Creations", "Settings"]) check(`sidebar has ${n}`, await side.getByText(n, { exact: true }).first().isVisible());
const navOrder = await side.locator("nav[aria-label=Main] button").allInnerTexts();
check("sidebar order follows the Comet contract", navOrder.map((t) => t.split("\n")[0].trim()).join(",") === "New chat,Search,Projects,Knowledge,Creations", navOrder.join(","));

// Projects page
await side.getByText("Projects", { exact: true }).click();
check("projects page lists projects", await page.isVisible("h1:has-text('Projects')") && await page.isVisible("text=Spanish learning") && await page.isVisible("text=Camping trip"));
check("project chat count", await page.isVisible("text=1 chat"));
await page.click("text=Spanish learning");
check("opening a project shows its chats", await side.getByText("Spanish verb drills").isVisible() && !(await side.getByText("How camels survive").isVisible()));
await page.screenshot({ path: "/tmp/ui-projects.png" });

// Knowledge page
await side.getByText("Knowledge", { exact: true }).click();
check("knowledge page", await page.isVisible("h1:has-text('Knowledge')") && await page.isVisible("text=1 note"));
await page.locator("main").getByText("Notes", { exact: true }).first().click();
check("collection opens notes", await page.isVisible("text=Camel facts"));
await page.screenshot({ path: "/tmp/ui-knowledge.png" });

// Search modal
await page.keyboard.press("Control+k");
await page.waitForSelector("[role=dialog] input");
check("ctrl+k opens search", true);
await page.fill("[role=dialog] input", "camel");
await page.waitForTimeout(400);
check("finds chat and note", await page.isVisible("[role=dialog] >> text=How camels survive") && await page.isVisible("[role=dialog] >> text=Camel facts"));
await page.keyboard.press("Enter");
check("enter opens the chat", !(await page.isVisible("[role=dialog]")) && await page.isVisible("textarea"));

// Settings page
await side.getByText("Settings", { exact: true }).click();
for (const n of ["General", "Appearance", "Personalization", "Memory", "Models", "Tools & Connectors", "Privacy & Security", "Data & Storage", "About"]) {
  await page.locator("nav").getByText(n, { exact: true }).click();
  check(`settings section ${n}`, await page.isVisible(`h2:has-text("${n}")`));
}
await page.locator("nav").getByText("General", { exact: true }).click();
check("Companion sounds switch", await page.getByLabel("Companion sounds", { exact: true }).isVisible());
await page.getByRole("button", { name: "Preview" }).nth(1).click();
await page.locator("nav").getByText("Appearance", { exact: true }).click();
check("Comet hides the pixel icon option", !(await page.isVisible("button:has-text('Chunky pixel art')")));
await page.click('[data-testid="companion-mochi"]');
await page.waitForFunction(() => document.documentElement.dataset.companion === "mochi");
const seed = () => document.documentElement.style.getPropertyValue("--pm-seed");
check("Mochi uses pink", await page.evaluate(seed) === "#d45c8a");
const bg = () => document.documentElement.style.getPropertyValue("--pm-bg");
const tinted = await page.evaluate(bg);
check("Mochi tints the background", tinted !== "#fafafa" && tinted !== "#181818");
await page.getByLabel("Tint the app", { exact: true }).click();
await page.waitForFunction(() => ["#fafafa", "#181818"].includes(document.documentElement.style.getPropertyValue("--pm-bg")));
check("Tint can be turned off", true);
await page.getByLabel("Tint the app", { exact: true }).click();
await page.getByLabel("Accent colour", { exact: true }).fill("#126699");
await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--pm-seed") === "#126699");
await page.click('[data-testid="companion-sprout"]');
await page.waitForFunction(() => document.documentElement.dataset.companion === "sprout");
check("Changing theme restores its accent", await page.evaluate(seed) === "#4e8a57");
await page.getByLabel("Show landscape").click();
await page.click('[data-testid="nav-new-chat"]');
await page.waitForSelector('[data-testid="home-hero"]');
check("Landscape can be disabled", !(await page.isVisible(".home-sky")));
check("no React errors", errors.length === 0, JSON.stringify(errors.slice(0, 2)));
await browser.close(); server.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
