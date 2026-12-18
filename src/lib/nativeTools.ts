import type { ToolCall, ToolDefinition } from "./toolCore";
import type { ChatMsg } from "./ollama";

export type NativeTool = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };
export type NativeDelta = { type: "toolCalls"; format: "ollama" | "openai"; calls: unknown[] };
export type NativeCall = ToolCall & { id: string };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

// Some MCP servers expose names incompatible with OpenAI's function name rules.
// Keep those tools available via the text adapter instead of silently renaming them.
export function nativeDefinitions(definitions: ToolDefinition[]): NativeTool[] | undefined {
  if (!definitions.length || definitions.some(t => !t.schema || !/^[a-zA-Z0-9_-]{1,64}$/.test(t.name))) return undefined;
  return definitions.map(t => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema! } }));
}

/** Collect only the dedicated tool channel; never interpret reasoning as a request.
 * One complete call per round, bounded before execution. */
export class NativeCallBuffer {
  private name = "";
  private id = "";
  private args = "";
  private invalid = false;
  private format?: NativeDelta["format"];
  seen = false;
  push(event: NativeDelta) {
    if (!event.calls.length || this.invalid) return;
    if (this.format && this.format !== event.format) this.invalid = true;
    this.format = event.format;
    this.seen = true;
    if (event.calls.length !== 1) { this.invalid = true; return; }
    const c = event.calls[0];
    if (!record(c) || !record(c.function) || (c.index !== undefined && c.index !== 0) || (c.type !== undefined && c.type !== "function")) { this.invalid = true; return; }
    const f = c.function;
    if (event.format === "ollama") {
      if (this.name || typeof f.name !== "string" || !record(f.arguments)) { this.invalid = true; return; }
      this.name = f.name;
      this.args = JSON.stringify(f.arguments);
      this.id = "ollama";
    } else {
      if (typeof c.id === "string") this.id += c.id;
      if (typeof f.name === "string") this.name += f.name;
      if (typeof f.arguments === "string") this.args += f.arguments;
      else if (f.arguments !== undefined) this.invalid = true;
    }
    if (this.args.length > 2048 || this.name.length > 100 || this.id.length > 200) this.invalid = true;
  }
  finish(): NativeCall | null {
    if (this.invalid || !this.seen || !this.name || !this.id || !/^[a-zA-Z0-9_-]+$/.test(this.id)) return null;
    try {
      const args: unknown = JSON.parse(this.args);
      return record(args) ? { name: this.name, arguments: args, id: this.id } : null;
    } catch { return null; }
  }
}

export function nativeExchange(call: NativeCall, result: string, cloud: boolean): ChatMsg[] {
  return [
    { role: "assistant", content: "", tool_calls: [{ ...(cloud ? { id: call.id, type: "function" } : {}), function: { name: call.name, arguments: cloud ? JSON.stringify(call.arguments) : call.arguments } }] },
    { role: "tool", content: result, ...(cloud ? { tool_call_id: call.id } : { tool_name: call.name }) },
  ];
}

export function explicitSearch(text: string): string | null {
  const match = /^(?:please\s+|(?:can|could|would) you\s+)?(?:search (?:the )?(?:web|internet)(?: for)?|look up online|look online for|search online(?: for)?)\s+([\s\S]+)$/i.exec(text.trim());
  const query = match?.[1].replace(/\s+/g, " ").trim();
  return query && query.length <= 300 ? query : null;
}

export function nativeUnsupported(error: string) {
  return /(?:does not support|doesn't support|not supported|unsupported|unknown (?:field|parameter)|unrecognized|not compatible|not enabled|not available).{0,80}(?:tool|function.call)|(?:tool|function.call).{0,100}(?:does not support|doesn't support|not supported|unsupported|unknown|unrecognized|not compatible|not enabled|not available)/i.test(error);
}
