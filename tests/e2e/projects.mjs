// Projects like Claude's: a project page with Chats, Files (knowledge collections) and Instructions; chats inside it quote its files.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const { server, db, port } = await startBackend(5193);
const now = Date.now();
db.exec(`INSERT INTO projects (id,name,instructions,created_at,updated_at) VALUES ('p1','Spanish learning','',${now},${now});
INSERT INTO chats (id,project_id,title,created_at,updated_at) VALUES ('c1','p1','Spanish verb drills',${now},${now}),('c2',NULL,'Other chat',${now},${now});
INSERT INTO collections (id,name,created_at) VALUES ('k1','Grammar books',${now});
INSERT INTO documents (id,collection_id,name,size,text,status,progress,chunk_count,created_at) VALUES ('d1','k1','verbs.txt',60,'The preterite of hablar is hablé, hablaste, habló.','ready',100,1,${now});
INSERT INTO chunks (id,document_id,collection_id,idx,text) VALUES ('ch1','d1','k1',0,'The preterite of hablar is hablé, hablaste, habló.');`);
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
const system = async () => (await page.evaluate(() => window.__chatReqs.at(-1))).messages.find((m) => m.role === "system").content;

// regression: a project chat opened straight from the chat list, then its project chip
await side.getByText("Spanish verb drills").first().click();
await page.click('[data-testid="project-chip"]');
await page.waitForTimeout(300);
check("project chip opens the project page even when the chat came from the chat list", await page.isVisible('[data-testid="tab-files"]'));

await side.getByText("Projects", { exact: true }).click();
await page.click("main >> text=Spanish learning");
check("project page opens with tabs", await page.isVisible('[data-testid="tab-files"]') && await page.isVisible("button:has-text('New chat in project')"));
check("Chats tab lists only this project's chats", (await page.locator('[data-testid="project-chat"]').count()) === 1 && await page.isVisible("text=Spanish verb drills"));

// instructions
await page.click('[data-testid="tab-instructions"]');
await page.fill('[data-testid="instructions"]', "Answer in simple Spanish.");
await page.click("button:has-text('Save')");
await page.waitForSelector("text=Saved");
check("instructions saved", db.prepare("SELECT instructions FROM projects WHERE id='p1'").get().instructions === "Answer in simple Spanish.");

// files
await page.click('[data-testid="tab-files"]');
check("no files yet", await page.isVisible("text=No collections added yet"));
await page.click('[data-testid="add-collection"]');
await page.click("text=Grammar books");
await page.waitForSelector('[data-testid="project-file"]');
check("collection added to project", (await page.locator('[data-testid="project-file"]').count()) === 1);

// chat inside the project
await page.click("button:has-text('New chat in project')");
await page.waitForSelector('[data-testid="knowledge-chips"] >> text=Grammar books');
check("project files show in the message box", true);
await page.fill("textarea", "preterite of hablar please");
await page.keyboard.press("Enter");
await page.waitForSelector('[data-testid="source-chip"]');
const sys = await system();
check("model gets project instructions and passage", sys.includes("Answer in simple Spanish.") && sys.includes('From "verbs.txt"') && sys.includes("hablaste"), sys.slice(-300));
check("chat belongs to the project", db.prepare("SELECT COUNT(*) n FROM chats WHERE project_id='p1'").get().n === 2);

// back on the project page the new chat is listed; a chat outside the project gets nothing
await side.getByText("Projects", { exact: true }).click();
await page.click("main >> text=Spanish learning");
check("new chat listed in project", (await page.locator('[data-testid="project-chat"]').count()) === 2);
await page.click('[data-testid="tab-files"]');
await page.click('button[aria-label="Remove Grammar books from project"]');
await page.waitForSelector("text=No collections added yet");
check("collection removed from project", (await page.locator('[data-testid="project-file"]').count()) === 0);
// uploading straight into the project makes a "<project> files" collection and links it
await page.setInputFiles('[data-testid="project-file-input"]', { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Ser and estar both mean to be.") });
await page.waitForSelector('[data-testid="project-file"]:has-text("Spanish learning files")', { timeout: 10000 });
check("uploading a file adds it to the project", (await page.locator('[data-testid="project-file"]').count()) === 1);
// Knowledge shows which project can use that collection
await side.getByText("Knowledge", { exact: true }).click();
await page.click('[data-testid="collection-card"]:has-text("Spanish learning files")');
check("Knowledge shows the project that uses the collection", (await page.locator('[data-testid="collection-projects"]').innerText()).includes("Spanish learning"));
await page.click('[data-testid="collection-projects"] >> button:has-text("Spanish learning")');
check("project chip opens the project", await page.isVisible('[data-testid="tab-files"]'));
await page.click('[data-testid="tab-files"]');
await page.click('button[aria-label="Remove Spanish learning files from project"]');
await page.waitForSelector("text=No collections added yet");
await page.click('button[aria-label="Show all chats"]').catch(() => {});
await page.click("text=New chat");
await page.fill("textarea", "preterite of hablar again");
await page.keyboard.press("Enter");
await page.waitForFunction(() => window.__chatReqs.length >= 2);
check("chats outside the project see nothing", !(await system()).includes("hablaste"));
await page.screenshot({ path: "/tmp/proj.png" });
check("no React errors", errors.length === 0, JSON.stringify(errors.slice(0, 3)));
await browser.close(); server.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
