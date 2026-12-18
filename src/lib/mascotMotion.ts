export type MascotState = "idle" | "loading" | "thinking" | "writing" | "speaking" | "coding" | "running" | "searching" | "memory" | "saving" | "creating" | "error" | "sleeping" | "celebrate";

export const MASCOT_LABELS: Record<MascotState, string> = {
  idle: "Resting", loading: "Loading the model", thinking: "Thinking", writing: "Writing", speaking: "Reading aloud",
  coding: "Writing code", running: "Running code", searching: "Searching sources", memory: "Updating memory", saving: "Saving answer",
  creating: "Creating",
  error: "Something went wrong", sleeping: "Resting", celebrate: "Celebrating",
};

/** Resolve the activity of one message. No content heuristics except an open Markdown code fence. */
export function messageMascotState({ failed, stopped, speaking, streaming, content, activity }: {
  failed: boolean; stopped: boolean; speaking: boolean; streaming: boolean; content: string; activity?: MascotState;
}): MascotState {
  if (failed && !stopped) return "error";
  if (speaking) return "speaking";
  if (stopped) return "idle";
  if (!streaming) return "idle";
  if (activity) return activity;
  if (!content) return "thinking";
  // A complete fence closes the coding mode. Inline backticks do not affect it.
  const fences = content.match(/^[ \t]*`{3,}.*$/gm) ?? [];
  if (!(fences.length % 2)) return "writing";
  // The open fence says what is being made: a creation, or code.
  return /^[ \t]*`{3,}\s*creation\s*$/i.test(fences[fences.length - 1]) ? "creating" : "coding";
}
