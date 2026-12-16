// A stand-in for llama.cpp's llama-server: /health (503 while "loading"), /v1/models, /props, and streaming
// /v1/chat/completions with reasoning_content, picture input and llama.cpp's `timings` block.
// Tests steer it with POST /__control { loading, down, model, vision }.
import http from "node:http";

export function startMockLlama(port = 5191) {
  const state = { loading: false, down: false, model: "Qwen3-4B-Q4_K_M", vision: false, ctx: 8192 };
  const requests = [];
  const server = http.createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    if (req.method === "OPTIONS") return res.end();
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const json = (status, o) => { res.statusCode = status; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
      if (req.url === "/__control") { Object.assign(state, JSON.parse(body || "{}")); return json(200, state); }
      // "down": behave like nothing is listening
      if (state.down) return res.destroy();
      requests.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null });
      if (req.url === "/health") return state.loading ? json(503, { error: { code: 503, message: "Loading model", type: "unavailable_error" } }) : json(200, { status: "ok" });
      if (state.loading) return json(503, { error: { code: 503, message: "Loading model" } });
      if (req.url === "/v1/models") return json(200, { object: "list", data: [{ id: state.model, object: "model", owned_by: "llamacpp", meta: { n_ctx_train: 40960 } }] });
      if (req.url === "/props") return json(200, { default_generation_settings: { n_ctx: state.ctx }, model_path: "C:\\models\\" + state.model + ".gguf", modalities: { vision: state.vision }, build_info: "b7000-mock", chat_template: "{% if enable_thinking %}<think>{% endif %}" });
      if (req.method === "POST" && req.url === "/v1/chat/completions") {
        const b = JSON.parse(body);
        const last = b.messages.filter((m) => m.role === "user").at(-1);
        const text = typeof last.content === "string" ? last.content : last.content.find((p) => p.type === "text")?.text ?? "";
        const sawImage = Array.isArray(last.content) && last.content.some((p) => p.type === "image_url");
        res.setHeader("Content-Type", "text/event-stream");
        const send = (o) => res.write("data: " + JSON.stringify(o) + "\n\n");
        const words = (sawImage ? "I can see the picture." : "llama.cpp answer to: " + text).split(" ");
        const slow = /slow/.test(text) ? 350 : 15;
        let i = 0;
        send({ choices: [{ delta: { reasoning_content: "Thinking it over. " } }] });
        const tick = () => {
          if (res.destroyed || res.writableEnded) return;
          if (i < words.length) { send({ choices: [{ delta: { content: words[i++] + (i < words.length ? " " : "") } }] }); return setTimeout(tick, slow); }
          send({ choices: [{ delta: {}, finish_reason: "stop" }], timings: { cache_n: 3, prompt_n: 9, prompt_ms: 12.5, predicted_n: 42, predicted_ms: 600 } });
          res.write("data: [DONE]\n\n");
          res.end();
        };
        res.on("close", () => { i = 1e9; });
        return tick();
      }
      json(404, { error: { message: "not found" } });
    });
  });
  const control = (o) => fetch(`http://127.0.0.1:${port}/__control`, { method: "POST", body: JSON.stringify(o) }).then((r) => r.json());
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, state, requests, port, control })));
}
