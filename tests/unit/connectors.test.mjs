import test from "node:test";
import assert from "node:assert/strict";
import { emptyConnector, normalizeEndpoint, normalizeCatalog, connectorDefinitions, validateConnectorArgs } from "../../src/lib/connectorCore.ts";
import { ToolSession } from "../../src/lib/toolCore.ts";
const schema = {type:"object",properties:{query:{type:"string"},count:{type:"integer"}},required:["query"]};
const tool = {name:"search_repositories",description:"Search repositories",schema};
const github = {...emptyConnector("github"),connected:true,enabled:true,tools:[tool],selected:[tool.name]};
test("endpoint validation fixes GitHub destination and requires HTTPS except localhost",()=>{
  assert.equal(normalizeEndpoint("github",github.address),github.address);
  assert.throws(()=>normalizeEndpoint("github","https://evil.example/mcp"),/official/);
  assert.throws(()=>normalizeEndpoint("mcp","http://evil.example/mcp"),/HTTPS/);
  assert.throws(()=>normalizeEndpoint("mcp","https://token@evil.example/mcp"));
  assert.equal(normalizeEndpoint("mcp","http://localhost:8000/mcp"),"http://localhost:8000/mcp");
});
test("local-only, disabled, disconnected and remote model permissions block discovery",()=>{
  const exec=async()=> "ok";
  for(const config of [{...github,enabled:false},{...github,connected:false},{...github,selected:[]}]) assert.equal(connectorDefinitions([config],false,false,exec).length,0);
  assert.equal(connectorDefinitions([github],true,false,exec).length,0);
  assert.equal(connectorDefinitions([github],false,true,exec).length,0);
  assert.equal(connectorDefinitions([{...github,allowRemoteModel:true}],false,true,exec).length,1);
});
test("catalog and arguments reject unknown invalid inputs",()=>{
  assert.equal(normalizeCatalog([tool,tool,{...tool,name:"bad tool"}]).length,1);
  assert.deepEqual(validateConnectorArgs(schema,{query:"repo",count:2}),{query:"repo",count:2});
  for(const invalid of [{},{query:false},{query:"repo",count:2.5},{query:"repo",token:"secret"}]) assert.throws(()=>validateConnectorArgs(schema,invalid));
});
test("connector is routed through explicit approval; denial never executes",async()=>{
  let executed=0;
  const defs=connectorDefinitions([github],false,false,async()=>{executed++;return "result";});
  const call={name:defs[0].name,arguments:{query:"public repo"}};
  const session=new ToolSession(defs,()=>true,async detail=>{assert.match(detail,/GitHub/);assert.match(detail,/public repo/);return false;},()=>{},new AbortController().signal,1000);
  assert.match((await session.run(call)).text,/declined/);
  assert.equal(executed,0);
  const allowed=new ToolSession(defs,()=>true,async()=>true,()=>{},new AbortController().signal,1000);
  assert.equal((await allowed.run(call)).text,"result");
  assert.equal(executed,1);
});

test("GitHub account tools use fixed API, unique names, and the same approval gates",async()=>{
  const schema={type:"object",properties:{name:{type:"string"},private:{type:"boolean"}},required:["name","private"]};
  const create={name:"create_repository",description:"Create a repository",schema};
  const native={...emptyConnector("github_oauth"),connected:true,enabled:true,tools:[create],selected:[create.name]};
  assert.equal(normalizeEndpoint("github_oauth",native.address),"https://api.github.com/");
  assert.throws(()=>normalizeEndpoint("github_oauth","https://example.com/"),/official/);
  assert.equal(connectorDefinitions([native],true,false,async()=> "ok").length,0);
  assert.equal(connectorDefinitions([native],false,true,async()=> "ok").length,0);
  let calls=0;
  const defs=connectorDefinitions([github,{...emptyConnector("mcp"),connected:true,enabled:true},native],false,false,async()=>{calls++;return "created";});
  const definition=defs.find(d=>d.name==="connector_github_oauth_create_repository");
  assert.ok(definition);
  const call={name:definition.name,arguments:{name:"private-test",private:true}};
  const denied=new ToolSession(defs,()=>true,async detail=>{assert.match(detail,/private-test/);return false;},()=>{},new AbortController().signal,1000);
  assert.match((await denied.run(call)).text,/declined/);
  assert.equal(calls,0);
  const allowed=new ToolSession(defs,()=>true,async()=>true,()=>{},new AbortController().signal,1000);
  assert.equal((await allowed.run(call)).text,"created");
  assert.equal(calls,1);
});
