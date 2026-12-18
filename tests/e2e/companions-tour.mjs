// Screenshots of every companion's theme: New chat and a conversation, light and dark.
// Usage: npm run dev, then `node tests/e2e/companions-tour.mjs <screenshot-dir>`.
import fs from "node:fs";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const out = process.argv[2] ?? "companion-shots";
fs.mkdirSync(out, { recursive: true });
const IDS = ["kit", "nova", "tide", "sprout", "mochi", "honey"];
const ANSWER = "Camels do not store water in their humps. The hump holds **fat**, which the body can break down for energy.\n\n- They lose very little water through sweat and breath.\n- A thirsty camel can drink up to `100 litres` in about ten minutes.";

for (const mode of ["light", "dark"]) {
  const { server, db, port } = await startBackend(mode === "light" ? 5320 : 5321);
  const now = Date.now();
  db.exec(`INSERT INTO settings (key,value) VALUES ('colorMode','"${mode}"'),('clayMigrated','true'),('accentV2','true');
INSERT INTO chats (id,project_id,title,pinned,created_at,updated_at) VALUES ('c1',NULL,'How camels survive without water',1,${now},${now}),('c2',NULL,'Trip to Lisbon in March',0,${now},${now - 1000}),('c3',NULL,'Rewrite my CV summary',0,${now},${now - 2000});
INSERT INTO messages (id,chat_id,role,content,model,created_at,reply_to,active) VALUES
 ('m1','c1','user','How do camels survive without water for so long?','',${now - 5000},NULL,1),
 ('m2','c1','assistant','${ANSWER.replace(/'/g, "''")}','mock:1b',${now - 4000},'m1',1);`);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: mode, deviceScaleFactor: 1 });
  await page.addInitScript(initScript(port));
  for (const id of IDS) {
    db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('companion',?)").run(JSON.stringify(id));
    await page.goto(process.env.APP_URL ?? "http://localhost:1420");
    await page.waitForSelector('[data-testid="home-hero"]');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/${mode}-${id}-home.png` });
    await page.getByText("How camels survive without water").first().click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/${mode}-${id}-chat.png` });
  }
  await browser.close(); server.close();
}
console.log("saved to " + out);
