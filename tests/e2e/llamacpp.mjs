// llama.cpp as a first-class engine: with Ollama missing nothing is red, the Models page leads with two equal engines,
// a running llama-server is found by itself, chats stream with thinking + stop + llama.cpp timings, and Prometheus can
// start/stop llama-server from a chosen program and .gguf file (with a calm explanation when it fails).
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
import { startMockLlama } from "./mock-llama.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const { server, port } = await startBackend(5192);
const llama = await startMockLlama(5191);
await llama.control({ down: true }); // nothing running at first
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error" && !/ERR_CONNECTION_REFUSED|ERR_EMPTY_RESPONSE|Failed to fetch|503/.test(m.text())) errors.push(m.text().slice(0, 140)); });
page.on("pageerror", (e) => errors.push("PAGEERR " + e.message));
await page.addInitScript(initScript(port));
await page.addInitScript(() => {
  if (!sessionStorage.getItem("booted")) { localStorage.setItem("mock.ollamaDown", "1"); sessionStorage.setItem("booted", "1"); }
  window.__ollamaDown = localStorage.getItem("mock.ollamaDown") === "1";
  window.__llamaPorts = [5191];
  window.__gguf = { "C:/models": [
    { path: "C:/models/Qwen3-4B-Q4_K_M.gguf", name: "Qwen3-4B-Q4_K_M.gguf", size: 2.5e9, mmproj: null },
    { path: "C:/models/gemma-3-4b/gemma-3-4b-it-Q4_K_M.gguf", name: "gemma-3-4b-it-Q4_K_M.gguf", size: 3.1e9, mmproj: "C:/models/gemma-3-4b/mmproj-F16.gguf" },
    { path: "C:/models/broken.gguf", name: "broken.gguf", size: 1e6, mmproj: null },
  ] };
});
const APP = process.env.APP_URL ?? "http://localhost:1420";
await page.goto(APP);
await page.waitForSelector("textarea");
let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };
const menu = '[data-testid="model-menu"]';
const status = '[data-testid="engine-status"]';
const db = (query) => page.evaluate(async ([p, q]) => (await fetch("http://localhost:" + p + "/", { method: "POST", body: JSON.stringify({ op: "select", query: q, values: [] }) })).json(), [port, query]);
const noRed = async (sel) => page.evaluate((s) => !document.querySelector(s)?.querySelector(".bg-err, .bg-errs, .text-err"), sel);

// ---- nothing running: calm, no red, no "Start Ollama" ----
await page.waitForSelector('[data-testid="engine-help"]');
check("empty state offers engines calmly", (await page.getAttribute('[data-testid="engine-help"]', "data-reason")) === "none");
check("empty state does not say Start Ollama or can't find", !/start ollama|can't find|not found/i.test(await page.locator('[data-testid="engine-help"]').innerText()));
await page.waitForFunction(() => /No engine running/.test(document.querySelector('[data-testid="engine-status"]')?.textContent ?? ""));
check("sidebar says No engine running, grey dot", (await page.getAttribute(status, "data-tone")) === "idle" && (await noRed(status)));
check("placeholder asks to connect an engine", (await page.getAttribute("textarea", "placeholder")).includes("Connect an engine"));

// ---- Models page leads with two equal engines ----
await page.click('[data-testid="help-setup-llama"]');
await page.waitForSelector('[data-testid="engines"]');
check("Engines on this PC heading", await page.isVisible("text=Engines on this PC"));
check("llama.cpp and Ollama cards side by side", (await page.locator('[data-testid^="engine-card-"]').count()) === 2);
check("llama.cpp card is first and selected", (await page.getAttribute('[data-testid="engine-card-llamacpp"]', "aria-pressed")) === "true");
check("no Meta Llama promotion", !(await page.isVisible("text=Get Meta Llama")) && !(await page.isVisible("text=Best start")));
check("nothing red on the engines page", await noRed('[data-testid="models-pc"]'));
await page.click('[data-testid="engine-card-ollama"]');
await page.waitForSelector('[data-testid="ollama-panel"]');
check("Ollama missing is calm and optional", (await page.locator('[data-testid="ollama-down"]').innerText()).includes("That's fine if you use llama.cpp") && (await noRed('[data-testid="models-pc"]')));
check("Ollama card says Not running, not Not found", (await page.locator('[data-testid="engine-card-ollama"]').innerText()).includes("Not running"));
await page.click('[data-testid="engine-card-llamacpp"]');

// ---- connect to a llama-server that is already running ----
await page.click('[data-testid="llama-find"]');
await page.waitForSelector('[data-testid="llama-msg"]');
check("Find automatically explains when nothing runs", (await page.locator('[data-testid="llama-msg"]').innerText()).includes("No llama-server found"));
check("help shows the llama-server command", (await page.locator('[data-testid="llama-command"]').innerText()).startsWith("llama-server -m"));
await llama.control({ down: false, loading: false, model: "Qwen3-4B-Q4_K_M" });
await page.click('[data-testid="llama-find"]');
await page.waitForFunction(() => /Found llama-server/.test(document.querySelector('[data-testid="llama-msg"]')?.textContent ?? ""));
check("Find automatically finds it and connects", (await page.inputValue('[data-testid="llama-url"]')) === "http://127.0.0.1:5191/v1");
await page.waitForFunction(() => document.querySelector('[data-testid="llama-status-card"]')?.getAttribute("data-status") === "ok");
check("status card shows model and context", /Qwen3-4B-Q4_K_M.*8K context/.test(await page.locator('[data-testid="llama-status-card"]').innerText()));
check("loaded model listed with thinking", (await page.locator('[data-testid="installed-model"]').count()) === 1 && (await page.locator('[data-testid="installed-model"]').innerText()).includes("Thinking"));
check("sidebar says llama.cpp connected", (await page.locator(status).innerText()).includes("llama.cpp connected") && (await page.getAttribute(status, "data-tone")) === "ok");
check("llama.cpp is not listed as a cloud provider", (await page.locator('[data-testid="models-tab-providers"]').innerText()).trim() === "Providers");
const saved = await db("SELECT value FROM settings WHERE key='providers'");
check("saved as the llamacpp engine, no key", saved[0]?.value.includes('"kind":"llamacpp"') && saved[0].value.includes('"name":"llama.cpp"') && !saved[0].value.includes("apiKey"), saved[0]?.value.slice(0, 160));

// ---- chat: menu group, streaming, thinking, stats ----
await page.getByRole("button", { name: "Back", exact: true }).first().click();
await page.waitForSelector("textarea:not([disabled])");
await page.click(menu);
check("menu groups the model under llama.cpp, On this PC", (await page.locator('[data-testid^="model-group-"]').first().innerText()).includes("LLAMA.CPP") || (await page.locator('[data-testid^="model-group-"]').first().innerText()).toLowerCase().includes("llama.cpp"));
check("menu has no red offline box", (await page.locator('[data-testid="model-offline"]').count()) === 0);
await page.locator('[role="option"]').first().click();
check("privacy stays Private for llama.cpp", (await page.locator('[data-testid="privacy-badge"]').innerText()).includes("Private"));
check("footer names llama.cpp", (await page.locator('[data-testid="privacy-note"]').innerText()).includes("with llama.cpp"));
await page.fill("textarea", "hello engine");
await page.keyboard.press("Enter");
await page.waitForSelector("text=llama.cpp answer to: hello engine");
await page.waitForTimeout(400);
check("thinking shown", await page.isVisible("text=/Thought|Thinking/"));
const row = await db("SELECT model, prompt_tokens, output_tokens, tokens_per_sec, thinking FROM messages WHERE role='assistant'");
check("llama.cpp timings saved (12 prompt, 42 out, 70 tok/s)", row[0]?.prompt_tokens === 12 && row[0]?.output_tokens === 42 && Math.round(row[0]?.tokens_per_sec) === 70, JSON.stringify(row));
check("reasoning saved", (row[0]?.thinking ?? "").includes("Thinking it over"));
const sent = llama.requests.filter((r) => r.url === "/v1/chat/completions").at(-1);
check("chat went to llama-server with streaming", sent?.body.stream === true && sent.body.model === "Qwen3-4B-Q4_K_M");

// stop
await page.fill("textarea", "a slow one please");
await page.keyboard.press("Enter");
await page.waitForSelector('button[aria-label="Stop"]');
await page.waitForTimeout(500);
await page.click('button[aria-label="Stop"]');
await page.waitForSelector('button[aria-label="Stop"]', { state: "detached", timeout: 5000 }).catch(() => {});
check("stop ends the llama.cpp answer", (await page.locator('button[aria-label="Stop"]').count()) === 0);

// ---- server stops: calm note in the menu, sidebar grey ----
await llama.control({ down: true });
await page.click('[data-testid="engine-status"]');
await page.waitForSelector('[data-testid="llama-panel"]');
await page.click('[data-testid="llama-refresh"]');
await page.waitForFunction(() => document.querySelector('[data-testid="llama-status-card"]')?.getAttribute("data-status") === "down");
check("sidebar says llama.cpp not running, no red", (await page.locator(status).innerText()).includes("llama.cpp not running") && (await noRed(status)));

// ---- start llama-server from Prometheus ----
check("Start disabled until program + model chosen", await page.locator('[data-testid="llama-start"]').isDisabled());
await page.evaluate(() => { window.__openQueue = ["C:/llama/llama-server.exe", "C:/models"]; });
await page.click("text=Choose llama-server.exe");
await page.waitForFunction(() => document.querySelector('[data-testid="llama-server-path"]')?.textContent.includes("llama-server.exe"));
await page.click("text=Choose folder");
await page.waitForSelector('[data-testid="gguf-file"]');
check("models folder lists the .gguf files", (await page.locator('[data-testid="gguf-file"]').count()) === 3);
check("vision model marked Pictures", (await page.locator('[data-testid="gguf-file"]:has-text("gemma-3-4b")').innerText()).includes("Pictures"));
await page.locator('[data-testid="gguf-file"]:has-text("gemma-3-4b")').click();
await page.fill('[data-testid="llama-port"]', "5191");
await page.selectOption('[data-testid="llama-ctx"]', "16384");
await page.selectOption('[data-testid="llama-gpu"]', "all");
check("command help follows the choices", /--port 5191 -c 16384 -ngl 999 --mmproj/.test(await page.locator('[data-testid="llama-command"]').innerText()));
await page.click('[data-testid="llama-start"]');
await page.waitForFunction(() => ["starting", "loading"].includes(document.querySelector('[data-testid="llama-status-card"]')?.getAttribute("data-status")));
check("shows loading while the model loads", /Starting|Loading/.test(await page.locator('[data-testid="llama-headline"]').innerText()));
const cfg = await page.evaluate(() => window.__llamaCfg);
check("started with the chosen settings", cfg.server_path === "C:/llama/llama-server.exe" && cfg.model_path.endsWith("gemma-3-4b-it-Q4_K_M.gguf") && cfg.mmproj_path.endsWith("mmproj-F16.gguf") && cfg.port === 5191 && cfg.ctx_size === 16384 && cfg.gpu_layers === "all", JSON.stringify(cfg));
await page.waitForFunction(() => document.querySelector('[data-testid="llama-status-card"]')?.getAttribute("data-status") === "ok", null, { timeout: 8000 });
check("ready after loading, says started by Prometheus", (await page.locator('[data-testid="llama-status-card"]').innerText()).includes("started by Prometheus"));
check("vision model can see pictures", (await page.locator('[data-testid="installed-model"]').innerText()).includes("Vision"));
const sset = await db("SELECT value FROM settings WHERE key='llamacpp'");
check("launch settings remembered", sset[0]?.value.includes("llama-server.exe") && sset[0].value.includes('"port":5191'), sset[0]?.value);
await page.click('[data-testid="llama-log-toggle"]');
check("server log can be shown", (await page.locator('[data-testid="llama-log"]').innerText()).includes("server is listening"));
await page.click('[data-testid="llama-stop"]');
await page.waitForFunction(() => document.querySelector('[data-testid="llama-status-card"]')?.getAttribute("data-status") === "down");
check("Stop stops it", true);

// a model that fails to load is explained, not shown in red
await page.locator('[data-testid="gguf-file"]:has-text("broken")').click();
await page.click('[data-testid="llama-start"]');
await page.waitForSelector('[data-testid="llama-error"]');
check("failed start explained from the log", (await page.locator('[data-testid="llama-error"]').innerText()).includes("error loading model"));
check("failure is a calm warning, not red", await noRed('[data-testid="llama-panel"]'));

// ---- auto-start when Prometheus opens ----
await page.locator('[data-testid="gguf-file"]:has-text("Qwen3")').click();
await page.getByRole("switch", { name: "Start llama.cpp when Prometheus opens" }).click();
await page.waitForTimeout(300);
await page.reload();
await page.waitForSelector("textarea");
await page.waitForFunction(() => (window.__llamaStarts || 0) >= 1, null, { timeout: 5000 }).catch(() => {});
check("llama.cpp starts with Prometheus", (await page.evaluate(() => window.__llamaStarts || 0)) >= 1);
await page.waitForFunction(() => /llama.cpp connected/.test(document.querySelector('[data-testid="engine-status"]')?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
check("connected after auto-start", (await page.locator(status).innerText()).includes("llama.cpp connected"));
check("no help card once a model is ready", (await page.locator('[data-testid="engine-help"]').count()) === 0);

// ---- Get models catalogue is neutral ----
await page.evaluate(() => localStorage.removeItem("mock.ollamaDown"));
await page.reload();
await page.waitForSelector("textarea");
// Comet: no permanent status row once everything is connected, so go through Settings > Models.
await page.locator("aside").getByText("Settings", { exact: true }).click();
await page.locator("nav").getByText("Models", { exact: true }).click();
await page.click('[data-testid="engine-card-ollama"]');
await page.click('[data-testid="get-models"]');
await page.waitForSelector('[data-testid="catalog"]');
check("catalogue has no family filter or Best start", (await page.locator('[data-testid^="catalog-fam"]').count()) === 0 && !(await page.isVisible("text=Best start")));
const first = await page.locator('[data-testid="catalog"] > div').first().innerText();
check("catalogue starts with the smallest model", first.includes("1.3 GB"), first.slice(0, 60));

check("no console errors", errors.length === 0, errors.join(" | "));
await browser.close();
server.close();
llama.server.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
