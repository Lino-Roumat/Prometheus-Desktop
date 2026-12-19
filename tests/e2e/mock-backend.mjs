// A stand-in for the Tauri backend, so the real app UI can be driven in a normal browser:
// real SQLite (node:sqlite) with the app's real migrations, and a fake Ollama that streams words.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const migDir = path.join(here, "../../src-tauri/migrations");

export function startBackend(port = 5199) {
  const db = new DatabaseSync(":memory:");
  for (const f of fs.readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort()) db.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  const conv = (q) => q.replace(/\$(\d+)/g, "?$1");
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Headers", "*");
      if (req.method === "OPTIONS") return res.end();
      try {
        const { op, query, values } = JSON.parse(body);
        let out;
        if (op === "select") out = db.prepare(conv(query)).all(...values);
        else if (op === "execute") {
          const r = db.prepare(conv(query)).run(...values);
          out = [Number(r.changes), Number(r.lastInsertRowid)];
        } else out = null;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(out));
      } catch (e) {
        res.statusCode = 500;
        res.end(String(e));
      }
    });
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ server, db, port })));
}

/** Injected into the page before the app loads: fakes window.__TAURI_INTERNALS__. */
export const initScript = (port) => `
(() => {
  let cb = 1; const cancelled = new Set();
  const models = [{ name: "mock:1b", size: 1e9, parameter_size: "1B", family: "mock", capabilities: ["tools"], quantization: null, context_length: 8192 }];
  models.push({ name: "vision:1b", size: 1e9, parameter_size: "1B", family: "mock", capabilities: ["vision"], quantization: null, context_length: 8192 });
  window.__models = models; window.__chatReqs = []; try { window.__ollamaDown = localStorage.getItem("mock.ollamaDown") === "1"; } catch { window.__ollamaDown = false; }
  const post = (op, query, values) => fetch("http://localhost:${port}/", { method: "POST", body: JSON.stringify({ op, query, values }) }).then((r) => r.json());
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let llamaSrv = { running: false, port: null, model_path: null, pid: null, exit_code: null, log: [] };
  // mirrors llama_core::probe in Rust
  const llamaProbe = async (url) => {
    const root = url.trim().replace(/[/]+$/, "").replace(/[/]v1$/, ""), api = root + "/v1";
    const base = { state: "down", base_url: api, models: [], ctx: null, vision: false, model_path: null, build: null, is_llamacpp: false, router: false, error: null };
    let h; try { h = await fetch(root + "/health"); } catch { return { ...base, error: "Nothing answered at " + root + "." }; }
    if (h.status === 503) return { ...base, state: "loading", is_llamacpp: true };
    const m = await (await fetch(api + "/models")).json(); const p = await (await fetch(root + "/props")).json();
    const thinks = /<think>|enable_thinking/.test(p.chat_template || "");
    const models = m.data.map((x) => ({ id: x.id, name: x.id, vision: !!p.modalities?.vision, thinking: thinks, context_length: p.default_generation_settings?.n_ctx ?? null }));
    return { ...base, state: "ok", models, ctx: p.default_generation_settings?.n_ctx ?? null, vision: !!p.modalities?.vision, model_path: p.model_path, build: p.build_info, is_llamacpp: true };
  };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
    transformCallback(f) { const id = cb++; window["_" + id] = f; return id; },
    unregisterCallback(id) { delete window["_" + id]; },
    convertFileSrc: (p) => p,
    async invoke(cmd, a = {}) {
      if (cmd === "plugin:sql|load") return a.db;
      if (cmd === "plugin:sql|select") return post("select", a.query, a.values);
      if (cmd === "plugin:sql|execute") {
        if (window.__failUserInsert && a.query.startsWith("INSERT INTO messages") && a.values[2] === "user") {
          window.__failUserInsert = false; throw "Mock write failure";
        }
        return post("execute", a.query, a.values);
      }
      if (cmd === "plugin:event|listen") return 1;
      if (cmd === "plugin:app|version") return "0.0.0-test";
      if (cmd === "plugin:window|is_maximized") return false;
      if (cmd === "ollama_status") return window.__ollamaDown ? { ok: false, version: null, error: "down" } : { ok: true, version: "mock", error: null };
      if (cmd === "ollama_models") { if (window.__ollamaDown) throw "down"; } if (cmd === "ollama_models") return models.map((m) => ({ ...m }));
      if (cmd === "system_ram_gb") return 16;
      if (cmd === "ollama_delete") { const i = models.findIndex((m) => m.name === a.name); if (i >= 0) models.splice(i, 1); return null; }
      if (cmd === "ollama_pull") {
        const id = a.onEvent.id, rid = a.req.request_id, name = a.req.name;
        let idx = 0; const send = (m) => window["_" + id]({ index: idx++, message: m });
        const slow = /27b/.test(name) ? 400 : 60;
        send({ type: "progress", status: "pulling manifest", total: null, completed: null });
        for (let p = 1; p <= 5; p++) {
          await sleep(slow);
          if (cancelled.has(rid)) { send({ type: "cancelled" }); return null; }
          send({ type: "progress", status: "pulling " + name, total: 500, completed: p * 100 });
        }
        if (name.startsWith("nope")) { send({ type: "error", message: "pull model manifest: file does not exist" }); return null; }
        models.push({ name, size: 3e9, parameter_size: "4B", family: "mock", capabilities: /embed/.test(name) ? ["embedding"] : ["vision"], quantization: null, context_length: 8192 });
        send({ type: "done" });
        return null;
      }
      if (cmd === "ollama_embed") {
        // a tiny stand-in for real embeddings: words hashed into 64 slots
        window.__embedCalls = (window.__embedCalls || 0) + 1;
        return a.input.map((t) => {
          const v = new Array(64).fill(0);
          for (const w of t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3)) { let h = 0; for (const c of w) h = (h * 31 + c.charCodeAt(0)) % 64; v[h] += 1; }
          const n = Math.sqrt(v.reduce((x, y) => x + y * y, 0)) || 1;
          return v.map((x) => x / n);
        });
      }
      if (cmd === "plugin:dialog|save") return "/tmp/prometheus-test/" + String(a.options?.defaultPath ?? "file").split(/[\\/]/).pop();
      if (cmd === "write_text_file" || cmd === "write_binary_file") { (window.__writes = window.__writes || []).push({ cmd, ...a }); return null; }
      if (cmd === "github_oauth_start") { window.__githubOAuthStarted = true; return {user_code:"TEST-CODE",interval:0.1,expires_in:30}; }
      if (cmd === "plugin:opener|open_url") return null;
      if (cmd === "github_oauth_poll" || cmd === "github_oauth_test") return {login:"test-user",tools:[{name:"create_repository",description:"Create a repository",schema:{type:"object",properties:{name:{type:"string"},private:{type:"boolean"}},required:["name","private"]}},{name:"repo_tree",description:"List repository paths",schema:{type:"object",properties:{owner:{type:"string"},repo:{type:"string"},ref:{type:"string"},offset:{type:"integer"}},required:["owner","repo","ref"]}},{name:"read_file_chunk",description:"Read file page",schema:{type:"object",properties:{owner:{type:"string"},repo:{type:"string"},path:{type:"string"},branch:{type:"string"},offset:{type:"integer"}},required:["owner","repo","path","branch"]}}]};
      if (cmd === "github_oauth_cancel") return null;
      if (cmd === "github_oauth_disconnect") { window.__githubOAuthDisconnected=true; return null; }
      if (cmd === "github_oauth_call") { (window.__connectorCalls = window.__connectorCalls || []).push(a); return a.name==="repo_tree" ? JSON.stringify({paths:[{path:"src/App.tsx"}],next_offset:null}) : a.name==="read_file_chunk" ? JSON.stringify({content:"file section",next_offset:null}) : "Created test-user/test-repository"; }
      if(cmd==="browser_open"){window.__browserPage={url:a.url,title:"Example website",revision:1,loading:false};return null;}
      if(cmd==="browser_layout"){window.__browserVisible=a.visible;return null;}
      if(cmd==="browser_status")return window.__browserPage??null;
      if(cmd==="browser_history")return null;
      if(cmd==="browser_close"){window.__browserPage=null;return null;}
      if(cmd==="browser_read_page"){window.__browserReads=(window.__browserReads??0)+1;return {title:"Example website",text:"Example content."};}
      if (cmd === "connector_test") {
        if (window.__connectorFault) throw "Connector credential expired";
        (window.__connectorTests = window.__connectorTests || []).push({kind:a.kind,address:a.address});
        return [{name:"search_repositories",description:"Find repositories",schema:{type:"object",properties:{query:{type:"string"}},required:["query"]}}];
      }
      if (cmd === "connector_disconnect") { (window.__connectorDisconnects = window.__connectorDisconnects || []).push(a.kind); return null; }
      if (cmd === "connector_call") {
        (window.__connectorCalls = window.__connectorCalls || []).push(a);
        if (window.__connectorFault) throw "Connector credential expired";
        return "Repository: Prometheus Desktop";
      }
      if (cmd === "web_search") {
        (window.__searchReqs = window.__searchReqs || []).push(a);
        if (window.__searchFault) throw "Mock search service unavailable";
        if (a.service === "tavily") {
          const key = (window.__keys || {})["websearch:tavily"];
          if (!key) throw "Add your free Tavily key in Settings > Tools & Connectors.";
          if (key === "tvly-bad") throw "Tavily did not accept the key. Check it in Settings > Tools & Connectors.";
        }
        if (window.__searchSlow) {
          for (let i=0; i<100; i++) {
            if (cancelled.has(a.requestId)) throw "Search cancelled";
            await sleep(50);
          }
        }
        return [{ title: "Test source", url: "https://example.org/source", snippet: "Verified example" }];
      }
      if (cmd === "ollama_cancel") { cancelled.add(a.requestId); (window.__aborts || {})[a.requestId]?.abort(); return null; }
      if (cmd === "ollama_generate") return "Chat " + (a.messages.filter((m) => m.role === "user").pop()?.content ?? "").split(" ")[0];
      if ((cmd === "ollama_chat" || cmd === "provider_chat") && /long-term memory of a personal assistant/.test((a.req.messages[0] || {}).content || "")) {
        // The memory note-taker. Tests queue answers in window.__memoryReplies; "{{id:words}}" becomes the
        // short id of the listed memory containing those words. Default: nothing to remember.
        (window.__memoryReqs = window.__memoryReqs || []).push({ cmd, ...a.req });
        const id = a.onEvent.id; let idx = 0; const send = (m) => window["_" + id]({ index: idx++, message: m });
        const listing = a.req.messages[1].content;
        let text = (window.__memoryReplies && window.__memoryReplies.shift()) || '{"ops":[]}';
        text = text.replace(/[{][{]id:([^}]+)[}][}]/g, (_, w) => (listing.split("\\n").find((l) => l.includes(w)) || "").split(" ")[0]);
        await sleep(30);
        send({ type: "token", text });
        send({ type: "done", promptTokens: 5, outputTokens: 5, evalDurationNs: 1e9, promptEvalDurationNs: 1, loadDurationNs: 1, totalDurationNs: 1e9 });
        return null;
      }
      if (cmd === "ollama_chat") {
        window.__chatReqs.push(a.req);
        const id = a.onEvent.id, rid = a.req.request_id;
        const last = a.req.messages.filter((m) => m.role === "user").pop()?.content ?? "";
        const slow = /slow/.test(last) ? 700 : 40;
        let idx = 0; const send = (m) => window["_" + id]({ index: idx++, message: m });
        const fault = window.__chatFault; window.__chatFault = null;
        if (fault === "reject") throw "Mock model unavailable";
        if (fault === "missing-terminal") { send({ type: "token", text: "Partial answer" }); return null; }
        if (fault === "duplicate-terminal") {
          send({ type: "token", text: "One answer" });
          const done = { type: "done", promptTokens: 5, outputTokens: 5, evalDurationNs: 1e9, promptEvalDurationNs: 1, loadDurationNs: 1, totalDurationNs: 1e9 };
          send(done); send(done); throw "Late mock failure";
        }
        if (window.__replies && window.__replies.length) {
          // a scripted answer (tests queue these), streamed in small pieces so newlines survive
          const text = window.__replies.shift();
          if (typeof text === "string") {
            for (let i = 0; i < text.length; i += 24) { await sleep(5); send({ type: "token", text: text.slice(i, i + 24) }); }
          } else {
            for (const event of text) { await sleep(5); send(event); }
          }
          send({ type: "done", promptTokens: 5, outputTokens: 5, evalDurationNs: 1e9, promptEvalDurationNs: 1, loadDurationNs: 1, totalDurationNs: 1e9 });
          return null;
        }
        for (const w of ("Mock answer to: " + last).split(" ")) {
          if (cancelled.has(rid)) { send({ type: "cancelled" }); return null; }
          await sleep(slow); send({ type: "token", text: w + " " });
        }
        send({ type: "done", promptTokens: 5, outputTokens: 5, evalDurationNs: 1e9, promptEvalDurationNs: 1, loadDurationNs: 1, totalDurationNs: 1e9 });
        return null;
      }
      // ---- stand-ins for the Rust provider commands (src-tauri/src/providers.rs); Rust itself is covered by cargo tests ----
      if (cmd === "provider_key_set") { (window.__keys = window.__keys || {})[a.providerId] = a.key; return null; }
      if (cmd === "provider_key_status") return !!(window.__keys || {})[a.providerId];
      if (cmd === "provider_key_clear") { delete (window.__keys || {})[a.providerId]; return null; }
      if (cmd === "provider_models") {
        const key = a.apiKey || (window.__keys || {})[a.providerId];
        let r; try { r = await fetch(a.baseUrl.replace(/[/]+$/, "") + "/models", { headers: key ? { Authorization: "Bearer " + key } : {} }); } catch (e) { throw "Could not reach " + a.baseUrl + ". Check the address and your internet connection."; }
        if (r.status === 401) throw "The provider did not accept the API key (401). Check the key in Settings > Models. Incorrect API key provided";
        if (!r.ok) throw "The provider returned an error (" + r.status + ").";
        const j = await r.json();
        return j.data.filter((m) => !/embed|whisper/.test(m.id)).map((m) => ({ id: m.id, name: m.name || m.id, vision: /4o|vision|gemini/.test(m.id), thinking: /think|o3|r1/.test(m.id), context_length: m.context_length || null }));
      }
      if (cmd === "provider_chat") {
        const q = a.req, id = a.onEvent.id, rid = q.request_id;
        let idx = 0; const send = (m) => window["_" + id]({ index: idx++, message: m });
        (window.__providerReqs = window.__providerReqs || []).push(q);
        const key = (window.__keys || {})[q.provider_id];
        const msgs = q.messages.map((m) => m.images && m.images.length ? { role: m.role, content: [{ type: "text", text: m.content }, ...m.images.map((i) => ({ type: "image_url", image_url: { url: "data:image/png;base64," + i } }))] } : { role: m.role, content: m.content });
        const ctl = new AbortController(); window.__aborts = window.__aborts || {}; window.__aborts[rid] = ctl;
        let r;
        try { r = await fetch(q.base_url + "/chat/completions", { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json", ...(key ? { Authorization: "Bearer " + key } : {}) }, body: JSON.stringify({ model: q.model, messages: msgs, stream: true, stream_options: { include_usage: true }, temperature: q.temperature }) }); }
        catch (e) { send(ctl.signal.aborted ? { type: "cancelled" } : { type: "error", message: "Could not reach the provider." }); return null; }
        if (!r.ok) { const t = await r.text(); let m = t; try { m = JSON.parse(t).error.message; } catch {} send({ type: "error", message: (r.status === 401 ? "The provider did not accept the API key (401). " : "The provider returned an error (" + r.status + "). ") + m }); return null; }
        const reader = r.body.getReader(), dec = new TextDecoder(); let buf = "", usage = {}, timings = null;
        try {
          for (;;) {
            const { done, value } = await reader.read(); if (done) break;
            buf += dec.decode(value, { stream: true });
            let nl; while ((nl = buf.indexOf("\\n")) >= 0) {
              const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
              if (!line.startsWith("data:")) continue; const d = line.slice(5).trim(); if (d === "[DONE]") continue;
              const j = JSON.parse(d); if (j.usage) usage = j.usage; if (j.timings) timings = j.timings;
              const dl = j.choices && j.choices[0] && j.choices[0].delta; if (!dl) continue;
              const th = dl.reasoning_content || dl.reasoning; if (th) send({ type: "thinking", text: th });
              if (dl.content) send({ type: "token", text: dl.content });
            }
          }
        } catch (e) { send({ type: "cancelled" }); return null; }
        if (timings) send({ type: "done", promptTokens: timings.prompt_n + (timings.cache_n || 0), outputTokens: timings.predicted_n, evalDurationNs: timings.predicted_ms * 1e6, promptEvalDurationNs: timings.prompt_ms * 1e6, loadDurationNs: null, totalDurationNs: 1e9 });
        else send({ type: "done", promptTokens: usage.prompt_tokens ?? null, outputTokens: usage.completion_tokens ?? null, evalDurationNs: 1e9, promptEvalDurationNs: null, loadDurationNs: null, totalDurationNs: 1e9 });
        return null;
      }
      if (cmd === "provider_generate") return "Cloud title";
      // ---- stand-ins for the llama.cpp commands (src-tauri/src/llamacpp.rs; the Rust side has its own cargo tests) ----
      if (cmd === "llamacpp_probe") return llamaProbe(a.baseUrl);
      if (cmd === "llamacpp_detect") { const out = []; for (const p of (window.__llamaPorts || [])) { const r = await llamaProbe("http://127.0.0.1:" + p + "/v1"); if (r.state !== "down") out.push(r); } return out; }
      if (cmd === "llamacpp_list_gguf") { if (!window.__gguf || !window.__gguf[a.dir]) throw "The folder " + a.dir + " was not found."; return window.__gguf[a.dir]; }
      if (cmd === "llamacpp_server_state") return { ...llamaSrv, log: [...llamaSrv.log] };
      if (cmd === "llamacpp_start") {
        const c = a.cfg; window.__llamaStarts = (window.__llamaStarts || 0) + 1; window.__llamaCfg = c;
        if (!/llama-server(\.exe)?$/i.test(c.server_path)) throw "Pick the file called llama-server.exe from the llama.cpp folder.";
        const model = c.model_path.split(/[\\/]/).pop().replace(/\.gguf$/i, "");
        const ctl = (o) => fetch("http://127.0.0.1:" + c.port + "/__control", { method: "POST", body: JSON.stringify(o) });
        if (/broken/.test(model)) { llamaSrv = { running: false, port: null, model_path: null, pid: null, exit_code: 1, log: ["> llama-server -m " + c.model_path, "llama_model_load: error loading model: invalid magic", "main: exiting due to model loading error"] }; return 1; }
        try { await ctl({ down: false, loading: true, model, vision: !!c.mmproj_path, ctx: c.ctx_size || 40960 }); } catch { throw "Could not start llama-server: mock not running"; }
        llamaSrv = { running: true, port: c.port, model_path: c.model_path, pid: 4242, exit_code: null, log: ["> llama-server -m " + c.model_path + " --port " + c.port, "load_tensors: loading model", "main: server is listening on http://127.0.0.1:" + c.port] };
        setTimeout(() => ctl({ loading: false }), 1200);
        return 4242;
      }
      if (cmd === "llamacpp_stop") { if (llamaSrv.running) { await fetch("http://127.0.0.1:" + llamaSrv.port + "/__control", { method: "POST", body: JSON.stringify({ down: true }) }).catch(() => {}); } llamaSrv = { running: false, port: null, model_path: null, pid: null, exit_code: null, log: llamaSrv.log }; return null; }
      if (cmd === "plugin:dialog|open") { const q = window.__openQueue || []; return q.length ? q.shift() : null; }
      return null;
    },
  };
})();
`;
