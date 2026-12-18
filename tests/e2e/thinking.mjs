import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright")); }
const { server, db, port } = await startBackend(5192);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width:1280, height:850 } });
const errors = [];
page.on("pageerror", e => errors.push(e.message));
await page.addInitScript(initScript(port) + `
  window.__models.push({name:"gpt-oss:20b",size:1e9,parameter_size:"20B",family:"gpt-oss",capabilities:["thinking"],quantization:null,context_length:8192,thinking_values:["low","medium","high"]});
  window.__models.push({name:"qwen3:8b",size:1e9,parameter_size:"8B",family:"qwen3",capabilities:["thinking"],quantization:null,context_length:8192,thinking_values:[false,true]});
`);
const choose = async name => {
  await page.getByTestId("model-menu").click();
  await page.getByRole("option").filter({hasText:name}).first().click();
  await page.waitForFunction(n => document.querySelector('[data-testid="model-menu"]')?.textContent.includes(n), name);
};
const picker = page.getByTestId("thinking-effort");
const composer = page.locator("textarea").last();
const send = async text => {
  await composer.fill(text);
  await composer.press("Enter");
  await page.getByText("Mock answer to: "+text,{exact:false}).first().waitFor();
  await page.getByRole("button",{name:"Stop",exact:true}).waitFor({state:"detached"});
};
const request = () => page.evaluate(() => window.__chatReqs.at(-1));
try {
  db.prepare("INSERT INTO settings(key,value) VALUES ('defaultModel',?)").run(JSON.stringify("mock:1b"));
  await page.goto(process.env.APP_URL ?? "http://localhost:1420");
  await composer.waitFor();
  await page.getByTestId("model-menu").waitFor();
  assert.equal(await picker.count(),0);
  await choose("gpt-oss:20b");
  await picker.waitFor();
  assert.equal(await picker.inputValue(),"auto");
  await picker.selectOption("level:high");
  await send("Reasoning example");
  assert.equal((await request()).think,"high");
  assert.equal(await page.locator('[data-testid="assistant-message"] .mascot').first().evaluate(el=>el.getBoundingClientRect().width),44);
  await choose("qwen3:8b");
  assert.equal(await picker.inputValue(),"auto");
  await picker.selectOption("off");
  await send("Quick example");
  assert.equal((await request()).think,false);
  await choose("gpt-oss:20b");
  assert.equal(await picker.inputValue(),"level:high");
  await picker.selectOption("auto");
  await send("Default example");
  assert.equal(Object.hasOwn(await request(),"think"),false);
  await choose("mock:1b");
  assert.equal(await picker.count(),0);
  await send("Normal example");
  assert.equal(Object.hasOwn(await request(),"think"),false);
  await choose("gpt-oss:20b");
  await page.setViewportSize({width:800,height:720});
  assert.equal(await page.evaluate(() => {
    const rect = sel => document.querySelector(sel).getBoundingClientRect();
    const model = rect('[data-testid="model-menu"]'), effort = rect('[data-testid="thinking-effort"]'), send = rect('button[aria-label="Send"]');
    return model.right <= effort.left + 1 && effort.right <= send.left && send.right <= innerWidth;
  }), true);
  if (process.env.THINKING_SCREENSHOT) await page.screenshot({path:process.env.THINKING_SCREENSHOT});
  assert.equal(errors.length,0);
  console.log("PASS model-aware picker, per-model preferences, native request parameters and bigger conversation avatar");
} finally { await browser.close(); server.close(); }
