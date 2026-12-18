// The real search modal uses the migrated SQLite database, with no inference calls.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { startBackend, initScript } from "./mock-backend.mjs";
const require=createRequire(import.meta.url);
let chromium;
try { ({chromium}=require("playwright")); } catch { ({chromium}=createRequire(execSync("npm root -g").toString().trim()+"/")("playwright")); }
const {server,db,port}=await startBackend(5192);
const t=Date.now();
db.exec(`
 INSERT INTO projects(id,name,instructions,created_at,updated_at) VALUES ('p','Workspace project','searchprojectmarker',${t},${t});
 INSERT INTO chats(id,title,project_id,created_at,updated_at) VALUES ('c','Lighthouse conversation','p',${t},${t});
 INSERT INTO messages(id,chat_id,role,content,created_at) VALUES ('m','c','user','searchmessagemarker appears inside a chat',${t});
 INSERT INTO notes(id,title,content,created_at,updated_at) VALUES ('other','Unrelated newer note','Nothing',${t},${t+1}),('n','Selected note','searchnotemarker',${t},${t});
 INSERT INTO collections(id,name,created_at) VALUES ('col','Research',${t});
 INSERT INTO documents(id,collection_id,name,text,status,progress,created_at) VALUES ('d','col','Document report','searchdocumentmarker','ready',100,${t});
 INSERT INTO creations(id,chat_id,title,type,created_at,updated_at) VALUES ('k','c','Generated artifact','markdown',${t},${t});
 INSERT INTO creation_versions(id,creation_id,n,content,created_at) VALUES ('v','k',1,'searchcreationmarker',${t});
`);
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1360,height:900}});
const errors=[];
page.on("pageerror",e=>errors.push(e.message));
await page.addInitScript(initScript(port));
const dialog=page.getByRole("dialog",{name:"Search"});
async function find(q) {
  await page.keyboard.press("Control+k");
  await dialog.getByRole("combobox").fill(q);
  const option=dialog.getByRole("option").filter({hasText:q});
  await option.waitFor();
  assert.equal(await option.count(),1);
  await option.click();
  await dialog.waitFor({state:"detached"});
}
try {
  await page.goto(process.env.APP_URL ?? "http://localhost:1420");
  await page.locator("aside").getByText("Lighthouse conversation",{exact:true}).waitFor();
  await find("searchmessagemarker");
  await page.locator("#message-m").waitFor();
  await find("searchnotemarker");
  await page.locator("main").getByRole("heading",{name:"Selected note",exact:true}).waitFor();
  await find("searchdocumentmarker");
  await page.locator("main").getByText("searchdocumentmarker",{exact:true}).waitFor();
  await find("searchprojectmarker");
  await page.locator("main").getByText("Workspace project",{exact:true}).first().waitFor();
  await find("searchcreationmarker");
  await page.locator('[data-testid="panel-title"]').filter({hasText:"Generated artifact"}).waitFor();
  assert.equal(await page.evaluate(()=>window.__chatReqs.length),0);
  assert.deepEqual(errors,[]);
  console.log("PASS unified content search opens the exact message, note, document, project and creation without inference");
} finally {
  await browser.close(); server.close();
}
