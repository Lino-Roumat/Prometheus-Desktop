// Screenshot tour of the model menu, Settings > Models and the Add a provider steps (not a test: it never fails).
// Usage: npm run dev, then `node tests/e2e/tour-models.mjs <out-dir> [theme] [icons]`. MODES=light,dark by default.
import fs from "node:fs";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const out = process.argv[2] ?? "/tmp/tour-models";
const theme = process.argv[3] ?? "clay";
const icons = process.argv[4] ?? "line";
const only = process.env.MODES ? process.env.MODES.split(",") : ["light", "dark"];
fs.mkdirSync(out, { recursive: true });

const providers = [
  { id: "pl", kind: "llamacpp", name: "Llama (local server)", baseUrl: "http://127.0.0.1:8080/v1", models: [{ id: "Llama-3.1-8B-Instruct-Q4_K_M.gguf", name: "Llama-3.1-8B-Instruct-Q4_K_M.gguf", vision: false, thinking: false, context_length: 131072 }], enabled: ["Llama-3.1-8B-Instruct-Q4_K_M.gguf"] },
  { id: "po", kind: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", models: [
    { id: "meta-llama/llama-4-maverick", name: "Meta: Llama 4 Maverick", vision: true, thinking: false, context_length: 1048576 },
    { id: "meta-llama/llama-3.3-70b-instruct", name: "Meta: Llama 3.3 70B Instruct", vision: false, thinking: false, context_length: 131072 },
    { id: "anthropic/claude-sonnet-4.5", name: "Anthropic: Claude Sonnet 4.5", vision: true, thinking: true, context_length: 200000 },
    { id: "openai/gpt-5", name: "OpenAI: GPT-5", vision: true, thinking: true, context_length: 400000 },
  ], enabled: ["meta-llama/llama-4-maverick", "meta-llama/llama-3.3-70b-instruct", "anthropic/claude-sonnet-4.5", "openai/gpt-5"] },
];

for (const mode of only) {
  const { server, db, port } = await startBackend(5400 + only.indexOf(mode));
  db.exec(`INSERT INTO settings (key,value) VALUES ('themeId','"${theme}"'),('colorMode','"${mode}"'),('clayMigrated','true'),('iconStyle','"${icons}"'),('providers','${JSON.stringify(providers).replace(/'/g, "''")}');`);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, colorScheme: mode });
  page.setDefaultTimeout(6000);
  await page.addInitScript(initScript(port));
  await page.addInitScript(() => localStorage.setItem("pm.modelFavs", JSON.stringify(["cloud::pl::Llama-3.1-8B-Instruct-Q4_K_M.gguf"])));
  await page.goto(process.env.APP_URL ?? "http://localhost:1420");
  await page.waitForSelector("textarea");
  await page.waitForTimeout(600);
  const side = page.locator("aside");
  const shot = async (name) => { await page.waitForTimeout(450); await page.screenshot({ path: `${out}/${name}-${mode}.png` }); };
  const tryDo = async (label, f) => { try { await f(); } catch (e) { console.log("skip", label, String(e.message).split("\n")[0]); } };
  const menu = '[data-testid="model-menu"]';

  await tryDo("menu", async () => { await page.click(menu); await shot("m01-menu"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown"); await shot("m02-menu-keyboard"); await page.keyboard.type("llama"); await shot("m03-menu-search-llama"); await page.keyboard.press("Escape"); });
  await tryDo("menu filter", async () => { await page.click(menu); await page.click('[data-testid="model-filter-po"]'); await shot("m04-menu-filter"); await page.keyboard.press("Escape"); });
  await tryDo("settings pc", async () => { await page.click(menu); await page.click('[data-testid="menu-manage-models"]'); await page.waitForSelector('[data-testid="models-pc"]'); await shot("m10-settings-pc"); });
  await tryDo("settings providers", async () => { await page.click('[data-testid="models-tab-providers"]'); await shot("m11-settings-providers"); await page.locator('[data-testid="manage-provider"]').last().click(); await shot("m12-provider-open"); });
  await tryDo("settings defaults", async () => { await page.click('[data-testid="models-tab-defaults"]'); await shot("m13-settings-defaults"); });
  await tryDo("wizard", async () => {
    await page.click('[data-testid="models-tab-providers"]');
    await page.click('[data-testid="add-provider"]'); await shot("m20-add-choose");
    await page.click('[data-testid="preset-groq"]'); await shot("m21-add-connect-cloud");
    await page.click('[data-testid="add-back"]'); await page.click('[data-testid="preset-llamacpp"]'); await shot("m22-add-connect-llama");
    await page.click('[data-testid="test-connection"]'); await page.waitForSelector('[data-testid="add-result"]'); await shot("m23-add-error");
    await page.keyboard.press("Escape");
  });
  await tryDo("get models", async () => { await page.click('[data-testid="models-tab-pc"]'); await page.click('[data-testid="get-models"]'); await shot("m30-get-models"); await page.click('[data-testid="catalog-fam-llama"]'); await shot("m31-get-models-llama"); await page.keyboard.press("Escape"); });
  await tryDo("offline", async () => {
    await page.evaluate(() => localStorage.setItem("mock.ollamaDown", "1")); await page.reload(); await page.waitForSelector("textarea"); await page.waitForTimeout(600);
    await page.click(menu); await shot("m40-menu-offline"); await page.keyboard.press("Escape");
    await side.getByText("Settings", { exact: true }).click(); await page.locator("nav").getByText("Models", { exact: true }).click(); await page.click('[data-testid="models-tab-pc"]').catch(() => {}); await shot("m41-settings-offline");
    await page.evaluate(() => localStorage.removeItem("mock.ollamaDown"));
  });
  await browser.close();
  server.close();
}
console.log("tour saved to", out);
