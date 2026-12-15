import { Channel, invoke } from "@tauri-apps/api/core";
import type { ModelInfo } from "./types";

export type StreamEvent =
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
  role: "system" | "user" | "assistant";
  content: string;
}

export const ollamaStatus = (baseUrl: string) =>
  invoke<{ ok: boolean; version: string | null; error: string | null }>("ollama_status", { baseUrl });

export const ollamaModels = (baseUrl: string) => invoke<ModelInfo[]>("ollama_models", { baseUrl });

export const ollamaCancel = (requestId: string) => invoke<void>("ollama_cancel", { requestId });

export const ollamaGenerate = (baseUrl: string, model: string, messages: ChatMsg[]) =>
  invoke<string>("ollama_generate", { baseUrl, model, messages });

export function ollamaChat(
  req: { requestId: string; baseUrl: string; model: string; messages: ChatMsg[]; temperature?: number; numCtx?: number },
  onEvent: (e: StreamEvent) => void,
) {
  const channel = new Channel<StreamEvent>();
  channel.onmessage = onEvent;
  return invoke<void>("ollama_chat", {
    req: {
      request_id: req.requestId,
      base_url: req.baseUrl,
      model: req.model,
      messages: req.messages,
      temperature: req.temperature,
      num_ctx: req.numCtx,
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
