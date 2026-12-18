export type MascotState = "idle" | "thinking" | "writing" | "speaking" | "coding" | "searching" | "memory" | "saving" | "error" | "sleeping" | "celebrate";

export const MASCOT_LABELS: Record<MascotState, string> = {
  idle: "Resting", thinking: "Thinking", writing: "Writing", speaking: "Reading aloud",
  coding: "Coding", searching: "Searching sources", memory: "Updating memory", saving: "Saving answer",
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
  const fences = content.match(/^[ 	]*`{3,}/gm) ?? [];
  return fences.length % 2 ? "coding" : "writing";
}
