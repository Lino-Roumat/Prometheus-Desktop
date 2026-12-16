// Screenshot tour of llama.cpp as an engine (not a test: it never fails).
// Usage: npm run dev, then `node tests/e2e/tour-engines.mjs <out-dir>`. MODES=light,dark by default.
import fs from "node:fs";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
import { startMockLlama } from "./mock-llama.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const out = process.argv[2] ?? "/tmp/tour-engines";
const only = process.env.MODES ? process.env.MODES.split(",") : ["light", "dark"];
fs.mkdirSync(out, { recursive: true });

for (const mode of only) {
  const i = only.indexOf(mode);
  const { server, db, port } = await startBackend(5410 + i);
  const llama = await startMockLlama(5420 + i);
  await llama.control({ down: true });
  db.exec(`INSERT INTO settings (key,value) VALUES ('themeId','"clay"'),('colorMode','"${mode}"'),('clayMigrated','true');`);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, colorScheme: mode, deviceScaleFactor: 2 });
  page.setDefaultTimeout(8000);
  await page.addInitScript((lp) => {
    localStorage.setItem("mock.ollamaDown", "1");
    window.__llamaPorts = [lp];
    window.__gguf = { "C:/Users/Lino/models": [
      { path: "C:/Users/Lino/models/Qwen3-8B-Q4_K_M.gguf", name: "Qwen3-8B-Q4_K_M.gguf", size: 5.0e9, mmproj: null },
      { path: "C:/Users/Lino/models/gemma-3-12b/gemma-3-12b-it-Q4_K_M.gguf", name: "gemma-3-12b-it-Q4_K_M.gguf", size: 7.3e9, mmproj: "C:/Users/Lino/models/gemma-3-12b/mmproj-F16.gguf" },
      { path: "C:/Users/Lino/models/Llama-3.1-8B-Instruct-Q4_K_M.gguf", name: "Llama-3.1-8B-Instruct-Q4_K_M.gguf", size: 4.9e9, mmproj: null },
    ] };
  }, 5420 + i);
  await page.addInitScript(initScript(port));
  await page.goto(process.env.APP_URL ?? "http://localhost:1420");
  await page.waitForSelector("textarea");
  await page.waitForTimeout(1200);
  const shot = async (name) => { await page.waitForTimeout(450); await page.screenshot({ path: `${out}/${name}-${mode}.png` }); };
  const tryDo = async (label, f) => { try { await f(); } catch (e) { console.log("skip", label, String(e.message).split("\n")[0]); } };

  await tryDo("empty", async () => { await page.waitForSelector('[data-testid="engine-help"]'); await shot("e01-chat-no-engine"); });
  await tryDo("engines", async () => { await page.click('[data-testid="help-setup-llama"]'); await page.waitForSelector('[data-testid="llama-panel"]'); await shot("e02-engines-llama-setup"); });
  await tryDo("ollama", async () => { await page.click('[data-testid="engine-card-ollama"]'); await shot("e03-engines-ollama-optional"); await page.click('[data-testid="engine-card-llamacpp"]'); });
  await tryDo("launcher", async () => {
    await page.evaluate(() => { window.__openQueue = ["C:/llama.cpp/llama-server.exe", "C:/Users/Lino/models"]; });
    await page.click("text=Choose llama-server.exe");
    await page.click("text=Choose folder");
    await page.waitForSelector('[data-testid="gguf-file"]');
    await page.locator('[data-testid="gguf-file"]:has-text("gemma-3-12b")').click();
    await page.fill('[data-testid="llama-port"]', String(5420 + i));
    await page.evaluate(() => document.querySelector('[data-testid="llama-launch"]').scrollIntoView({ block: "start" }));
    await shot("e04-launcher-choices");
    await page.click('[data-testid="llama-start"]');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('[data-testid="llama-status-card"]').scrollIntoViewIfNeeded();
    await shot("e05-launcher-loading");
    await page.waitForFunction(() => document.querySelector('[data-testid="llama-status-card"]')?.getAttribute("data-status") === "ok");
    await page.locator('[data-testid="engines"]').scrollIntoViewIfNeeded();
    await shot("e06-llama-ready");
  });
  await tryDo("menu", async () => {
    await page.getByRole("button", { name: "Back", exact: true }).first().click();
    await page.waitForSelector("textarea:not([disabled])");
    await page.click('[data-testid="model-menu"]');
    await shot("e07-model-menu");
    await page.keyboard.press("Escape");
  });
  await tryDo("chat", async () => {
    await page.fill("textarea", "Give me three ideas for a rainy Sunday");
    await page.keyboard.press("Enter");
    await page.waitForSelector("text=llama.cpp answer to");
    await page.waitForTimeout(800);
    await shot("e08-chat-llama");
  });
  await tryDo("connect", async () => {
    await page.click('[data-testid="engine-status"]');
    await page.waitForSelector('[data-testid="llama-connect"]');
    await page.locator('[data-testid="llama-connect"]').scrollIntoViewIfNeeded();
    await shot("e09-connect-yourself");
  });
  await browser.close();
  server.close();
  llama.server.close();
}
console.log("done", out);
