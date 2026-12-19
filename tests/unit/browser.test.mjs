import test from "node:test";
import assert from "node:assert/strict";
import {normalizeBrowserAddress,sameBrowserPage,browserPageTool} from "../../src/lib/browserCore.ts";
import {ToolSession} from "../../src/lib/toolCore.ts";
const page={url:"https://github.com/example/repo?secret=hidden#private",title:"Repository",revision:4,loading:false};
test("browser only accepts HTTPS websites without credentials or local/app addresses",()=>{
  assert.equal(normalizeBrowserAddress("github.com"),"https://github.com/");
  for(const u of ["http://github.com","https://tauri.localhost","https://127.0.0.1","https://localhost","file:///tmp/x","javascript:alert(1)","https://user:pass@github.com","https://a.internal"])assert.throws(()=>normalizeBrowserAddress(u));
});
test("navigation invalidates page approval",()=>{
  assert.equal(sameBrowserPage(page,{...page}),true);
  assert.equal(sameBrowserPage(page,{...page,revision:5}),false);
  assert.equal(sameBrowserPage(page,{...page,url:"https://github.com/elsewhere"}),false);
  assert.equal(sameBrowserPage(page,{...page,loading:true}),false);
  assert.equal(sameBrowserPage(page,null),false);
});
test("browser tool requires approval and keeps query/fragment out of model context",async()=>{
  let reads=0;
  const tool=browserPageTool(page,true,async()=>{reads++;return {title:"Repository",text:"A visible page."};});
  const call={name:tool.name,arguments:{}};
  const denied=new ToolSession([tool],()=>true,async detail=>{assert.match(detail,/remote AI provider/);assert.doesNotMatch(detail,/secret=hidden/);return false;},()=>{},new AbortController().signal,1000);
  assert.match((await denied.run(call)).text,/declined/);
  assert.equal(reads,0);
  const allow=new ToolSession([tool],()=>true,async()=>true,()=>{},new AbortController().signal,1000);
  const result=await allow.run(call);
  assert.match(result.text,/A visible page/);
  assert.doesNotMatch(result.text,/secret=hidden|#private/);
  assert.equal(reads,1);
});
