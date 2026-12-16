// Installing, cancelling and removing models from the "Get models" window.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }

const { server, port } = await startBackend(5197);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 120)); });
page.on("pageerror", (e) => errors.push("PAGEERR " + e.message));
await page.addInitScript(initScript(port));
await page.goto(process.env.APP_URL ?? "http://localhost:1420");
await page.waitForSelector("textarea");
let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };

await page.click("button:has-text(\"mock:1b\")"); await page.screenshot({ path: "/tmp/e2e-dd.png" }); await page.click('[data-testid="menu-get-models"]');
await page.waitForSelector("text=Popular models");
check("shows PC memory", await page.isVisible("text=about 16 GB"));
check("tells whether a model fits", await page.isVisible("text=Runs well on your PC"));
check("big model flagged", await page.isVisible("text=Too big for your PC"));

// install
await page.click('button[aria-label="Install gemma3:4b"]');
await page.waitForSelector("text=pulling gemma3:4b");
check("progress bar shows", await page.isVisible("text=/\\d+% ·/"));
await page.waitForFunction(() => window.__models.some((m) => m.name === "gemma3:4b"), null, { timeout: 5000 }); await page.waitForTimeout(300);
const installed = await page.evaluate(() => window.__models.map((m) => m.name));
check("model installed", installed.includes("gemma3:4b"), JSON.stringify(installed));
check("appears in installed list", await page.isVisible("div:has(> div > span:text-is('gemma3:4b'))"));

// cancel
await page.click('button[aria-label="Install gemma3:27b"]');
await page.waitForSelector("text=pulling gemma3:27b");
await page.click("text=Cancel");
await page.waitForTimeout(800);
const afterCancel = await page.evaluate(() => window.__models.map((m) => m.name));
check("cancel stops the install", !afterCancel.includes("gemma3:27b"), JSON.stringify(afterCancel));
check("install button back after cancel", await page.isVisible('button[aria-label="Install gemma3:27b"]'));

// custom name + error
await page.fill("input[placeholder^='Know the name']", "nope");
await page.click('button[aria-label="Install nope"]');
await page.waitForSelector("text=file does not exist", { timeout: 5000 });
check("error message shown", true);

// remove
await page.click('button[aria-label="Remove gemma3:4b"]');
await page.click("text=Remove >> nth=-1");
await page.waitForTimeout(500);
check("model removed", !(await page.evaluate(() => window.__models.map((m) => m.name))).includes("gemma3:4b"));
check("no React errors", errors.length === 0, JSON.stringify(errors.slice(0, 2)));
await page.screenshot({ path: "/tmp/e2e-models.png" });
await browser.close(); server.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
