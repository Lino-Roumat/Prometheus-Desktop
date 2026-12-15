/** A short list of popular models for the "Get models" window. Sizes are approximate download sizes. */
export interface CatalogModel {
  name: string; // what Ollama calls it, e.g. "gemma3:4b"
  label: string;
  gb: number;
  blurb: string;
  caps: ("vision" | "thinking" | "tools")[];
}

export const CATALOG: CatalogModel[] = [
  { name: "llama3.2:3b", label: "Llama 3.2 (3B)", gb: 2.0, blurb: "Small and quick. Good everyday helper on any PC.", caps: ["tools"] },
  { name: "gemma3:4b", label: "Gemma 3 (4B)", gb: 3.3, blurb: "Friendly, well-rounded, and it can look at pictures.", caps: ["vision"] },
  { name: "qwen3:4b", label: "Qwen 3 (4B)", gb: 2.6, blurb: "Compact thinker: reasons step by step before answering.", caps: ["thinking", "tools"] },
  { name: "phi4-mini", label: "Phi 4 mini (3.8B)", gb: 2.5, blurb: "Strong at logic and maths for its size.", caps: ["tools"] },
  { name: "llama3.1:8b", label: "Llama 3.1 (8B)", gb: 4.9, blurb: "Reliable all-rounder with long memory.", caps: ["tools"] },
  { name: "qwen3:8b", label: "Qwen 3 (8B)", gb: 5.2, blurb: "Smart reasoning and good in many languages.", caps: ["thinking", "tools"] },
  { name: "deepseek-r1:8b", label: "DeepSeek R1 (8B)", gb: 5.2, blurb: "Shows its reasoning; good for puzzles and maths.", caps: ["thinking"] },
  { name: "qwen2.5vl:7b", label: "Qwen 2.5 VL (7B)", gb: 6.0, blurb: "Reads screenshots, documents and photos well.", caps: ["vision"] },
  { name: "llava:7b", label: "LLaVA (7B)", gb: 4.7, blurb: "Classic model for describing pictures.", caps: ["vision"] },
  { name: "qwen2.5-coder:7b", label: "Qwen 2.5 Coder (7B)", gb: 4.7, blurb: "Writes and explains code.", caps: ["tools"] },
  { name: "gemma3:12b", label: "Gemma 3 (12B)", gb: 8.1, blurb: "Noticeably smarter than the 4B, still sees pictures.", caps: ["vision"] },
  { name: "qwen3:14b", label: "Qwen 3 (14B)", gb: 9.3, blurb: "Strong reasoning for a mid-range gaming PC.", caps: ["thinking", "tools"] },
  { name: "gpt-oss:20b", label: "gpt-oss (20B)", gb: 14, blurb: "Open model from OpenAI; needs a lot of memory.", caps: ["thinking", "tools"] },
  { name: "gemma3:27b", label: "Gemma 3 (27B)", gb: 17, blurb: "Top quality here; only for powerful PCs.", caps: ["vision"] },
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
