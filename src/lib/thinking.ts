import type { ModelInfo } from "./types";

export type ThinkingValue = boolean | string;
export type ThinkingOption = { id: string; label: string; wire?: ThinkingValue };
const AUTO: ThinkingOption = { id: "auto", label: "Auto" };
const LEVELS = ["low", "medium", "high"];
const option = (wire: ThinkingValue): ThinkingOption => typeof wire === "boolean"
  ? { id: wire ? "on" : "off", label: wire ? "On" : "Off", wire }
  : { id: "level:" + wire, label: wire === "none" ? "Off" : wire.charAt(0).toUpperCase() + wire.slice(1), wire };

export function thinkingOptions(model?: ModelInfo): ThinkingOption[] {
  if (!model) return [];
  let values: ThinkingValue[] = [];
  if (model.cloud) {
    if (Array.isArray(model.cloud.reasoningLevels)) values = model.cloud.reasoningLevels;
    else if (model.cloud.reasoningEffort === true) values = LEVELS;
    // OpenAI's model list does not publish reasoning controls. Restrict fallback to known reasoning families.
    else if (model.cloud.kind === "openai" && /^(o[134](?:[-.]|$)|gpt-5(?:[-.]|$))/i.test(model.cloud.modelId)
      && !/(?:chat|pro|preview|codex|search|audio|realtime|image|o1-mini)/i.test(model.cloud.modelId)) values = LEVELS;
  } else if (Array.isArray(model.thinking_values)) {
    values = model.thinking_values.filter(v => typeof v === "boolean" || (typeof v === "string" && v.length > 0));
    // A single false value explicitly advertises no thinking support.
    if (values.length === 1 && values[0] === false) return [];
  } else if (model.capabilities.includes("thinking")) {
    // Older Ollama versions report only capabilities, not the available thinking levels.
    values = /(?:^|\/)gpt-oss(?::|[-]|$)/i.test(model.name) ? LEVELS : [false, true];
  }
  return values.length ? [AUTO, ...Array.from(new Map(values.map(v => [option(v).id, option(v)])).values())] : [];
}

export function resolveThinking(model?: ModelInfo, preference?: string): ThinkingValue | undefined {
  return thinkingOptions(model).find(o => o.id === preference)?.wire;
}

/** The cheapest thinking setting a model offers (off, else low), for small background jobs such as memory notes. */
export function quickThinking(model?: ModelInfo): ThinkingValue | undefined {
  const opts = thinkingOptions(model);
  return (opts.find((o) => o.id === "off" || o.id === "level:none") ?? opts.find((o) => o.id === "level:low"))?.wire;
}
