// The reworked model menu, Settings > Models page and Add a provider steps, with Llama as a first-class choice:
// keyboard use, favourites, filters, states, deep links back and forth, a llama-server preset and the Llama catalogue.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
import { startMockOpenAI } from "./mock-openai.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const { server, port } = await startBackend(5189);
const ai = await startMockOpenAI(5190);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("ERR_CONNECTION_REFUSED")) errors.push(m.text().slice(0, 140)); });
page.on("pageerror", (e) => errors.push("PAGEERR " + e.message));
await page.addInitScript(initScript(port));
await page.goto(process.env.APP_URL ?? "http://localhost:1420");
await page.waitForSelector("textarea");
let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };
const menu = '[data-testid="model-menu"]';

// ---- the picker: keyboard ----
await page.click(menu);
await page.waitForSelector('[role="listbox"]');
check("search box is focused", await page.evaluate(() => document.activeElement?.getAttribute("role") === "combobox"));
check("both models listed as options", (await page.locator('[role="option"]').count()) === 2);
check("selected model marked", (await page.locator('[role="option"][aria-selected="true"]').count()) === 1);
await page.keyboard.press("ArrowDown");
await page.keyboard.press("Enter");
await page.waitForTimeout(150);
check("arrow keys + Enter choose a model", (await page.locator(menu).innerText()).includes("vision:1b"));
check("menu closed after choosing", (await page.locator('[role="listbox"]').count()) === 0);
await page.click(menu);
await page.keyboard.type("zzz");
check("no-match message", await page.isVisible('[data-testid="model-nomatch"]'));
await page.keyboard.press("Escape");
check("Escape closes the menu", (await page.locator('[role="listbox"]').count()) === 0);

// ---- favourites persist ----
await page.click(menu);
await page.locator('[role="option"]:has-text("mock:1b") [data-testid="model-fav"]').click({ force: true });
check("favourite stays in the menu open", await page.isVisible('[role="listbox"]'));
await page.keyboard.press("Escape");
await page.click(menu);
check("favourite star is filled after reopening", (await page.locator('[role="option"]:has-text("mock:1b") [data-testid="model-fav"] svg.fill-ac').count()) === 1);
await page.keyboard.press("Escape");

// ---- footer: manage, then Back returns to the chat ----
await page.click(menu);
await page.click('[data-testid="menu-manage-models"]');
await page.waitForSelector('[data-testid="models-pc"]');
check("Manage opens Settings > Models on this PC", await page.isVisible("text=Installed models"));
check("settings content is centred, not squeezed left", await page.evaluate(() => { const r = document.querySelector('[data-testid="models-pc"]').getBoundingClientRect(); return r.left > 300 && r.width > 600; }));
check("llama quick start shown when no Llama yet", await page.isVisible('[data-testid="llama-start"]'));
await page.screenshot({ path: "/tmp/mm-settings-pc.png" });
await page.getByRole("button", { name: "Back", exact: true }).first().click();
await page.waitForTimeout(300);
check("Back returns to the chat", await page.isVisible("textarea"));

// ---- Llama server preset through the menu footer ----
await page.click(menu);
await page.click('[data-testid="menu-add-provider"]');
await page.waitForSelector('[data-testid="add-step-choose"]');
check("Add provider from the menu opens the steps at Choose", true);
check("Llama (local server) is listed and recommended", (await page.locator('[data-testid="preset-llamacpp"]').innerText()).includes("Recommended"));
check("LM Studio preset listed", await page.isVisible('[data-testid="preset-lmstudio"]'));
await page.click('[data-testid="preset-llamacpp"]');
check("llama-server default address", (await page.inputValue('[data-testid="provider-url"]')) === "http://127.0.0.1:8080/v1");
check("no key field and no consent box for a local server", !(await page.isVisible('[data-testid="provider-key"]')) && !(await page.isVisible('[data-testid="provider-consent"]')));
check("says it stays on this PC", await page.isVisible("text=stay on this PC"));
// the real default address has no server behind it: a clear error with next steps
await page.click('[data-testid="test-connection"]');
await page.waitForSelector('[data-testid="add-result"]');
check("failed test is explained and helps", (await page.locator('[data-testid="add-result"]').innerText()).includes("Nothing answered at http://127.0.0.1:8080/v1") && await page.isVisible("text=llama-server -m"));
await page.fill('[data-testid="provider-url"]', "http://localhost:5190/llama/v1");
await page.click('[data-testid="test-connection"]');
await page.waitForFunction(() => document.querySelector('[data-testid="add-result"]')?.textContent.includes("Connected"));
await page.click('[data-testid="connect-provider"]');
await page.waitForSelector('[data-testid="add-step-models"]');
check("step 3 finds the server's Llama models", (await page.locator('[data-testid="add-model-row"]').count()) === 2 && (await page.locator('[data-testid="add-model-row"]').first().innerText()).includes("Llama"));
check(".gguf is hidden in names", !(await page.locator('[data-testid="add-model-row"]').first().innerText()).includes(".gguf"));
await page.screenshot({ path: "/tmp/mm-wizard-models.png" });
await page.click('[data-testid="finish-provider"]');
await page.waitForSelector('[data-testid="provider-card"]');
check("Llama server card says On this PC with a Llama badge", (await page.locator('[data-testid="provider-card"]').innerText()).includes("On this PC") && (await page.locator('[data-testid="provider-card"]').innerText()).includes("Llama"));
check("success note", await page.isVisible('[data-testid="provider-success"]'));
check("deep link landed on the Providers tab", await page.isVisible('[data-testid="models-providers"]'));
const store = await page.evaluate(async () => { const r = await fetch("http://localhost:5189/", { method: "POST", body: JSON.stringify({ op: "select", query: "SELECT value FROM settings WHERE key='providers'", values: [] }) }); return JSON.stringify(await r.json()); });
check("provider saved with the llamacpp kind and no key", store.includes("llamacpp") && !store.includes("apiKey"), store.slice(0, 200));
await page.screenshot({ path: "/tmp/mm-settings-providers.png" });

// ---- chat with the Llama server model from the menu ----
await page.keyboard.press("Control+n");
await page.waitForSelector("textarea");
await page.click(menu);
check("menu shows filter chips now there are two places", (await page.locator('[data-testid^="model-filter-"]').count()) === 3);
check("server group has the Local server tag", await page.isVisible("text=Local server"));
await page.click('[data-testid="model-filter-ollama"]');
check("filter limits to this PC", (await page.locator('[role="option"]').count()) === 2);
await page.click('[data-testid="model-filter-all"]');
await page.keyboard.type("llama");
check("typing llama finds the Llama models", (await page.locator('[role="option"]').count()) === 2 && (await page.locator('[role="option"]').first().innerText()).includes("Llama-3.1-8B"));
await page.keyboard.press("Enter");
await page.waitForTimeout(150);
check("trigger shows the Llama model", (await page.locator(menu).innerText()).includes("Llama-3.1-8B-Instruct-Q4_K_M"));
check("privacy says Your server", (await page.locator('[data-testid="privacy-badge"]').innerText()).includes("Your server"));
await page.fill("textarea", "hello llama");
await page.keyboard.press("Enter");
await page.waitForSelector("text=Cloud answer to: hello llama");
check("chat works over the llama server", true);
check("request needed no key", ai.requests.at(-1).auth === "");

// ---- recent section ----
await page.keyboard.press("Control+n");
await page.waitForSelector("textarea");
await page.click(menu);
check("Favourites section on top", (await page.locator('[data-testid^="model-group-"]').first().getAttribute("data-testid")) === "model-group-fav");
await page.screenshot({ path: "/tmp/mm-menu-full.png" });
await page.keyboard.press("Escape");

// ---- Get models: Llama first and filter ----
await page.click(menu);
await page.click('[data-testid="menu-get-models"]');
await page.waitForSelector("text=Popular models");
const firstRow = await page.locator("div.rounded-card:has(button[aria-label^='Install '])").first().innerText();
check("catalogue starts with Llama", firstRow.includes("Llama"));
await page.click('[data-testid="catalog-fam-llama"]');
const installs = await page.locator("button[aria-label^='Install ']").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
check("Llama filter shows only Llama models", installs.length >= 5 && installs.every((n) => n.includes("llama")), JSON.stringify(installs));
check("memory hint on big Llama", await page.isVisible("text=Too big for your PC"));
await page.screenshot({ path: "/tmp/mm-get-models.png" });
await page.click('button:has-text("Already run Llama")');
await page.waitForSelector('[data-testid="add-step-connect"]');
check("Get models links to the Llama server steps", (await page.inputValue('[data-testid="provider-name"]')) === "Llama (local server)");
await page.keyboard.press("Escape");

// ---- Ollama offline states ----
await page.evaluate(() => localStorage.setItem("mock.ollamaDown", "1"));
await page.reload();
await page.waitForSelector("textarea");
await page.waitForTimeout(400);
await page.click(menu);
check("menu says Ollama can't be reached but keeps server models", await page.isVisible('[data-testid="model-offline"]') && (await page.locator('[role="option"]').count()) >= 2);
await page.keyboard.press("Escape");

check("no React errors", errors.length === 0, JSON.stringify(errors.slice(0, 3)));
await browser.close(); server.close(); ai.server.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
