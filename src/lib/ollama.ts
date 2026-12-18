import { Channel, invoke } from "@tauri-apps/api/core";
import type { NativeDelta, NativeTool } from "./nativeTools";
import type { ThinkingValue } from "./thinking";
import type { ModelInfo } from "./types";
import { parseCloud, providerChat, providerGenerate } from "./providers";

export type StreamEvent =
  | NativeDelta
  | { type: "token"; text: string }
  | { type: "thinking"; text: string }
  | {
      type: "done";
      promptTokens: number | null;
      outputTokens: number | null;
      evalDurationNs: number | null;
      promptEvalDurationNs: number | null;
      loadDurationNs: number | null;
      totalDurationNs: number | null;
    }
  | { type: "cancelled" }
  | { type: "error"; message: string };

export interface ChatMsg {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  images?: string[];
  tool_calls?: unknown[];
  tool_call_id?: string;
  tool_name?: string;
}

export const ollamaStatus = (baseUrl: string) =>
  invoke<{ ok: boolean; version: string | null; error: string | null }>("ollama_status", { baseUrl });

export const ollamaModels = (baseUrl: string) => invoke<ModelInfo[]>("ollama_models", { baseUrl });

export const ollamaCancel = (requestId: string) => invoke<void>("ollama_cancel", { requestId });

export const ollamaGenerate = (baseUrl: string, model: string, messages: ChatMsg[]) =>
  parseCloud(model) ? providerGenerate(model, messages) : invoke<string>("ollama_generate", { baseUrl, model, messages });

export function ollamaChat(
  req: { requestId: string; baseUrl: string; model: string; messages: ChatMsg[]; temperature?: number; numCtx?: number; thinking?: ThinkingValue; tools?: NativeTool[] },
  onEvent: (e: StreamEvent) => void,
) {
  // Cloud models go to the provider layer; everything else is Ollama.
  if (parseCloud(req.model)) return providerChat({ requestId: req.requestId, model: req.model, messages: req.messages, tools: req.tools, temperature: req.temperature, thinking: typeof req.thinking === "string" ? req.thinking : undefined }, onEvent);
  const channel = new Channel<StreamEvent>();
  channel.onmessage = onEvent;
  return invoke<void>("ollama_chat", {
    req: {
      request_id: req.requestId,
      base_url: req.baseUrl,
      model: req.model,
      messages: req.messages,
      ...(req.tools?.length ? { tools: req.tools } : {}),
      temperature: req.temperature,
      num_ctx: req.numCtx,
      ...(req.thinking !== undefined ? { think: req.thinking } : {}),
    },
    onEvent: channel,
  });
}

export function formatSize(bytes: number) {
  if (!bytes) return "";
  const gb = bytes / 1e9;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(bytes / 1e6).toFixed(0)} MB`;
}

export function formatTokens(n: number | null | undefined) {
  if (n == null) return "–";
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`;
  return String(n);
}

export function formatMs(ms: number | null | undefined) {
  if (ms == null) return "–";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
}

// ---- installing models ----
export type PullEvent =
  | { type: "progress"; status: string; total: number | null; completed: number | null }
  | { type: "done" }
  | { type: "cancelled" }
  | { type: "error"; message: string };

export function ollamaPull(req: { requestId: string; baseUrl: string; name: string }, onEvent: (e: PullEvent) => void) {
  const channel = new Channel<PullEvent>();
  channel.onmessage = onEvent;
  return invoke<void>("ollama_pull", {
    req: { request_id: req.requestId, base_url: req.baseUrl, name: req.name },
    onEvent: channel,
  });
}
export const ollamaDelete = (baseUrl: string, name: string) => invoke<void>("ollama_delete", { baseUrl, name });
export const systemRamGb = () => invoke<number | null>("system_ram_gb");

export const ollamaEmbed = (baseUrl: string, model: string, input: string[]) =>
  invoke<number[][]>("ollama_embed", { baseUrl, model, input });
