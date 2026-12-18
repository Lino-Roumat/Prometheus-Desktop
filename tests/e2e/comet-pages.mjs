// Comet design, second pass: Projects, Knowledge, Creations and Settings in light and dark, wide and narrow.
// Usage: npm run dev, then `node tests/e2e/comet-pages.mjs [screenshot-dir]` (screenshots only when a dir is given).
import fs from "node:fs";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const out = process.argv[2] ?? null;
if (out) fs.mkdirSync(out, { recursive: true });
let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };
const q = (s) => s.replace(/'/g, "''");

const PAGE_V = (n) => `<!doctype html><html><body style="margin:0;font-family:system-ui;background:#fff8f0"><div style="padding:48px;text-align:center"><h1 style="font-size:${36 + n * 6}px;margin:0 0 12px">Lisbon in March</h1><p style="color:#555">Day ${n}: trams, tiles and pastéis de nata.</p><button style="padding:10px 18px;border-radius:8px;border:0;background:#242424;color:#fff">See the plan</button></div></body></html>`;
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120"><rect width="200" height="120" fill="#eef3f7"/><circle cx="60" cy="60" r="34" fill="#467D9D"/><rect x="104" y="30" width="70" height="60" rx="10" fill="#CE6B36"/></svg>`;
const DOC = "# Packing list\n\nFor three nights of camping.\n\n- Tent and pegs\n- Sleeping bag\n- Head torch\n- Water filter";

function seed(db, mode) {
  const now = Date.now(), DAY = 86400000;
  db.exec(`INSERT INTO settings (key,value) VALUES ('colorMode','"${mode}"'),('clayMigrated','true'),('accentV2','true');
INSERT INTO projects (id,name,instructions,created_at,updated_at) VALUES ('p1','Content Creation','Write in a friendly tone. Keep videos under ten minutes.',${now},${now}),('p2','Camping trip','',${now - DAY},${now - DAY}),('p3','Thesis','Cite sources with page numbers.',${now - 4 * DAY},${now - 4 * DAY});
INSERT INTO chats (id,project_id,title,pinned,created_at,updated_at) VALUES
 ('c1',NULL,'How camels survive without water',1,${now},${now}),
 ('c3','p1','YouTube Content Creation Plan',0,${now},${now - 2000}),
 ('c3b','p1','Thumbnail ideas for episode 4',0,${now - DAY},${now - DAY}),
 ('c4',NULL,'Trip to Lisbon in March',0,${now - DAY},${now - DAY}),
 ('c7','p2','What to pack for three nights',0,${now - 2 * DAY},${now - 2 * DAY});
INSERT INTO messages (id,chat_id,role,content,model,created_at,reply_to,active) VALUES
 ('m1','c3','user','Plan a month of videos.',NULL,${now - 5000},NULL,1),
 ('m2','c3','assistant','Here is a four week plan.','mock:1b',${now - 4000},'m1',1);
INSERT INTO notes (id,title,content,created_at,updated_at) VALUES ('n1','Camel facts','Humps store fat, not water.',${now},${now});
INSERT INTO collections (id,name,icon,created_at) VALUES ('k1','Animal facts',NULL,${now}),('k2','Video research',NULL,${now - DAY});
INSERT INTO documents (id,collection_id,name,mime,size,text,status,progress,chunk_count,embedded,created_at) VALUES
 ('d1','k1','camel-facts.pdf','application/pdf',120400,'Camels can drink 100 litres in ten minutes.','ready',100,3,0,${now}),
 ('d2','k2','audience-survey.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',48200,'Viewers like short videos.','ready',100,2,0,${now}),
 ('d3','k2','competitor-notes.md','text/markdown',9100,'Three channels post weekly.','ready',100,1,0,${now});
INSERT INTO project_collections (project_id,collection_id) VALUES ('p1','k2');
INSERT INTO creations (id,chat_id,title,type,pinned,created_at,updated_at) VALUES
 ('cr1','c4','Lisbon trip page','html',1,${now},${now}),
 ('cr2','c3','Channel logo idea','svg',0,${now - DAY},${now - DAY}),
 ('cr3','c7','Packing list','markdown',0,${now - 2 * DAY},${now - 2 * DAY});
INSERT INTO creation_versions (id,creation_id,n,content,created_at) VALUES
 ${[1, 2, 3, 4].map((n) => `('v${n}','cr1',${n},'${q(PAGE_V(n))}',${now - (4 - n) * 1000})`).join(",")},
 ('v5','cr2',1,'${q(SVG)}',${now - DAY}),
 ('v6','cr3',1,'${q(DOC)}',${now - 2 * DAY});`);
}

const shot = async (page, name) => { if (out) { const v = page.viewportSize(); await page.mouse.move(v.width - 12, v.height - 12); await page.waitForTimeout(350); await page.screenshot({ path: `${out}/${name}.png` }); } };

for (const mode of ["light", "dark"]) {
  const { server, db, port } = await startBackend(mode === "light" ? 5320 : 5321);
  seed(db, mode);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: mode });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(initScript(port));
  await page.goto(process.env.APP_URL ?? "http://localhost:1420");
  await page.waitForSelector("textarea");
  await page.waitForTimeout(400);
  const side = page.locator("aside");
  const M = `[${mode}]`;
  const go = async (label) => { await side.getByText(label, { exact: true }).first().click(); await page.waitForTimeout(250); };
  const pageTitle = async () => page.locator("main h1").first().evaluate((el) => ({ text: el.textContent, font: getComputedStyle(el).fontFamily, size: parseFloat(getComputedStyle(el).fontSize) }));
  const noOverflow = async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  const monochromePrimary = async () => page.evaluate(() => {
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--pm-pri").trim().toLowerCase();
    return bg === "#292929" || bg === "#eeeeee" ? true : bg;
  });

  for (const [w, h, tag] of [[1440, 900, "wide"], [900, 700, "narrow"]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(200);
    const T = `${M}[${tag}]`;
    const open = async (label) => {
      if (tag === "narrow") { await page.click('[data-testid="sidebar-expand"]'); await page.locator('[data-testid="sidebar-overlay"]').getByText(label, { exact: true }).first().click(); await page.waitForTimeout(250); }
      else await go(label);
    };

    // ---------- Projects ----------
    await open("Projects");
    let t = await pageTitle();
    check(`${T} Projects title in the page, Manrope`, t.text === "Projects" && /Manrope/.test(t.font) && t.size >= 24, JSON.stringify(t));
    check(`${T} one window row only`, (await page.locator('[data-testid="window-strip"]').count()) === 1);
    check(`${T} primary buttons are monochrome`, (await monochromePrimary()) === true, String(await monochromePrimary()));
    check(`${T} projects page fits`, await noOverflow());
    await shot(page, `${mode}-${tag}-01-projects`);
    await page.locator("main").getByText("Content Creation", { exact: true }).first().click();
    await page.waitForSelector('[data-testid="tab-files"]');
    check(`${T} project page says its scope`, (await page.locator("main header").innerText()).length > 20);
    check(`${T} project start box`, await page.isVisible('[data-testid="project-start"]'));
    await shot(page, `${mode}-${tag}-02-project-chats`);
    await page.click('[data-testid="tab-files"]');
    check(`${T} project files list the shared collection`, await page.isVisible('[data-testid="project-file"]:has-text("Video research")'));
    await shot(page, `${mode}-${tag}-03-project-files`);
    await page.click('[data-testid="tab-instructions"]');
    await shot(page, `${mode}-${tag}-04-project-instructions`);

    // ---------- Knowledge ----------
    await open("Knowledge");
    t = await pageTitle();
    check(`${T} Knowledge title`, t.text === "Knowledge" && /Manrope/.test(t.font), JSON.stringify(t));
    check(`${T} card says which project uses the collection`, (await page.locator('[data-testid="collection-card"]:has-text("Video research")').innerText()).includes("1 project"));
    check(`${T} knowledge page fits`, await noOverflow());
    await shot(page, `${mode}-${tag}-05-knowledge`);
    await page.click('[data-testid="collection-card"]:has-text("Video research")');
    check(`${T} collection lists projects that can use it`, (await page.locator('[data-testid="collection-projects"]').innerText()).includes("Content Creation"));
    check(`${T} summarize and quiz offered`, await page.isVisible('[data-testid="collection-study"] >> text=Summarize') && await page.isVisible('[data-testid="collection-study"] >> text=Quiz me'));
    await shot(page, `${mode}-${tag}-06-collection`);

    // ---------- Creations ----------
    await open("Creations");
    t = await pageTitle();
    check(`${T} Creations title`, t.text === "Creations", JSON.stringify(t));
    check(`${T} gallery shows three`, (await page.locator('[data-testid="creation-tile"]').count()) === 3);
    await page.click('[data-testid="filter-svg"]');
    check(`${T} filter by type`, (await page.locator('[data-testid="creation-tile"]').count()) === 1);
    await page.click('[data-testid="filter-all"]');
    check(`${T} creations page fits`, await noOverflow());
    await page.waitForTimeout(400);
    await shot(page, `${mode}-${tag}-07-creations`);
    await page.locator('[data-testid="creation-tile"]:has-text("Lisbon trip page")').click();
    await page.waitForSelector('[data-testid="creation-panel"]');
    check(`${T} viewer shows v4 of 4`, (await page.locator('[data-testid="version-label"]').innerText()) === "v4 of 4");
    await page.click('button[aria-label="Previous version"]');
    check(`${T} chevron steps back to v3 of 4`, (await page.locator('[data-testid="version-label"]').innerText()) === "v3 of 4");
    check(`${T} viewer has copy, download, close, Preview/Code`, await page.isVisible('button[aria-label="Copy"]') && await page.isVisible('[data-testid="export-btn"]') && await page.isVisible('[data-testid="panel-close"]') && await page.isVisible('[data-testid="tab-preview"]') && await page.isVisible('[data-testid="tab-code"]'));
    check(`${T} preview is sandboxed`, (await page.getAttribute('[data-testid="creation-frame"]', "sandbox")) === "allow-scripts");
    await page.waitForTimeout(300);
    await shot(page, `${mode}-${tag}-08-creation-viewer`);
    await page.click('[data-testid="panel-close"]');
    await page.waitForSelector('[data-testid="creation-panel"]', { state: "detached" });

    // ---------- Settings ----------
    await open("Settings");
    const sections = (await page.locator('nav[aria-label="Settings sections"] button').allInnerTexts()).map((s) => s.trim());
    check(`${T} nine settings sections in order`, sections.join(",") === "General,Appearance,Personalization,Memory,Models,Tools & Connectors,Privacy & Security,Data & Storage,About", sections.join(","));
    await page.locator('nav[aria-label="Settings sections"]').getByText("Appearance", { exact: true }).click();
    check(`${T} light, dark and system previews`, await page.isVisible('[data-testid="mode-light"]') && await page.isVisible('[data-testid="mode-dark"]') && await page.isVisible('[data-testid="mode-system"]'));
    check(`${T} six companions`, (await page.locator('[data-testid^="companion-"]').count()) === 6);
    check(`${T} settings page fits`, await noOverflow());
    await shot(page, `${mode}-${tag}-09-settings-appearance`);
    await page.locator('nav[aria-label="Settings sections"]').getByText("Personalization", { exact: true }).click();
    check(`${T} personalization has name, style and instructions`, await page.isVisible('[data-testid="display-name"]') && await page.isVisible('[data-testid="custom-instructions"]'));
    await shot(page, `${mode}-${tag}-10-settings-personalization`);
    await page.locator('nav[aria-label="Settings sections"]').getByText("Privacy & Security", { exact: true }).click();
    await shot(page, `${mode}-${tag}-11-settings-privacy`);
  }

  // companion choice recolours the accent and is saved
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('nav[aria-label="Settings sections"]').getByText("Appearance", { exact: true }).click();
  const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--pm-ac").trim());
  await page.click('[data-testid="companion-tide"]');
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--pm-ac").trim());
  check(`${M} choosing Tide changes the accent`, before !== after, `${before} -> ${after}`);
  check(`${M} companion saved`, JSON.parse(db.prepare("SELECT value FROM settings WHERE key='companion'").get()?.value ?? "null") === "tide");
  await shot(page, `${mode}-wide-12-settings-frost`);
  const preview = page.getByTestId("motion-preview");
  for (const [label, activity] of [["Loading model","loading"],["Thinking","thinking"],["Writing","writing"],["Speaking","speaking"],["Writing code","coding"],["Running code","running"],["Creating","creating"],["Searching","searching"],["Memory","memory"],["Saving","saving"],["Sleeping","sleeping"],["Success","celebrate"],["Error","error"],["Idle","idle"]]) {
    await preview.getByRole("button", { name: label, exact: true }).click();
    check(M + " companion preview: " + label, await preview.locator('svg[data-companion="tide"][data-activity="' + activity + '"]').count() === 1);
  }
  await preview.getByRole("button", { name: "Speaking", exact: true }).click();
  check(M + " speaking uses a mouth animation", await preview.locator(".companion-mouth").evaluate(el => getComputedStyle(el).animationName === "companion-mouth"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  check(M + " reduced motion stops companion animations", await preview.locator(".companion-mouth").evaluate(el => getComputedStyle(el).animationName === "none"));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await shot(page, mode + "-wide-13-motion-preview");

  check(`${M} no React errors`, errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  await browser.close();
  server.close();
}

console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
