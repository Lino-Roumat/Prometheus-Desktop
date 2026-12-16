// A stand-in for an OpenAI-compatible provider (OpenAI, OpenRouter, LM Studio...): model list, streaming chat,
// a thinking model, picture input, and a key check. Records every request so tests can look at what was sent.
import http from "node:http";

export const KEY = "sk-test-123";

export function startMockOpenAI(port = 5188) {
  const requests = [];
  const server = http.createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    if (req.method === "OPTIONS") return res.end();
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const auth = req.headers.authorization ?? "";
      const rec = { method: req.method, url: req.url, auth, body: body ? JSON.parse(body) : null };
      requests.push(rec);
      const json = (status, o) => { res.statusCode = status; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
      if (auth !== "Bearer " + KEY && !req.url.startsWith("/open/") && !req.url.startsWith("/llama/")) return json(401, { error: { message: "Incorrect API key provided" } });
      const path = req.url.replace(/^\/(open|llama)/, "");
      if (req.method === "GET" && req.url.startsWith("/llama/") && path === "/v1/models") return json(200, { data: [{ id: "Llama-3.1-8B-Instruct-Q4_K_M.gguf" }, { id: "Llama-3.2-3B-Instruct.gguf" }] });
      if (req.method === "GET" && path === "/v1/models") {
        return json(200, { data: [{ id: "gpt-4o" }, { id: "gpt-4o-mini" }, { id: "o3-think" }, { id: "text-embedding-3-small" }, { id: "whisper-1" }] });
      }
      if (req.method === "POST" && path === "/v1/chat/completions") {
        const b = rec.body;
        const last = b.messages.filter((m) => m.role === "user").at(-1);
        const text = typeof last.content === "string" ? last.content : last.content.find((p) => p.type === "text")?.text ?? "";
        const sawImage = Array.isArray(last.content) && last.content.some((p) => p.type === "image_url");
        res.setHeader("Content-Type", "text/event-stream");
        const send = (o) => res.write("data: " + JSON.stringify(o) + "\n\n");
        const reply = sawImage ? "I can see the picture." : "Cloud answer to: " + text;
        const words = reply.split(" ");
        let i = 0;
        const slow = /slow/.test(text) ? 400 : 15;
        if (b.model.includes("think")) send({ choices: [{ delta: { reasoning: "Let me think. " } }] });
        const tick = () => {
          if (res.destroyed || res.writableEnded) return;
          if (i < words.length) { send({ choices: [{ delta: { content: words[i++] + (i < words.length ? " " : "") } }] }); return setTimeout(tick, slow); }
          send({ choices: [{ delta: {}, finish_reason: "stop" }] });
          send({ choices: [], usage: { prompt_tokens: 11, completion_tokens: words.length } });
          res.write("data: [DONE]\n\n");
          res.end();
        };
        res.on("close", () => { i = 1e9; });
        return tick();
      }
      json(404, { error: { message: "not found" } });
    });
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ server, requests, port })));
}
