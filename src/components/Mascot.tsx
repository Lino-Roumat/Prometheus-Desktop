import { Companion, type CompanionMotion } from "./comet";

export type MascotState = "idle" | "thinking" | "speaking" | "coding" | "error" | "sleeping" | "celebrate";

// Comet: the companion only moves while the AI is working, never while you read.
const MOTION: Record<MascotState, CompanionMotion> = {
  idle: "none",
  sleeping: "none",
  thinking: "bob",
  speaking: "bob",
  coding: "bob",
  celebrate: "float",
  error: "shake",
};

/** The selected Comet companion, drawn small (beside answers, in banners). It acts out what the AI is doing. */
export function Mascot({ state = "idle", size = 32, className = "" }: { state?: MascotState; size?: number; className?: string }) {
  return (
    <span className={`mascot relative inline-flex shrink-0 items-center justify-center ${className}`} style={{ width: size, height: size }} data-state={state} aria-hidden>
      <Companion size={size} motion={MOTION[state]} />
    </span>
  );
}
