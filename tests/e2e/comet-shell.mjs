// Comet design, first review milestone: the shell, New Chat, an active conversation and floating search,
// checked against the handoff's acceptance list in light and dark, wide and narrow.
// Usage: npm run dev, then `node tests/e2e/comet-shell.mjs [screenshot-dir]` (screenshots only when a dir is given).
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

const CODE = "```python\ndef litres_to_gallons(litres):\n    return litres * 0.264172\n\nprint(litres_to_gallons(100))  # 26.4\n```";
const ANSWER = `Camels do not store water in their humps. The hump holds **fat**, which the body can break down for energy when food is scarce.\n\n- They lose very little water through sweat and breath.\n- Their blood cells are oval, so they keep flowing when the animal is dehydrated.\n- A thirsty camel can drink up to \`100 litres\` in about ten minutes.\n\n${CODE}\n\n| Animal | Days without water |\n| --- | --- |\n| Camel | 15 |\n| Human | 3 |\n\nIn short, a camel is built to waste almost nothing, and to refill fast when it finds water.`;
const q = (s) => s.replace(/'/g, "''");

function seed(db, mode) {
  const now = Date.now(), DAY = 86400000;
  db.exec(`INSERT INTO settings (key,value) VALUES ('colorMode','"${mode}"'),('clayMigrated','true'),('accentV2','true');
INSERT INTO projects (id,name,instructions,created_at,updated_at) VALUES ('p1','Content Creation','Write in a friendly tone.',${now},${now}),('p2','Camping trip','',${now - DAY},${now - DAY});
INSERT INTO chats (id,project_id,title,pinned,created_at,updated_at) VALUES
 ('c1',NULL,'How camels survive without water',1,${now},${now}),
 ('c2',NULL,'Explain Rust lifetimes simply',0,${now},${now - 1000}),
 ('c3','p1','YouTube Content Creation Plan',0,${now},${now - 2000}),
 ('c4',NULL,'Trip to Lisbon in March',0,${now - DAY},${now - DAY}),
 ('c5',NULL,'Rewrite my CV summary',0,${now - 3 * DAY},${now - 3 * DAY}),
 ('c6',NULL,'Home network troubleshooting with a very long title that will not fit in the sidebar',0,${now - 9 * DAY},${now - 9 * DAY});
INSERT INTO messages (id,chat_id,role,content,thinking,thinking_ms,model,created_at,reply_to,active,tokens_per_sec,prompt_tokens,output_tokens,ttft_ms,total_ms,sources) VALUES
 ('m0','c1','user','What is the hump of a camel made of?',NULL,NULL,NULL,${now - 9000},NULL,1,NULL,NULL,NULL,NULL,NULL,NULL),
 ('m0a','c1','assistant','Mostly **fat**. It is an energy store, not a water tank.',NULL,NULL,'mock:1b',${now - 8000},'m0',1,85.0,1450,120,310,1600,NULL),
 ('m1','c1','user','Can you explain how camels survive without water for so long?',NULL,NULL,NULL,${now - 5000},NULL,1,NULL,NULL,NULL,NULL,NULL,NULL),
 ('m2','c1','assistant','${q(ANSWER)}','The user asks about camels. Mention fat in the hump, water conservation and oval blood cells.',160000,'mock:1b',${now - 4000},'m1',1,85.0,1630,560,420,6600,'[{"n":1,"collection_id":"k1","doc_id":"d1","doc":"camel-facts.pdf","text":"Camels can drink 100 litres in ten minutes.","score":0.9}]');
INSERT INTO notes (id,title,content,created_at,updated_at) VALUES ('n1','Camel facts','Humps store fat, not water.',${now},${now});
INSERT INTO collections (id,name,icon,created_at) VALUES ('k1','Animal facts',NULL,${now});
INSERT INTO documents (id,collection_id,name,mime,size,text,status,progress,chunk_count,embedded,created_at) VALUES
 ('d1','k1','camel-facts.pdf','application/pdf',120400,'Camels can drink 100 litres in ten minutes.','ready',100,3,0,${now});`);
}

const shot = async (page, name) => { if (out) { await page.waitForTimeout(300); await page.screenshot({ path: `${out}/${name}.png` }); } };

for (const mode of ["light", "dark"]) {
  const { server, db, port } = await startBackend(mode === "light" ? 5310 : 5311);
  seed(db, mode);
  db.prepare("INSERT INTO settings (key,value) VALUES (?,?)").run("appIcon", JSON.stringify("orbit-charcoal"));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: mode });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(initScript(port));
  await page.goto(process.env.APP_URL ?? "http://localhost:1420");
  await page.waitForSelector("textarea");
  await page.waitForTimeout(500);
  const side = page.locator("aside");
  check("Spark replaces the previous saved icon", JSON.parse(db.prepare("SELECT value FROM settings WHERE key='appIcon'").get().value) === "spark");
  const brand = page.getByTestId("spark-brand-mark");
  check("Spark uses the large theme-adaptive vector mark", await brand.evaluate(el => el.getBoundingClientRect().height === 36 && el.querySelector("path")?.getAttribute("fill-rule") === "evenodd"));
  const composer = page.locator("textarea").last();
  const M = `[${mode}]`;

  // ---------- shell ----------
  check(`${M} one brand lockup`, (await page.getByText("Prometheus", { exact: true }).count()) === 1 && (await page.locator('[aria-label="Prometheus"]').count()) === 1);
  check(`${M} one header row in the main area`, (await page.locator('[data-testid="window-strip"]').count()) === 1 && (await page.locator("main header").count()) === 0);
  check(`${M} no permanent connection status`, await page.locator('[data-testid="engine-status"]').evaluate((el) => el.classList.contains("sr-only") && el.getBoundingClientRect().width <= 1));
  const nav = (await side.locator("nav[aria-label=Main] button").allInnerTexts()).map((t) => t.split("\n")[0].trim());
  check(`${M} navigation order`, nav.join(",") === "New chat,Search,Projects,Knowledge,Creations", nav.join(","));
  const order = await page.evaluate(() => {
    const top = (sel) => document.querySelector(sel)?.getBoundingClientRect().top ?? -1;
    const p = document.querySelector('section[aria-label="Pinned chats"]'), r = document.querySelector('section[aria-label="Recent chats"]');
    const settings = [...document.querySelectorAll("aside button")].find((b) => b.textContent?.trim() === "Settings");
    return { pinned: p?.getBoundingClientRect().top ?? -1, recent: r?.getBoundingClientRect().top ?? -1, settings: settings?.getBoundingClientRect().top ?? -1, nav: top("nav[aria-label=Main]"), h: innerHeight };
  });
  check(`${M} pinned, then recent, Settings anchored at the bottom`, order.nav < order.pinned && order.pinned < order.recent && order.settings > order.h - 60, JSON.stringify(order));
  check(`${M} history scrolls on its own`, await page.locator('[data-testid="chat-history"]').evaluate((el) => getComputedStyle(el).overflowY === "auto"));
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  // Kit (the default companion) tints the neutral Comet surface slightly warm.
  const [r, g, b] = bg.match(/\d+/g).map(Number);
  const base = mode === "light" ? 250 : 24;
  check(`${M} Comet surface colour`, Math.abs(r - base) < 14 && Math.abs(b - base) < 14 && r > b, bg);
  const sideW = await page.locator('[data-testid="sidebar-pane"]').evaluate((el) => el.getBoundingClientRect().width);
  check(`${M} 256 px sidebar at 1440`, Math.abs(sideW - 256) < 2, String(sideW));

  // ---------- New Chat (home) ----------
  check(`${M} companion above the heading`, await page.isVisible('[data-testid="home-hero"] svg.companion') && await page.isVisible("text=What would you like to explore?"));
  check("Suggestions sit above the bottom composer", await page.evaluate(() => {
    const box = document.querySelector('[data-testid="composer"]').getBoundingClientRect();
    return box.bottom >= innerHeight - 2 && document.querySelector('[data-testid="home-actions"]').getBoundingClientRect().bottom <= box.top + 1;
  }));
  for (const a of ["Write something", "Explore an idea", "Work with a project"]) check(`${M} home action ${a}`, await page.isVisible(`button:has-text("${a}")`));
  const ctl = await page.evaluate(() => {
    const x = (sel) => document.querySelector(`[data-testid="composer"] ${sel}`)?.getBoundingClientRect().left ?? -1;
    return { model: x('[data-testid="model-menu"]'), gauge: x('[data-testid="context-gauge"]'), clip: x('button[aria-label^="Attach"]'), send: x('button[aria-label="Send"]') };
  });
  check(`${M} composer controls: model left; ring, clip, send right`, ctl.model >= 0 && ctl.model < ctl.gauge && ctl.gauge < ctl.clip && ctl.clip < ctl.send, JSON.stringify(ctl));
  await shot(page, `01-home-1440-${mode}`);
  await page.click('button:has-text("Write something")');
  check(`${M} Write something starts the prompt`, (await composer.inputValue()).startsWith("Help me write"));
  await composer.fill("");

  // model picker
  await page.click('[data-testid="model-menu"]');
  check(`${M} model picker has search, Local label and a check`, await page.isVisible('input[placeholder="Search models"]') && (await page.locator('[role="listbox"] >> text=Local').count()) >= 1 && (await page.locator('[role="option"][aria-selected="true"]').count()) === 1);
  await shot(page, `02-model-picker-${mode}`);
  const rename = page.locator('[role="option"][aria-selected="true"] [data-testid="rename-model"]').first();
  await rename.click();
  await page.getByLabel("Display name", { exact: true }).fill("Studio assistant");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const picker = page.getByTestId("model-menu");
  check("Alias appears in the composer", (await picker.innerText()).includes("Studio assistant"));
  await page.waitForTimeout(300);
  await page.reload();
  await picker.getByText("Studio assistant").waitFor();
  await picker.click();
  await page.getByPlaceholder("Search models").fill("Studio assistant");
  check("Search finds the saved name", await rename.isVisible());
  await rename.click();
  await page.getByRole("button", { name: "Reset name" }).click();
  check("Reset restores the original ID", (await picker.innerText()).includes("mock:1b"));

  // ---------- first send: the composer docks ----------
  await composer.fill("Tell me one fact about deserts");
  await composer.press("Enter");
  await page.getByText("Mock answer to: Tell me one fact", { exact: false }).first().waitFor();
  await page.waitForSelector('button[aria-label="Stop"]', { state: "detached" });
  check(`${M} composer docks after the first send`, (await page.getAttribute('[data-testid="composer"]', "data-home")) === "false");

  // ---------- active conversation ----------
  await side.getByText("How camels survive without water", { exact: true }).click();
  await page.getByText("Camels do not store water").waitFor();
  await page.waitForTimeout(400);
  const cover = await page.evaluate(() => {
    const sc = document.querySelector('[data-testid="chat-scroll"]');
    sc.scrollTop = sc.scrollHeight;
    const msgs = document.querySelectorAll('[data-testid="assistant-message"]');
    const last = msgs[msgs.length - 1].getBoundingClientRect();
    const comp = document.querySelector('[data-testid="composer"]').getBoundingClientRect();
    return { lastBottom: last.bottom, composerTop: comp.top };
  });
  check(`${M} the composer never covers the last reply`, cover.lastBottom <= cover.composerTop + 1, JSON.stringify(cover));
  const fs16 = await page.locator('[data-testid="assistant-message"] .prose').last().evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).lineHeight]);
  check(`${M} 16 px reading text, 1.6 line height`, fs16[0] === "16px" && Math.abs(parseFloat(fs16[1]) - 25.6) < 0.6, fs16.join(" "));
  const last = page.locator('[data-testid="assistant-message"]').last();
  const before = await last.boundingBox();
  check(`${M} answer tools hidden until hover`, (await last.locator('[data-testid="answer-actions"]').evaluate((el) => getComputedStyle(el).opacity)) === "0");
  await last.getByText("Camels do not store water").hover();
  await page.waitForTimeout(250);
  const after = await last.boundingBox();
  check(`${M} hover shows the tools without moving anything`, (await last.locator('[data-testid="answer-actions"]').evaluate((el) => getComputedStyle(el).opacity)) === "1" && before.height === after.height);
  const labels = await last.locator('[data-testid="answer-actions"] > div > button, [data-testid="answer-actions"] > button').evaluateAll((b) => b.map((x) => x.getAttribute("aria-label")));
  check(`${M} assistant tools in order`, labels.join(" · ") === "Copy · Read aloud · Regenerate · Answer with another model · Translate · Branch into a new chat · More actions", labels.join(" · "));
  check(`${M} quiet token readout`, /2\.2K tokens · 85\.0 tok\/s/.test(await last.locator('[data-testid="usage"] button').innerText()));
  await shot(page, `03-conversation-hover-${mode}`);
  await last.locator('[data-testid="usage"] button').click();
  await page.waitForTimeout(250);
  const card = await last.locator('[data-testid="usage"] [role="group"]').boundingBox();
  const cardText = await last.locator('[data-testid="usage"] [role="group"]').innerText();
  check(`${M} token card opens on click, inside the window`, card.y >= 0 && card.x >= 0 && card.x + card.width <= 1440 && card.y + card.height <= 900, JSON.stringify(card));
  check(`${M} token card has real metrics`, ["Input tokens", "1,630", "Output tokens", "560", "Time to first word", "Total time", "End-to-end speed", "Total tokens", "2,190"].every((t) => cardText.includes(t)));
  await shot(page, `04-token-card-${mode}`);
  await page.keyboard.press("Escape");
  await page.mouse.move(5, 450);

  const user = page.locator('[data-testid="user-bubble"]').last().locator("..");
  await user.hover();
  const ulabels = await user.locator('[data-testid="user-actions"] button').evaluateAll((b) => b.map((x) => x.getAttribute("aria-label")));
  check(`${M} user tools in order`, ulabels.join(" · ") === "Copy · Edit and resend · Save as a prompt · Delete", ulabels.join(" · "));

  // keyboard: Tab reaches the tools and shows them
  await last.locator('button[aria-label="Copy"]').focus();
  check(`${M} tools show on keyboard focus`, (await last.locator('[data-testid="answer-actions"]').evaluate((el) => getComputedStyle(el).opacity)) === "1");

  // context ring
  await page.click('[data-testid="context-gauge"] > button');
  await page.waitForTimeout(250);
  const ctx = await page.locator('[data-testid="context-gauge"] [role="group"]').innerText();
  check(`${M} context card: usage, tokens, model, summarize`, ctx.includes("Context usage") && /\d+%/.test(ctx) && ctx.includes("/ 8.2K tokens") && ctx.includes("mock:1b") && ctx.includes("Summarize and continue in a new chat"), ctx);
  await shot(page, `05-context-card-${mode}`);
  await page.keyboard.press("Escape");

  // regenerate -> versions
  await last.hover();
  await last.locator('button[aria-label="Regenerate"]').click();
  await page.waitForSelector('button[aria-label="Stop"]', { state: "detached" });
  await page.waitForTimeout(300);
  check(`${M} regenerate keeps the old answer: v2 of 2`, (await page.locator('[data-testid="version-stepper"]').last().innerText()).includes("v2 of 2"));
  await page.locator('[data-testid="version-stepper"] button[aria-label="Previous version"]').last().click();
  await page.waitForTimeout(300);
  check(`${M} version arrows switch and disable at the edge`, (await page.locator('[data-testid="version-stepper"]').last().innerText()).includes("v1 of 2") && (await page.locator('[data-testid="version-stepper"] button[aria-label="Previous version"]').last().isDisabled()));

  // delete asks first
  const lastA = page.locator('[data-testid="assistant-message"]').last();
  await lastA.hover();
  await lastA.locator('button[aria-label="More actions"]').click();
  await page.getByText("Delete this answer…").click();
  check(`${M} deleting asks and explains`, await page.isVisible('[role="dialog"][aria-label="Delete this answer?"]') && (await page.locator('[data-testid="confirm-body"]').innerText()).includes("other version stays"));
  await shot(page, `06-delete-confirm-${mode}`);
  await page.getByRole("button", { name: "Cancel" }).click();

  // branch
  const chatsBefore = db.prepare("SELECT COUNT(*) n FROM chats").get().n;
  await lastA.hover();
  await lastA.locator('button[aria-label="Branch into a new chat"]').click();
  await page.waitForTimeout(600);
  const br = db.prepare("SELECT * FROM chats WHERE title LIKE '%(branch)'").get();
  check(`${M} branch copies the chat and keeps the original`, !!br && db.prepare("SELECT COUNT(*) n FROM chats").get().n === chatsBefore + 1 && db.prepare("SELECT COUNT(*) n FROM messages WHERE chat_id=?").get(br.id).n === 4 && db.prepare("SELECT COUNT(*) n FROM messages WHERE chat_id='c1'").get().n === 5);

  // ---------- floating search ----------
  await side.getByText("How camels survive without water", { exact: true }).click();
  await page.getByText("Camels do not store water").waitFor();
  await composer.fill("an unfinished draft");
  await composer.focus();
  const scrollBefore = await page.locator('[data-testid="chat-scroll"]').evaluate((el) => (el.scrollTop = 120, el.scrollTop));
  await page.keyboard.press("Control+k");
  await page.waitForSelector('[role=dialog][aria-label="Search"] input');
  const box = await page.locator('[role=dialog][aria-label="Search"]').boundingBox();
  check(`${M} search is a centred floating window (760–840 px)`, box.width >= 760 && box.width <= 840 && Math.abs(box.x + box.width / 2 - (1440 + 256) / 2) < 260 && box.height <= 900 * 0.7 + 1, JSON.stringify(box));
  check(`${M} search query is focused`, await page.evaluate(() => document.activeElement?.closest('[aria-label="Search"]') != null));
  await shot(page, `07-search-open-${mode}`);
  await page.keyboard.type("camel");
  await page.waitForTimeout(400);
  const groups = await page.locator('#search-results > div > div:first-child').allInnerTexts();
  check(`${M} grouped results: chats, documents`, groups.includes("Chats") && groups.includes("Documents"), groups.join(","));
  check(`${M} one result highlighted`, (await page.locator('#search-results [aria-selected="true"]').count()) === 1);
  await shot(page, `08-search-results-${mode}`);
  await page.click('[data-testid="search-filter-Documents"]');
  check(`${M} type filter`, (await page.locator('#search-results [role="option"]').count()) >= 1 && !(await page.isVisible('#search-results >> text=How camels survive')));
  await page.keyboard.type("zzz");
  await page.waitForTimeout(300);
  check(`${M} no-results state`, await page.isVisible('[data-testid="search-empty"]'));
  await shot(page, `09-search-empty-${mode}`);
  await page.click('[data-testid="search-clear"]');
  check(`${M} clear query`, (await page.inputValue('[role=dialog] input')) === "");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  check(`${M} Escape closes and focus returns to the composer`, !(await page.isVisible('[role=dialog][aria-label="Search"]')) && (await page.evaluate(() => document.activeElement?.tagName)) === "TEXTAREA");
  check(`${M} draft and scroll survive search`, (await composer.inputValue()) === "an unfinished draft" && (await page.locator('[data-testid="chat-scroll"]').evaluate((el) => el.scrollTop)) === scrollBefore);
  await page.click('button:has-text("Search")');
  await page.keyboard.type("rust");
  await page.waitForTimeout(300);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  check(`${M} Enter opens the highlighted result`, !(await page.isVisible('[role=dialog][aria-label="Search"]')) && (await page.locator('[data-testid="window-strip"] h1').innerText()) === "Explain Rust lifetimes simply");
  await page.click('[data-testid="nav-new-chat"]');
  await page.keyboard.press("Control+k");
  await page.mouse.click(30, 880);
  check(`${M} outside click closes search`, !(await page.isVisible('[role=dialog][aria-label="Search"]')));

  // ---------- rail ----------
  await page.click('[data-testid="sidebar-collapse"]');
  await page.waitForTimeout(350);
  const railW = await page.locator('[data-testid="sidebar-pane"]').evaluate((el) => el.getBoundingClientRect().width);
  check("Collapsed sidebar disappears", railW === 0 && await page.isVisible('[data-testid="sidebar-expand"]'));
  await shot(page, `10-rail-${mode}`);
  await page.click('[data-testid="sidebar-expand"]');
  await page.waitForTimeout(350);

  // ---------- reduced motion ----------
  await page.emulateMedia({ reducedMotion: "reduce" });
  check(`${M} companion stays still with reduced motion`, (await page.locator('[data-testid="home-hero"] svg.companion').evaluate((el) => parseFloat(getComputedStyle(el).animationDuration))) < 0.01);
  await page.emulateMedia({ reducedMotion: "no-preference" });

  // ---------- other window sizes ----------
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(300);
  check(`${M} home has no horizontal page overflow at 1280`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth));
  await shot(page, `11-home-1280-${mode}`);
  await side.getByText("How camels survive without water", { exact: true }).click();
  await page.getByText("Camels do not store water").waitFor();
  await shot(page, `12-conversation-1280-${mode}`);

  await page.setViewportSize({ width: 900, height: 700 });
  await page.waitForTimeout(350);
  const narrowW = await page.locator('[data-testid="sidebar-pane"]').evaluate((el) => el.getBoundingClientRect().width);
  check(`${M} narrow window collapses fully before squeezing`, narrowW === 0, String(narrowW));
  const colW = await page.locator('[data-testid="assistant-message"]').last().evaluate((el) => el.getBoundingClientRect().width);
  check(`${M} reading column keeps a usable width when narrow`, colW > 600, String(colW));
  check(`${M} narrow conversation has no horizontal page overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth));
  await shot(page, `13-conversation-narrow-${mode}`);
  await page.click('[data-testid="sidebar-expand"]');
  await page.waitForTimeout(350);
  check(`${M} narrow: expanding opens the sidebar over the page`, await page.isVisible('[data-testid="sidebar-overlay"]'));
  await shot(page, `14-narrow-sidebar-open-${mode}`);
  await page.locator('[data-testid="sidebar-overlay"]').getByText("Trip to Lisbon in March").click();
  await page.waitForTimeout(350);
  check(`${M} narrow: overlay closes after choosing a chat`, !(await page.isVisible('[data-testid="sidebar-overlay"]')));
  await page.click('[data-testid="sidebar-expand"]');
  await page.click('[data-testid="nav-new-chat"]');
  await page.waitForTimeout(300);
  check(`${M} narrow home has no horizontal page overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth));
  await shot(page, `15-home-narrow-${mode}`);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("camel");
  await page.waitForTimeout(350);
  await shot(page, `16-search-narrow-${mode}`);
  const nbox = await page.locator('[role=dialog][aria-label="Search"]').boundingBox();
  check(`${M} narrow: search fits the window`, nbox.x >= 0 && nbox.x + nbox.width <= 900);
  await page.keyboard.press("Escape");

  check(`${M} no page errors`, errors.length === 0, errors.join(" | "));
  await browser.close();
  server.close();
}

console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
