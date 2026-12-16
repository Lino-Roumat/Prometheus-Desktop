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
  const models = [{ name: "mock:1b", size: 1e9, parameter_size: "1B", family: "mock", capabilities: [], quantization: null, context_length: 8192 }];
  models.push({ name: "vision:1b", size: 1e9, parameter_size: "1B", family: "mock", capabilities: ["vision"], quantization: null, context_length: 8192 });
  window.__models = models; window.__chatReqs = [];
  const post = (op, query, values) => fetch("http://localhost:${port}/", { method: "POST", body: JSON.stringify({ op, query, values }) }).then((r) => r.json());
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
    transformCallback(f) { const id = cb++; window["_" + id] = f; return id; },
    unregisterCallback(id) { delete window["_" + id]; },
    convertFileSrc: (p) => p,
    async invoke(cmd, a = {}) {
      if (cmd === "plugin:sql|load") return a.db;
      if (cmd === "plugin:sql|select") return post("select", a.query, a.values);
      if (cmd === "plugin:sql|execute") return post("execute", a.query, a.values);
      if (cmd === "plugin:event|listen") return 1;
      if (cmd === "plugin:app|version") return "0.0.0-test";
      if (cmd === "plugin:window|is_maximized") return false;
      if (cmd === "ollama_status") return { ok: true, version: "mock", error: null };
      if (cmd === "ollama_models") return models.map((m) => ({ ...m }));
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
      if (cmd === "ollama_cancel") { cancelled.add(a.requestId); return null; }
      if (cmd === "ollama_generate") return "Chat " + (a.messages.filter((m) => m.role === "user").pop()?.content ?? "").split(" ")[0];
      if (cmd === "ollama_chat") {
        window.__chatReqs.push(a.req);
        const id = a.onEvent.id, rid = a.req.request_id;
        const last = a.req.messages.filter((m) => m.role === "user").pop()?.content ?? "";
        const slow = /slow/.test(last) ? 700 : 40;
        let idx = 0; const send = (m) => window["_" + id]({ index: idx++, message: m });
        if (window.__replies && window.__replies.length) {
          // a scripted answer (tests queue these), streamed in small pieces so newlines survive
          const text = window.__replies.shift();
          for (let i = 0; i < text.length; i += 24) { await sleep(5); send({ type: "token", text: text.slice(i, i + 24) }); }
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
      return null;
    },
  };
})();
`;
