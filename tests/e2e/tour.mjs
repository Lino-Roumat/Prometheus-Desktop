// A screenshot tour of every screen and state, in light and dark (not a test: it never fails).
// Usage: npm run dev, then `node tests/e2e/tour.mjs <out-dir> [theme] [icons]`.
import fs from "node:fs";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const out = process.argv[2] ?? "/tmp/tour";
const theme = process.argv[3] ?? "clay";
const icons = process.argv[4] ?? "line";
const only = process.env.MODES ? process.env.MODES.split(",") : ["light", "dark"];
fs.mkdirSync(out, { recursive: true });

const CODE = "```python\ndef litres_to_gallons(litres):\n    return litres * 0.264172\n\nprint(litres_to_gallons(100))  # 26.4\n```";
const ANSWER = `Camels do not store water in their humps. The hump holds **fat**, which the body can break down for energy when food is scarce.\n\n- They lose very little water through sweat and breath.\n- Their blood cells are oval, so they keep flowing when the animal is dehydrated.\n- A thirsty camel can drink up to \`100 litres\` in about ten minutes.\n\n${CODE}\n\n| Animal | Days without water |\n| --- | --- |\n| Camel | 15 |\n| Human | 3 |`;

for (const mode of only) {
  const { server, db, port } = await startBackend(5300 + only.indexOf(mode));
  const now = Date.now(), DAY = 86400000;
  const q = (s) => s.replace(/'/g, "''");
  db.exec(`INSERT INTO settings (key,value) VALUES ('themeId','"${theme}"'),('colorMode','"${mode}"'),('clayMigrated','true'),('iconStyle','"${icons}"');
INSERT INTO projects (id,name,instructions,created_at,updated_at) VALUES ('p1','Content Creation','Write in a friendly tone.',${now},${now}),('p2','Camping trip','',${now - DAY},${now - DAY});
INSERT INTO chats (id,project_id,title,pinned,created_at,updated_at) VALUES
 ('c1',NULL,'How camels survive without water',1,${now},${now}),
 ('c2',NULL,'Explain Rust lifetimes simply',0,${now},${now - 1000}),
 ('c3','p1','YouTube Content Creation Plan',0,${now},${now - 2000}),
 ('c4',NULL,'Trip to Lisbon in March',0,${now - DAY},${now - DAY}),
 ('c5',NULL,'Rewrite my CV summary',0,${now - 3 * DAY},${now - 3 * DAY}),
 ('c6',NULL,'Home network troubleshooting with a very long title that will not fit',0,${now - 9 * DAY},${now - 9 * DAY});
INSERT INTO messages (id,chat_id,role,content,thinking,thinking_ms,model,created_at,reply_to,active,tokens_per_sec,sources) VALUES
 ('m1','c1','user','Can you explain how camels survive without water for so long?',NULL,NULL,NULL,${now - 5000},NULL,1,NULL,NULL),
 ('m2','c1','assistant','${q(ANSWER)}','The user asks about camels. I should mention fat in the hump, water conservation and oval blood cells.',160000,'mock:1b',${now - 4000},'m1',1,42.5,'[{"n":1,"collection_id":"k1","doc_id":"d1","doc":"camel-facts.pdf","text":"Camels can drink 100 litres in ten minutes.","score":0.9}]'),
 ('m3','c3','user','Plan my YouTube channel',NULL,NULL,NULL,${now - 3000},NULL,1,NULL,NULL),
 ('m4','c3','assistant','Here is a plan.',NULL,NULL,'mock:1b',${now - 2000},'m3',1,30,NULL);
INSERT INTO notes (id,title,content,created_at,updated_at) VALUES ('n1','Camel facts','Humps store fat, not water.',${now},${now});
INSERT INTO collections (id,name,icon,created_at) VALUES ('k1','Animal facts',NULL,${now}),('k2','Recipes','🍳',${now});
INSERT INTO documents (id,collection_id,name,mime,size,text,status,progress,chunk_count,embedded,created_at) VALUES
 ('d1','k1','camel-facts.pdf','application/pdf',120400,'Camels can drink 100 litres in ten minutes.','ready',100,3,0,${now}),
 ('d2','k1','desert-notes.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',40200,'','indexing',40,0,0,${now});`);

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: mode });
  page.setDefaultTimeout(6000);
  await page.addInitScript(initScript(port));
  await page.addInitScript(() => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    window.__TAURI_INTERNALS__.invoke = async (cmd, a) => {
      if (cmd === "plugin:updater|check" && window.__offerUpdate) return { rid: 1, currentVersion: "0.5.5", version: "0.5.6", date: null, body: "Polish", rawJson: {} };
      return inv(cmd, a);
    };
  });
  await page.goto(process.env.APP_URL ?? "http://localhost:1420");
  await page.waitForSelector("textarea");
  await page.waitForTimeout(600);
  const side = page.locator("aside");
  const shot = async (name, opts = {}) => { await page.waitForTimeout(opts.wait ?? 350); await page.screenshot({ path: `${out}/${name}-${mode}.png`, ...opts.clip ? { clip: opts.clip } : {} }); };
  const tryDo = async (label, f) => { try { await f(); } catch (e) { console.log("skip", label, String(e.message).split("\n")[0]); } };

  await shot("01-chat-empty");
  await tryDo("model menu", async () => { await page.locator("form, footer, main").getByText("mock:1b").last().click(); await shot("02-model-menu"); await page.keyboard.press("Escape"); });
  await tryDo("chat", async () => { await side.getByText("How camels survive", { exact: false }).first().click(); await shot("03-chat"); });
  await tryDo("thought open", async () => { await page.getByText("Thought for", { exact: false }).first().click(); await shot("04-thought-open"); await page.getByText("Thought for", { exact: false }).first().click(); });
  await tryDo("hover answer", async () => { await page.locator("main").getByText("Camels do not store").hover(); await shot("05-answer-hover"); });
  await tryDo("context menu", async () => { await side.getByText("Rewrite my CV").click({ button: "right" }); await shot("06-context-menu"); await page.keyboard.press("Escape"); await page.mouse.click(700, 400); });
  await tryDo("project chat", async () => { await side.getByText("Projects", { exact: true }).click(); await page.locator("main").getByText("Content Creation").first().click(); await shot("07-project-chats"); await page.getByTestId("tab-files").click(); await shot("08-project-files"); await page.getByTestId("tab-instructions").click(); await shot("09-project-instructions"); });
  await tryDo("project chat open", async () => { await page.getByTestId("tab-chats").click(); await page.getByTestId("project-chat").first().click(); await shot("10-chat-in-project"); });
  await tryDo("projects", async () => { await side.getByText("Projects", { exact: true }).click(); await shot("11-projects"); });
  await tryDo("knowledge", async () => { await side.getByText("Knowledge", { exact: true }).click(); await shot("12-knowledge"); });
  await tryDo("collection", async () => { await page.getByText("Animal facts").first().click(); await shot("13-collection"); await page.getByText("camel-facts.pdf").first().click(); await shot("14-document"); });
  await tryDo("notes", async () => { await side.getByText("Knowledge", { exact: true }).click(); await page.locator("main").getByText("Notes", { exact: true }).first().click(); await shot("15-notes"); });
  await tryDo("notes empty", async () => { await page.getByText("Camel facts").first().click({ button: "right" }).catch(() => {}); });
  await tryDo("search", async () => { await page.keyboard.press("Control+k"); await page.waitForSelector("[role=dialog] input"); await shot("16-search-empty"); await page.fill("[role=dialog] input", "camel"); await shot("17-search-results"); await page.keyboard.press("Escape"); });
  for (const s of ["General", "Appearance", "Personalization", "Memory", "Models", "Tools & Connectors", "Privacy & Security", "Data & Storage", "About"]) {
    await tryDo("settings " + s, async () => { await side.getByText("Settings", { exact: true }).click(); await page.locator("nav").getByText(s, { exact: true }).click(); await shot("20-settings-" + s.toLowerCase().replace(/ /g, "-")); });
  }
  await tryDo("models window", async () => { await page.locator("nav").getByText("Models", { exact: true }).click(); await page.getByText(/Get models|Get more models|Browse models/).first().click(); await shot("30-models-window"); await page.keyboard.press("Escape"); });
  await tryDo("creations", async () => {
    await page.evaluate(() => { window.__replies = ["Here is your page.\n\n```creation\ntitle: Content Creation Roadmap\ntype: markdown\n---\n# Roadmap\n\nRecord one world obsessively for six months.\n\n- Week 1: setup\n- Week 2: first video\n```\n\nEnjoy!"]; });
    await side.getByText("Chats", { exact: true }).click(); await side.locator("button", { hasText: "New chat" }).first().click();
    await page.fill("textarea", "Make me a roadmap"); await page.keyboard.press("Enter");
    await page.waitForSelector('[data-testid="creation-card"]'); await page.waitForTimeout(500); await shot("40-creation-card");
    await page.locator('[data-testid="creation-card"]').first().click(); await page.waitForSelector('[data-testid="creation-panel"]'); await shot("41-creation-panel");
    await side.getByText("Creations", { exact: true }).click(); await shot("42-creations-page");
    await page.getByTestId("panel-close").click().catch(() => {});
  });
  await tryDo("streaming", async () => {
    await page.locator("aside button", { hasText: "New chat" }).first().click();
    await page.fill("textarea", "slow answer please about camels and deserts"); await page.keyboard.press("Enter");
    await page.waitForTimeout(1500); await shot("50-streaming", { wait: 0 });
    await page.waitForTimeout(6000);
  });
  await tryDo("update", async () => { await page.evaluate(() => { window.__offerUpdate = true; }); await side.getByText("Settings", { exact: true }).click(); await page.locator("nav").getByText("About and updates", { exact: true }).click(); await page.getByText(/Check for updates|Check now/).first().click(); await page.waitForTimeout(500); await shot("61-about-update"); await side.getByText("Chats", { exact: true }).click(); await shot("60-update-banner"); });
  await tryDo("composer menu", async () => { await page.getByLabel(/Add files, prompts or knowledge/).click(); await shot("62-composer-menu"); await page.keyboard.press("Escape"); });
  await tryDo("slash", async () => { await page.fill("textarea", "/"); await shot("63-slash-prompts"); await page.fill("textarea", ""); });
  await tryDo("new project dialog", async () => { await side.getByText("Projects", { exact: true }).click(); await page.getByText("New project").first().click(); await shot("70-project-dialog"); await page.keyboard.press("Escape"); });
  await tryDo("sidebar hidden", async () => { await page.keyboard.press("Control+b"); await shot("80-sidebar-hidden"); await page.keyboard.press("Control+b"); });
  await browser.close();
  server.close();
}
console.log("tour saved to", out);
