/** A short list of popular models for the "Get models" window (Ollama). Sizes are approximate download sizes.
 * No family is promoted: the list goes from small to large so people can see what fits their PC. */
export interface CatalogModel {
  name: string; // what Ollama calls it, e.g. "gemma3:4b"
  label: string;
  gb: number;
  blurb: string;
  caps: ("vision" | "thinking" | "tools")[];
}

const M = (name: string, label: string, gb: number, blurb: string, caps: CatalogModel["caps"]): CatalogModel => ({ name, label, gb, blurb, caps });

export const CATALOG: CatalogModel[] = [
  M("llama3.2:1b", "Llama 3.2 (1B)", 1.3, "Tiny and instant. Runs on almost any PC.", ["tools"]),
  M("llama3.2:3b", "Llama 3.2 (3B)", 2.0, "Small and quick everyday helper.", ["tools"]),
  M("phi4-mini", "Phi 4 mini (3.8B)", 2.5, "Strong at logic and maths for its size.", ["tools"]),
  M("qwen3:4b", "Qwen 3 (4B)", 2.6, "Compact thinker: reasons step by step before answering.", ["thinking", "tools"]),
  M("gemma3:4b", "Gemma 3 (4B)", 3.3, "Friendly, well-rounded, and it can look at pictures.", ["vision"]),
  M("llava:7b", "LLaVA (7B)", 4.7, "Classic model for describing pictures.", ["vision"]),
  M("qwen2.5-coder:7b", "Qwen 2.5 Coder (7B)", 4.7, "Writes and explains code.", ["tools"]),
  M("llama3.1:8b", "Llama 3.1 (8B)", 4.9, "Reliable all-rounder with long memory.", ["tools"]),
  M("qwen3:8b", "Qwen 3 (8B)", 5.2, "Smart reasoning and good in many languages.", ["thinking", "tools"]),
  M("deepseek-r1:8b", "DeepSeek R1 (8B)", 5.2, "Shows its reasoning; good for puzzles and maths.", ["thinking"]),
  M("qwen2.5vl:7b", "Qwen 2.5 VL (7B)", 6.0, "Reads screenshots, documents and photos well.", ["vision"]),
  M("llama3.2-vision:11b", "Llama 3.2 Vision (11B)", 7.8, "Looks at pictures, screenshots and charts.", ["vision"]),
  M("gemma3:12b", "Gemma 3 (12B)", 8.1, "Noticeably smarter than the 4B, still sees pictures.", ["vision"]),
  M("qwen3:14b", "Qwen 3 (14B)", 9.3, "Strong reasoning for a mid-range gaming PC.", ["thinking", "tools"]),
  M("gpt-oss:20b", "gpt-oss (20B)", 14, "Open model from OpenAI; needs a lot of memory.", ["thinking", "tools"]),
  M("gemma3:27b", "Gemma 3 (27B)", 17, "High quality; only for powerful PCs.", ["vision"]),
  M("llama3.3:70b", "Llama 3.3 (70B)", 43, "Near top quality, but needs 48 GB of memory or more.", ["tools"]),
];

export type Fit = "good" | "slow" | "toobig" | "unknown";

/** Rough guide: the model needs about its file size plus some working memory. */
export function fitFor(gb: number, ramGb: number | null): Fit {
  if (ramGb == null) return "unknown";
  const need = gb * 1.3 + 1;
  if (need <= ramGb * 0.7) return "good";
  if (need <= ramGb) return "slow";
  return "toobig";
}

export const FIT_LABEL: Record<Fit, string> = {
  good: "Runs well on your PC",
  slow: "Will be slow on your PC",
  toobig: "Too big for your PC",
  unknown: "",
};
