// Cloud (and other) model providers. The web part of the app only keeps a provider's name, address and chosen models.
// The API key is saved in the Windows credential store by the Rust side and can never be read back here.
import { Channel, invoke } from "@tauri-apps/api/core";
import type { ModelInfo } from "./types";
import type { ChatMsg, StreamEvent } from "./ollama";

export type ProviderKind = "openrouter" | "openai" | "gemini" | "groq" | "mistral" | "custom";

export interface CloudModel {
  id: string;
  name: string;
  vision: boolean;
  thinking: boolean;
  context_length: number | null;
}

export interface Provider {
  id: string;
  kind: ProviderKind;
  name: string;
  baseUrl: string;
  /** every model the provider offered the last time it was checked */
  models: CloudModel[];
  /** ids of the models shown in the message box menu */
  enabled: string[];
}

export interface Preset {
  kind: ProviderKind;
  label: string;
  baseUrl: string;
  keyUrl?: string;
  blurb: string;
  needsKey: boolean;
}

export const PRESETS: Preset[] = [
  { kind: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/keys", blurb: "One key for hundreds of models: Claude, GPT, Gemini, Llama and more.", needsKey: true },
  { kind: "openai", label: "OpenAI (ChatGPT)", baseUrl: "https://api.openai.com/v1", keyUrl: "https://platform.openai.com/api-keys", blurb: "GPT models. This needs an API key, which is separate from a ChatGPT subscription.", needsKey: true },
  { kind: "gemini", label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keyUrl: "https://aistudio.google.com/apikey", blurb: "Gemini models, with a free tier in Google AI Studio.", needsKey: true },
  { kind: "groq", label: "Groq", baseUrl: "https://api.groq.com/openai/v1", keyUrl: "https://console.groq.com/keys", blurb: "Very fast Llama, Qwen and other open models.", needsKey: true },
  { kind: "mistral", label: "Mistral", baseUrl: "https://api.mistral.ai/v1", keyUrl: "https://console.mistral.ai/api-keys", blurb: "Mistral and Magistral models.", needsKey: true },
  { kind: "custom", label: "Custom address", baseUrl: "http://localhost:1234/v1", blurb: "Any server that speaks the OpenAI API: LM Studio (port 1234), llama.cpp server (port 8080), vLLM and others.", needsKey: false },
];

export const presetOf = (kind: ProviderKind) => PRESETS.find((p) => p.kind === kind) ?? PRESETS[PRESETS.length - 1];

// ---- model names ----
// A cloud model is stored as "cloud::<providerId>::<modelId>" so it fits wherever an Ollama model name goes
// (chats, projects, defaults). Ollama names never contain "::".
export const cloudName = (providerId: string, modelId: string) => `cloud::${providerId}::${modelId}`;

export function parseCloud(name: string | null | undefined): { providerId: string; modelId: string } | null {
  if (!name || !name.startsWith("cloud::")) return null;
  const rest = name.slice(7);
  const i = rest.indexOf("::");
  if (i < 1) return null;
  return { providerId: rest.slice(0, i), modelId: rest.slice(i + 2) };
}

/** A model's name for lists: "gpt-4o · OpenAI" for cloud models, the plain name for Ollama ones. */
export const modelLabel = (m: ModelInfo) => (m.cloud ? `${m.cloud.label || m.cloud.modelId} · ${m.cloud.providerName}` : m.name);

/** The short name to show people. */
export const displayModel = (name: string | null | undefined) => (name ? parseCloud(name)?.modelId ?? name : "");

export function isLocalUrl(url: string) {
  try {
    const h = new URL(url).hostname.replace(/^\[|\]$/g, "");
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h.endsWith(".localhost");
  } catch {
    return false;
  }
}

let known: Provider[] = [];
/** Kept up to date by the app so chat calls can find a provider's address. */
export const setKnownProviders = (p: Provider[]) => {
  known = p;
};
export const providerOf = (name: string | null | undefined) => {
  const c = parseCloud(name);
  return c ? known.find((p) => p.id === c.providerId) ?? null : null;
};

/** The models to add to the message box menu. */
export function providerModelInfos(providers: Provider[]): ModelInfo[] {
  const out: ModelInfo[] = [];
  for (const p of providers) {
    const local = isLocalUrl(p.baseUrl);
    for (const id of p.enabled) {
      const m = p.models.find((x) => x.id === id);
      if (!m) continue;
      out.push({
        name: cloudName(p.id, id),
        size: 0,
        parameter_size: null,
        family: p.kind,
        quantization: null,
        capabilities: [...(m.vision ? ["vision"] : []), ...(m.thinking ? ["thinking"] : [])],
        context_length: m.context_length,
        cloud: { providerId: p.id, providerName: p.name, kind: p.kind, local, modelId: id, label: m.name },
      });
    }
  }
  return out;
}

/** Where a chat's words go, for the privacy notices. */
export type Privacy = { mode: "device" } | { mode: "lan"; address: string } | { mode: "cloud"; provider: string } | { mode: "local-server"; provider: string };

export function privacyOf(modelName: string | null | undefined, ollamaUrl: string): Privacy {
  const p = providerOf(modelName);
  if (p) return isLocalUrl(p.baseUrl) ? { mode: "local-server", provider: p.name } : { mode: "cloud", provider: p.name };
  return isLocalUrl(ollamaUrl) ? { mode: "device" } : { mode: "lan", address: ollamaUrl };
}

/** Picks a sensible few models to switch on the first time a provider is connected. */
export function suggestEnabled(kind: ProviderKind, models: CloudModel[]): string[] {
  if (models.length <= 8) return models.map((m) => m.id);
  const prefer: Record<string, RegExp[]> = {
    openrouter: [/^anthropic\/claude-(sonnet|opus)-[\d.]+$/, /^openai\/gpt-5(\.\d)?$/, /^openai\/gpt-4o$/, /^google\/gemini-2\.5-(pro|flash)$/, /^meta-llama\/llama-3\.3-70b-instruct$/, /^deepseek\/deepseek-chat/],
    openai: [/^gpt-5(\.\d)?$/, /^gpt-4o$/, /^gpt-4o-mini$/, /^gpt-4\.1$/, /^o3$/, /^o4-mini$/],
    gemini: [/^gemini-2\.5-(pro|flash)$/, /^gemini-3/],
    groq: [/^llama-3\.3-70b-versatile$/, /^llama-3\.1-8b-instant$/, /^openai\/gpt-oss-/, /^qwen/],
    mistral: [/^mistral-(large|medium|small)-latest$/, /^magistral-/, /^pixtral-large-latest$/],
  };
  const picked = new Set<string>();
  for (const re of prefer[kind] ?? []) for (const m of models) if (re.test(m.id) && picked.size < 8) picked.add(m.id);
  if (picked.size === 0) models.slice(0, 5).forEach((m) => picked.add(m.id));
  return [...picked];
}

// ---- calls into Rust ----
export const keySet = (providerId: string, key: string) => invoke<void>("provider_key_set", { providerId, key });
export const keyStatus = (providerId: string) => invoke<boolean>("provider_key_status", { providerId });
export const keyClear = (providerId: string) => invoke<void>("provider_key_clear", { providerId });
export const fetchModels = (kind: ProviderKind, baseUrl: string, providerId: string, apiKey?: string) =>
  invoke<CloudModel[]>("provider_models", { kind, baseUrl, providerId, apiKey: apiKey ?? null });

export function providerChat(
  req: { requestId: string; model: string; messages: ChatMsg[]; temperature?: number },
  onEvent: (e: StreamEvent) => void,
) {
  const c = parseCloud(req.model);
  const p = providerOf(req.model);
  if (!c || !p) return Promise.reject(new Error("That provider was removed. Pick another model."));
  const channel = new Channel<StreamEvent>();
  channel.onmessage = onEvent;
  return invoke<void>("provider_chat", {
    req: { request_id: req.requestId, provider_id: p.id, kind: p.kind, base_url: p.baseUrl, model: c.modelId, messages: req.messages, temperature: req.temperature },
    onEvent: channel,
  });
}

export function providerGenerate(model: string, messages: ChatMsg[]) {
  const c = parseCloud(model);
  const p = providerOf(model);
  if (!c || !p) return Promise.reject(new Error("That provider was removed."));
  return invoke<string>("provider_generate", { providerId: p.id, kind: p.kind, baseUrl: p.baseUrl, model: c.modelId, messages });
}
