// llama.cpp (llama-server) as an engine on this PC, next to Ollama.
// Chats with it go through the OpenAI-compatible provider layer (provider kind "llamacpp"); this file adds what is
// special about llama.cpp: finding a running server, reading what it has loaded, and starting one from a .gguf file.
import { invoke } from "@tauri-apps/api/core";
import type { CloudModel, Provider } from "./providers";

export interface LlamaCppSettings {
  /** llama-server.exe, for starting the server from Prometheus */
  serverPath: string;
  /** a folder with .gguf model files */
  modelsDir: string;
  /** the model file to start */
  modelPath: string;
  /** picture helper (mmproj) for vision models, found next to the model */
  mmprojPath: string;
  port: number;
  /** 0 = the model's own default */
  ctxSize: number;
  /** "auto", "all", "0" (CPU only) or a number of layers */
  gpuLayers: string;
  /** start llama-server when Prometheus opens */
  autoStart: boolean;
}

export const DEFAULT_LLAMACPP: LlamaCppSettings = {
  serverPath: "",
  modelsDir: "",
  modelPath: "",
  mmprojPath: "",
  port: 8080,
  ctxSize: 8192,
  gpuLayers: "auto",
  autoStart: false,
};

export interface LlamaProbe {
  state: "ok" | "loading" | "down";
  base_url: string;
  models: CloudModel[];
  ctx: number | null;
  vision: boolean;
  model_path: string | null;
  build: string | null;
  is_llamacpp: boolean;
  router: boolean;
  error: string | null;
}

export interface LlamaServerState {
  running: boolean;
  port: number | null;
  model_path: string | null;
  pid: number | null;
  exit_code: number | null;
  log: string[];
}

export interface GgufFile {
  path: string;
  name: string;
  size: number;
  mmproj: string | null;
}

/** What the app knows about llama.cpp right now. */
export type LlamaStatus = "off" | "checking" | "starting" | "loading" | "ok" | "down";

export const LLAMA_ID = "llamacpp";
export const LLAMA_NAME = "llama.cpp";
export const defaultLlamaUrl = (port = 8080) => `http://127.0.0.1:${port}/v1`;

/** The llama.cpp engine is the first provider of kind "llamacpp" (older versions could add it as a provider). */
export const llamaProvider = (providers: Provider[]) => providers.find((p) => p.kind === "llamacpp") ?? null;

/** Adds or updates the llama.cpp engine record with what the server reports. Every model it runs is offered. */
export function withLlamaModels(providers: Provider[], baseUrl: string, models: CloudModel[]): Provider[] {
  const cur = llamaProvider(providers);
  const next: Provider = { id: cur?.id ?? LLAMA_ID, kind: "llamacpp", name: LLAMA_NAME, baseUrl, models, enabled: models.map((m) => m.id) };
  if (!cur) return [next, ...providers];
  return providers.map((p) => (p.id === cur.id ? next : p));
}

/** True when the saved record already matches (so nothing needs saving). */
export function sameLlama(p: Provider | null, baseUrl: string, models: CloudModel[]) {
  if (!p) return false;
  return p.name === LLAMA_NAME && p.baseUrl === baseUrl && JSON.stringify(p.models) === JSON.stringify(models) && p.enabled.length === models.length;
}

/** Context sizes read best as 8K, 32K... */
export const fmtCtx = (n: number) => (n % 1024 === 0 ? `${n / 1024}K` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(n));

export const canStart = (c: LlamaCppSettings) => !!c.serverPath.trim() && !!c.modelPath.trim();

export const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;
export const modelStem = (p: string) => fileName(p).replace(/\.gguf$/i, "");

/** The command to type, for people who start llama-server themselves. */
export function startCommand(c: Pick<LlamaCppSettings, "modelPath" | "port" | "ctxSize" | "gpuLayers" | "mmprojPath">) {
  const q = (s: string) => (/\s/.test(s) ? `"${s}"` : s);
  const parts = ["llama-server", "-m", q(c.modelPath || "C:\\models\\your-model.gguf"), "--port", String(c.port || 8080)];
  if (c.ctxSize > 0) parts.push("-c", String(c.ctxSize));
  if (c.gpuLayers === "all") parts.push("-ngl", "999");
  else if (/^\d+$/.test(c.gpuLayers)) parts.push("-ngl", c.gpuLayers);
  if (c.mmprojPath) parts.push("--mmproj", q(c.mmprojPath));
  return parts.join(" ");
}

/** The last useful line of the server log, to explain why it stopped. */
export function lastError(log: string[]) {
  const bad = [...log].reverse().find((l) => /\b(error|failed|unable|cannot|out of memory|exception)\b.{3,}/i.test(l));
  return (bad ?? log[log.length - 1] ?? "").replace(/^[\w.]+:\s*/, "").slice(0, 240);
}

// ---- calls into Rust (src-tauri/src/llamacpp.rs) ----
export const llamaProbe = (baseUrl: string) => invoke<LlamaProbe>("llamacpp_probe", { baseUrl });
export const llamaDetect = () => invoke<LlamaProbe[]>("llamacpp_detect");
export const llamaListGguf = (dir: string) => invoke<GgufFile[]>("llamacpp_list_gguf", { dir });
export const llamaServerState = () => invoke<LlamaServerState>("llamacpp_server_state");
export const llamaStop = () => invoke<void>("llamacpp_stop");
export const llamaStart = (c: LlamaCppSettings) =>
  invoke<number>("llamacpp_start", {
    cfg: {
      server_path: c.serverPath,
      model_path: c.modelPath,
      mmproj_path: c.mmprojPath || null,
      port: Number(c.port) || 8080,
      ctx_size: Number(c.ctxSize) || 0,
      gpu_layers: c.gpuLayers || "auto",
    },
  });
