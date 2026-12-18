import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { createSearchService, ftsExpression, isLocalEmbedding } from "../../src/lib/searchCore.ts";

const directory = new URL("../../src-tauri/migrations/",import.meta.url);
function migrate(d, before = Infinity) {
  for (const f of readdirSync(directory).filter(f=>f.endsWith(".sql") && Number(f.split("_")[0])<=before).sort())
    d.exec(readFileSync(new URL(f,directory),"utf8"));
}
const T=1740000000000;
function seed(d) {
  d.exec(`
    INSERT INTO projects(id,name,instructions,created_at,updated_at) VALUES ('p','Aurora project','aurora instructions',${T},${T}),('other','Other','',${T},${T});
    INSERT INTO chats(id,title,project_id,created_at,updated_at) VALUES ('c','Aurora chat','p',${T},${T}),('outside','Unlinked',NULL,${T},${T});
    INSERT INTO messages(id,chat_id,role,content,created_at) VALUES ('m','c','user','An aurora message with unique phrase',${T}),('private','outside','user','unrelated bicycle',${T});
    INSERT INTO notes(id,title,content,source_chat_id,created_at,updated_at) VALUES ('n','Saved Note','An aurora note','c',${T},${T});
    INSERT INTO collections(id,name,created_at) VALUES ('col','Research',${T});
    INSERT INTO documents(id,collection_id,name,text,created_at) VALUES ('d','col','Report.pdf','Late text about aurora and café',${T});
    INSERT INTO project_collections VALUES ('p','col'),('other','col');
    INSERT INTO creations(id,chat_id,title,type,created_at,updated_at) VALUES ('k','c','Generated design','html',${T},${T});
    INSERT INTO creation_versions(id,creation_id,n,content,created_at) VALUES ('v','k',1,'historic draft',${T}),('v2','k',2,'aurora latest version',${T});
  `);
}
function setup(embed) {
  const d=new DatabaseSync(":memory:"); migrate(d,13); seed(d);
  d.exec(readFileSync(new URL("014_unified_search.sql",directory),"utf8"));
  const search=createSearchService(async()=>({ select:async(q,v=[])=>d.prepare(q.replace(/\$(\d+)/g,"?$1")).all(...v), execute:async(q,v=[])=>d.prepare(q.replace(/\$(\d+)/g,"?$1")).run(...v) }),embed);
  return {d,search};
}
const ids=r=>r.results.map(x=>x.id).sort();

test("upgrade backfills six content kinds, keeps original rows and returns snippets and destinations", async()=>{
  const {d,search}=setup();
  const r=await search({query:"aurora"});
  assert.deepEqual(ids(r),["c","d","k","m","n","p"]);
  assert.equal(r.results.find(x=>x.id==="m").chatId,"c");
  assert.match(r.results.find(x=>x.id==="d").snippet,/aurora/);
  assert.equal(r.results.find(x=>x.id==="d").collectionId,"col");
  assert.equal(d.prepare("SELECT content FROM creation_versions WHERE id='v'").get().content,"historic draft");
  assert.deepEqual(ids(await search({query:"historic"})),[]);
  assert.deepEqual(ids(await search({query:"cafe"})),["d"]);
  assert.deepEqual(ids(await search({query:"aurora uni"})),["m"]);
  assert.equal((await search({query:"aurora",limit:1})).results.length,1);
  d.close();
});
test("types, project links, unassigned content, and inclusive date filters are applied before limits",async()=>{
  const {d,search}=setup();
  assert.deepEqual(ids(await search({query:"aurora",kinds:["document","note"],projectId:"p",from:T,to:T})),["d","n"]);
  assert.deepEqual(ids(await search({query:"aurora",projectId:"other"})),["d"]);
  assert.deepEqual(ids(await search({query:"aurora",projectId:null})),[]);
  assert.deepEqual(ids(await search({query:"aurora",kinds:["document"],from:T+1})),[]);
  assert.deepEqual(ids(await search({query:"aurora",kinds:[]})),[]);
  d.exec("UPDATE chats SET project_id='other' WHERE id='c'; DELETE FROM project_collections WHERE project_id='p'");
  assert.deepEqual(ids(await search({query:"aurora",projectId:"p"})),["p"]);
  assert.deepEqual(ids(await search({query:"aurora",projectId:"other"})),["c","d","k","m","n"]);
  d.close();
});
test("inserts, edits, renames, version switching, deletions and cascade stay consistent",async()=>{
  const {d,search}=setup();
  d.exec(`INSERT INTO messages(id,chat_id,role,content,created_at,reply_to) VALUES ('a','c','assistant','obsolete response',${T},'m'),('b','c','assistant','new response',${T},'m');
  UPDATE notes SET content='edited note' WHERE id='n';
  UPDATE projects SET instructions='changed instruction',name='Renamed' WHERE id='p';
  UPDATE chats SET title='Renamed chat' WHERE id='c';
  UPDATE documents SET text='new document text' WHERE id='d';
  UPDATE creation_versions SET content='updated version' WHERE id='v2';
  `);
  assert.deepEqual(ids(await search({query:"aurora"})),["m"]);
  assert.deepEqual(ids(await search({query:"obsolete"})),[]);
  assert.deepEqual(ids(await search({query:"new response"})),["b"]);
  d.exec("UPDATE messages SET active=CASE WHEN id='a' THEN 1 ELSE 0 END WHERE id IN ('a','b')");
  assert.deepEqual(ids(await search({query:"obsolete"})),["a"]);
  assert.deepEqual(ids(await search({query:"new response"})),[]);
  assert.deepEqual(ids(await search({query:"updated version"})),["k"]);
  d.exec("DELETE FROM creation_versions WHERE id='v2'");
  assert.deepEqual(ids(await search({query:"historic"})),["k"]);
  d.exec("DELETE FROM notes; DELETE FROM documents; DELETE FROM creations; DELETE FROM projects WHERE id='p'; DELETE FROM chats WHERE id='c'");
  assert.deepEqual(ids(await search({query:"aurora"})),[]);
  assert.deepEqual(ids(await search({query:"edited"})),[]);
  assert.deepEqual(ids(await search({query:"historic"})),[]);
  assert.deepEqual(ids(await search({query:"obsolete"})),[]);
  assert.deepEqual(ids(await search({query:"bicycle"})),["private"]);
  d.close();
});
test("queries are literal, accents/prefixes work, empty and punctuation queries are safe",async()=>{
  const {d,search}=setup();
  assert.equal(ftsExpression('a" OR b*'),'"a"* AND "OR"* AND "b"*');
  assert.deepEqual(ids(await search({query:'" OR * -- ( )'})),[]);
  assert.deepEqual(ids(await search({query:"%_"})),[]);
  assert.equal((await search({query:"",limit:3})).results.length,3);
  assert.ok((await search({query:"aurora"})).results.every(x=>x.snippet.length<=320));
  d.close();
});
test("semantic search is explicit, bounded, scoped, local-only, and falls back on model failure",async()=>{
  let calls=0;
  const {d,search}=setup(async (_url,_model,inputs)=>{
    calls++;
    assert.ok(inputs.length<=12);
    return inputs.map(t=>/polar lights|aurora/i.test(t)?[1,0]:[0,1]);
  });
  assert.equal((await search({query:"polar lights"})).results.length,0);
  assert.equal(calls,0);
  for (const url of ["https://example.com","http://localhost.example.com","http://localhost@evil.com","http://127.0.0.1/redirect"]) {
    assert.equal(isLocalEmbedding(url,"nomic-embed-text"),false);
    assert.equal((await search({query:"aurora",semantic:{url,model:"nomic-embed-text"}})).semantic,"unavailable");
  }
  assert.equal(calls,0);
  assert.equal(isLocalEmbedding("http://localhost:11434","nomic-embed-text:cloud"),false);
  const local={url:"http://127.0.0.1:11434",model:"nomic-embed-text"};
  const r=await search({query:"polar lights",projectId:"other",semantic:local});
  assert.equal(r.semantic,"used");
  assert.deepEqual(ids(r),["d"]);
  assert.equal(r.results[0].match,"semantic");
  const cachedCalls=calls;
  assert.deepEqual(ids(await search({query:"polar lights",projectId:"other",semantic:local})),["d"]);
  assert.equal(calls,cachedCalls+1); // only the query is embedded on subsequent searches
  d.exec("UPDATE documents SET text='revised unrelated document' WHERE id='d'");
  assert.equal(d.prepare(`SELECT COUNT(*) AS n FROM search_embeddings v JOIN search_entries e ON e.rowid=v.entry_id WHERE e.kind='document'`).get().n,0);
  assert.deepEqual(ids(await search({query:"polar lights",projectId:"other",semantic:local})),[]);
  d.exec("UPDATE documents SET text='aurora again' WHERE id='d'");
  const broken=createSearchService(async()=>({select:async(q,v)=>d.prepare(q.replace(/\$(\d+)/g,"?$1")).all(...v),execute:async(q,v)=>d.prepare(q.replace(/\$(\d+)/g,"?$1")).run(...v)}),async()=>{throw new Error("offline")});
  assert.deepEqual(ids(await broken({query:"aurora",semantic:local})),["c","d","k","m","n","p"]);
  d.close();
});
