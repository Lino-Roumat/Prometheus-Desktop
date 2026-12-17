// Cloud providers: add one with a key, test the connection, enable models, see them grouped in the model menu with a
// cloud badge, chat with streaming + thinking + a picture + stop, and check the privacy notices and key handling.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
import { startMockOpenAI, KEY } from "./mock-openai.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const { server, port } = await startBackend(5187);
const ai = await startMockOpenAI(5188);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("401")) errors.push(m.text().slice(0, 140)); });
page.on("pageerror", (e) => errors.push("PAGEERR " + e.message));
await page.addInitScript(initScript(port));
await page.goto(process.env.APP_URL ?? "http://localhost:1420");
await page.waitForSelector("textarea");
let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADq0mDTLvAAAAAElFTkSuQmCC", "base64");
const side = page.locator("aside, nav").first();

// local model first: private
check("local model shows the private footer", (await page.locator('[data-testid="privacy-note"]').innerText()).includes("Nothing leaves your device"));
check("Local chats omit the Private badge", !(await page.isVisible('[data-testid="privacy-badge"]')));

// open Settings > Models
await page.getByText("Settings", { exact: true }).first().click();
await page.getByRole("button", { name: "Models" }).first().click();
await page.click('[data-testid="models-tab-providers"]');
await page.waitForSelector('[data-testid="providers"]');
check("privacy notice shown in providers", await page.isVisible("text=Cloud models send your chat to the provider"));

// add OpenAI-style provider; a wrong key is refused
await page.click('[data-testid="add-provider"]');
await page.click('[data-testid="preset-openai"]');
await page.fill('[data-testid="provider-url"]', "http://127.0.0.2:5188/v1");
check("connect disabled until key + consent", await page.locator('[data-testid="connect-provider"]').isDisabled());
await page.fill('[data-testid="provider-key"]', "wrong-key");
await page.check('[data-testid="provider-consent"]');
check("consent text names the provider", await page.isVisible("text=sent over the internet to"));
await page.click('[data-testid="test-connection"]');
await page.waitForSelector('[data-testid="add-result"]');
check("bad key explained", (await page.locator('[data-testid="add-result"]').innerText()).includes("did not accept the API key"));
check("key never echoed in the error", !(await page.locator('[data-testid="add-result"]').innerText()).includes("wrong-key"));
check("nothing saved after a failed test", (await page.evaluate(() => Object.keys(window.__keys || {}).length)) === 0);

await page.fill('[data-testid="provider-key"]', KEY);
await page.click('[data-testid="test-connection"]');
await page.waitForFunction(() => document.querySelector('[data-testid="add-result"]')?.textContent.includes("Connected"));
check("good key connects, chat models listed (embeddings left out)", (await page.locator('[data-testid="add-result"]').innerText()).includes("3 models"));
await page.click('[data-testid="connect-provider"]');
await page.waitForSelector('[data-testid="add-step-models"]');
check("step 3 lists the 3 chat models", (await page.locator('[data-testid="add-model-row"]').count()) === 3);
check("step 3 says connected", (await page.locator('[data-testid="add-connected"]').innerText()).includes("Connected to"));
await page.getByRole("switch", { name: "Use gpt-4o-mini" }).click();
await page.click('[data-testid="finish-provider"]');
await page.waitForSelector('[data-testid="provider-card"]');
check("success note after connecting", await page.isVisible('[data-testid="provider-success"]'));
check("provider card appears with Cloud badge", (await page.locator('[data-testid="provider-card"]').innerText()).includes("Cloud"));
check("key held by the secure store, not in settings", (await page.evaluate(() => Object.values(window.__keys))).includes(KEY));
const stored = await page.evaluate(async () => { const r = await fetch("http://localhost:5187/", { method: "POST", body: JSON.stringify({ op: "select", query: "SELECT key, value FROM settings", values: [] }) }); return JSON.stringify(await r.json()); });
check("API key is nowhere in the chat database", !stored.includes(KEY) && stored.includes("gpt-4o"), stored.slice(0, 200));
await page.locator('[data-testid="manage-provider"]').click();
check("models are listed to switch on", (await page.locator('[data-testid="provider-model"]').count()) === 3);
check("gpt-4o-mini was switched off in step 3", !(await page.getByRole("switch", { name: "Use gpt-4o-mini" }).isChecked()));
check("key saved note", await page.isVisible("text=key saved securely"));
await page.screenshot({ path: "/tmp/providers-settings.png" });

await page.getByRole("button", { name: "Close" }).first().click();

// model menu: grouped, badge
await page.getByText("New chat", { exact: false }).first().click().catch(() => {});
await page.keyboard.press("Control+n");
await page.waitForSelector("textarea");
await page.click('[data-testid="model-menu"]');
await page.waitForSelector('[data-testid="model-group-ollama"]');
const menu = page.locator('[data-testid="model-menu"]');
const optionsText = await page.locator('[data-testid="model-option"]').allInnerTexts();
check("Ollama group is marked Local", await page.locator('[data-testid="model-group-ollama"]').getByText("Local", { exact: true }).isVisible());
check("menu has provider group with Cloud tag", (await page.locator('[data-testid^="model-group-"]').count()) === 2 && (await page.locator("text=Cloud").count()) > 0);
check("enabled cloud models listed, disabled one hidden", optionsText.some((t) => t.includes("gpt-4o")) && !optionsText.some((t) => t.includes("gpt-4o-mini")), JSON.stringify(optionsText));
check("vision hint on gpt-4o", (await page.locator('[data-testid="model-option"]:has-text("gpt-4o") [aria-label="Can see pictures"]').count()) === 1);
await page.screenshot({ path: "/tmp/providers-menu.png" });

// chat with the thinking model
await page.locator('[data-testid="model-option"]:has-text("o3-think")').click();
check("trigger shows the cloud model", (await menu.innerText()).includes("o3-think"));
const note = await page.locator('[data-testid="privacy-note"]').innerText();
check("footer says it runs in the cloud", note.includes("cloud") && note.includes("sent to"), note);
check("footer is not the local promise", !note.includes("Nothing leaves"));
check("top badge says Cloud", (await page.locator('[data-testid="privacy-badge"]').innerText()).includes("Cloud"));
await page.fill("textarea", "hello there");
await page.keyboard.press("Enter");
await page.waitForSelector("text=Cloud answer to: hello there");
check("streamed answer arrives", true);
check("sent with the saved key", ai.requests.at(-1).auth === "Bearer " + KEY);
check("request used the bare model id", ai.requests.at(-1).body.model === "o3-think", ai.requests.at(-1).body.model);
check("thinking block present", await page.isVisible("text=/Thought|Thinking/"));
await page.waitForTimeout(400);
const usage = await page.evaluate(async () => { const r = await fetch("http://localhost:5187/", { method: "POST", body: JSON.stringify({ op: "select", query: "SELECT model, prompt_tokens, output_tokens, thinking FROM messages WHERE role='assistant'", values: [] }) }); return r.json(); });
check("token stats saved", usage[0]?.prompt_tokens === 11 && usage[0]?.output_tokens > 0 && usage[0].model.startsWith("cloud::"), JSON.stringify(usage));
check("reasoning saved", (usage[0]?.thinking ?? "").includes("Let me think"));

// picture with a vision model
await page.click('[data-testid="model-menu"]');
await page.locator('[data-testid="model-option"]:has-text("gpt-4o")').first().click();
await page.setInputFiles('[data-testid="file-input"]', { name: "shot.png", mimeType: "image/png", buffer: PNG });
await page.waitForSelector("text=shot.png");
check("no 'can't see pictures' warning for a vision model", !(await page.isVisible("text=can't see pictures")));
await page.fill("textarea", "what is this");
await page.keyboard.press("Enter");
await page.waitForSelector("text=I can see the picture.");
const imgMsg = ai.requests.filter((r) => r.url.endsWith("/chat/completions")).at(-1).body.messages.at(-1);
check("picture sent as an image part", Array.isArray(imgMsg.content) && imgMsg.content.some((p) => p.type === "image_url"));

// stop
await page.fill("textarea", "slow one please");
await page.keyboard.press("Enter");
await page.waitForSelector('button[aria-label="Stop"]');
await page.waitForTimeout(500);
await page.click('button[aria-label="Stop"]');
await page.waitForSelector('button[aria-label="Send"]', { timeout: 4000 });
check("stop ends the cloud answer", true);

// switch back to local: private again
await page.click('[data-testid="model-menu"]');
await page.locator('[data-testid="model-option"]:has-text("mock:1b")').click();
await page.waitForTimeout(200);
check("back to local, private note returns", (await page.locator('[data-testid="privacy-note"]').innerText()).includes("Nothing leaves your device"));

// custom local server with no key counts as on this PC
await page.getByText("Settings", { exact: true }).first().click();
await page.getByRole("button", { name: "Models" }).first().click();
await page.click('[data-testid="models-tab-providers"]');
await page.click('[data-testid="add-provider"]');
await page.click('[data-testid="preset-custom"]');
await page.fill('[data-testid="provider-name"]', "LM Studio");
await page.fill('[data-testid="provider-url"]', "http://localhost:5188/open/v1");
check("local address needs no consent box", !(await page.isVisible('[data-testid="provider-consent"]')));
await page.click('[data-testid="connect-provider"]');
await page.click('[data-testid="finish-provider"]');
await page.waitForSelector('[data-testid="provider-card"][data-provider="LM Studio"]');
check("local server card says On this PC", (await page.locator('[data-testid="provider-card"][data-provider="LM Studio"]').innerText()).includes("On this PC"));

// remove the OpenAI provider and its key
await page.locator('[data-testid="provider-card"][data-provider="OpenAI (ChatGPT)"] [data-testid="manage-provider"]').click();
await page.click('[data-testid="remove-provider"]');
await page.click('[data-testid="confirm-remove"]');
await page.waitForTimeout(300);
check("provider removed", (await page.locator('[data-testid="provider-card"]').count()) === 1);
check("its key was deleted", !(await page.evaluate(() => Object.values(window.__keys || {}))).includes(KEY));

check("no React errors", errors.length === 0, JSON.stringify(errors.slice(0, 3)));
await browser.close(); server.close(); ai.server.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
