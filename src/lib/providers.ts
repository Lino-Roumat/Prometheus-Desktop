// Cloud (and other) model providers. The web part of the app only keeps a provider's name, address and chosen models.
// The API key is saved in the Windows credential store by the Rust side and can never be read back here.
import { Channel, invoke } from "@tauri-apps/api/core";
import type { ModelInfo } from "./types";
import type { NativeTool } from "./nativeTools";
import type { ChatMsg, StreamEvent } from "./ollama";

export type ProviderKind = "llamacpp" | "lmstudio" | "openrouter" | "openai" | "gemini" | "groq" | "mistral" | "custom";

export interface CloudModel {
  id: string;
  name: string;
  vision: boolean;
  thinking: boolean;
  reasoning_effort?: boolean;
  reasoning_levels?: string[] | null;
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
  /** "local" presets point at a server on this PC (private); "cloud" ones send chats over the internet */
  where: "local" | "cloud";
  /** a short line under the name in the chooser */
  tagline: string;
  /** step-by-step help shown when the connection fails */
  help?: string;
}

export const PRESETS: Preset[] = [
  {
    kind: "llamacpp",
    label: "llama.cpp",
    baseUrl: "http://127.0.0.1:8080/v1",
    blurb: "llama.cpp's llama-server running any GGUF model. Chats stay on this PC and no key is needed.",
    tagline: "llama-server · private",
    needsKey: false,
    where: "local",
    help: "Start the server first, for example: llama-server -m your-model.gguf --port 8080. Then press Connect.",
  },
  {
    kind: "lmstudio",
    label: "LM Studio",
    baseUrl: "http://127.0.0.1:1234/v1",
    blurb: "Use the models you downloaded in LM Studio. Turn on its Local Server (Developer tab) first.",
    tagline: "Local server on port 1234 · private",
    needsKey: false,
    where: "local",
    help: "In LM Studio open the Developer tab, load a model and switch the server on.",
  },
  { kind: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/keys", blurb: "One key for hundreds of models: Claude, GPT, Gemini, Llama, Qwen and more.", tagline: "Hundreds of models with one key", needsKey: true, where: "cloud" },
  { kind: "groq", label: "Groq", baseUrl: "https://api.groq.com/openai/v1", keyUrl: "https://console.groq.com/keys", blurb: "Very fast open models such as Qwen, Llama and gpt-oss.", tagline: "Fast open models in the cloud", needsKey: true, where: "cloud" },
  { kind: "openai", label: "OpenAI (ChatGPT)", baseUrl: "https://api.openai.com/v1", keyUrl: "https://platform.openai.com/api-keys", blurb: "GPT models. This needs an API key, which is separate from a ChatGPT subscription.", tagline: "GPT models", needsKey: true, where: "cloud" },
  { kind: "gemini", label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keyUrl: "https://aistudio.google.com/apikey", blurb: "Gemini models, with a free tier in Google AI Studio.", tagline: "Gemini models, free tier", needsKey: true, where: "cloud" },
  { kind: "mistral", label: "Mistral", baseUrl: "https://api.mistral.ai/v1", keyUrl: "https://console.mistral.ai/api-keys", blurb: "Mistral and Magistral models.", tagline: "Mistral and Magistral", needsKey: true, where: "cloud" },
  { kind: "custom", label: "Custom address", baseUrl: "http://localhost:8000/v1", blurb: "Any server that speaks the OpenAI API: vLLM, a server on another computer, or a service not listed here.", tagline: "Any OpenAI-compatible server", needsKey: false, where: "cloud" },
];

export const presetOf = (kind: ProviderKind) => PRESETS.find((p) => p.kind === kind) ?? PRESETS[PRESETS.length - 1];

/** "Llama.cpp" style names to show instead of a long .gguf file name. */
export const prettyModelId = (id: string) => id.replace(/\.gguf$/i, "").replace(/^.*[\\/]/, "");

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
let aliases = new Map<string, string>();
export const setModelAliases = (names?: Record<string, string>) => {
  aliases = new Map(Object.entries(names ?? {}));
};
export const modelAlias = (name: string) => aliases.get(name);
export const displayModel = (name: string | null | undefined) => {
  if (!name) return "";
  const alias = modelAlias(name);
  if (alias) return alias;
  const c = parseCloud(name);
  return c ? prettyModelId(c.modelId) : name;
};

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
        cloud: { providerId: p.id, providerName: p.name, kind: p.kind, local, modelId: id, label: prettyModelId(m.name), reasoningEffort: m.reasoning_effort, reasoningLevels: m.reasoning_levels },
      });
    }
  }
  return out;
}

/** Where a chat's words go, for the privacy notices. */
export type Privacy = { mode: "device"; engine?: string } | { mode: "lan"; address: string } | { mode: "cloud"; provider: string } | { mode: "local-server"; provider: string };

export function privacyOf(modelName: string | null | undefined, ollamaUrl: string): Privacy {
  const p = providerOf(modelName);
  // llama.cpp, LM Studio and other servers on this PC are as private as Ollama
  if (p) return isLocalUrl(p.baseUrl) ? { mode: "device", engine: p.name } : { mode: "cloud", provider: p.name };
  return isLocalUrl(ollamaUrl) ? { mode: "device", engine: "Ollama" } : { mode: "lan", address: ollamaUrl };
}

/** Picks a sensible few models to switch on the first time a provider is connected. */
export function suggestEnabled(kind: ProviderKind, models: CloudModel[]): string[] {
  if (models.length <= 8 || kind === "llamacpp" || kind === "lmstudio") return models.slice(0, 40).map((m) => m.id);
  const prefer: Record<string, RegExp[]> = {
    openrouter: [/^anthropic\/claude-(sonnet|opus)-[\d.]+$/, /^openai\/gpt-5(\.\d)?$/, /^openai\/gpt-4o$/, /^google\/gemini-2\.5-(pro|flash)$/, /^meta-llama\/llama-3\.3-70b-instruct$/, /^meta-llama\/llama-4-(scout|maverick)$/, /^meta-llama\/llama-3\.1-8b-instruct$/, /^deepseek\/deepseek-chat/],
    openai: [/^gpt-5(\.\d)?$/, /^gpt-4o$/, /^gpt-4o-mini$/, /^gpt-4\.1$/, /^o3$/, /^o4-mini$/],
    gemini: [/^gemini-2\.5-(pro|flash)$/, /^gemini-3/],
    groq: [/^llama-3\.3-70b-versatile$/, /^llama-3\.1-8b-instant$/, /^meta-llama\/llama-4-/, /^openai\/gpt-oss-/, /^qwen/],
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
  req: { requestId: string; model: string; messages: ChatMsg[]; temperature?: number; thinking?: string; tools?: NativeTool[] },
  onEvent: (e: StreamEvent) => void,
) {
  const c = parseCloud(req.model);
  const p = providerOf(req.model);
  if (!c || !p) return Promise.reject(new Error("That provider was removed. Pick another model."));
  const channel = new Channel<StreamEvent>();
  channel.onmessage = onEvent;
  return invoke<void>("provider_chat", {
    req: { request_id: req.requestId, provider_id: p.id, kind: p.kind, base_url: p.baseUrl, model: c.modelId, messages: req.messages, ...(req.tools?.length ? { tools: req.tools } : {}), temperature: req.temperature, ...(req.thinking ? { reasoning_effort: req.thinking } : {}) },
    onEvent: channel,
  });
}

export function providerGenerate(model: string, messages: ChatMsg[]) {
  const c = parseCloud(model);
  const p = providerOf(model);
  if (!c || !p) return Promise.reject(new Error("That provider was removed."));
  return invoke<string>("provider_generate", { providerId: p.id, kind: p.kind, baseUrl: p.baseUrl, model: c.modelId, messages });
}

// ---- model menu preferences (favourites and recently used), kept on this computer ----
const FAV_KEY = "pm.modelFavs";
const RECENT_KEY = "pm.modelRecent";
const readList = (k: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};
export const getFavs = () => readList(FAV_KEY);
export const getRecent = () => readList(RECENT_KEY);
export function toggleFav(name: string): string[] {
  const f = getFavs();
  const next = f.includes(name) ? f.filter((x) => x !== name) : [...f, name];
  localStorage.setItem(FAV_KEY, JSON.stringify(next));
  return next;
}
export function pushRecent(name: string): string[] {
  const next = [name, ...getRecent().filter((x) => x !== name)].slice(0, 6);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  return next;
}
