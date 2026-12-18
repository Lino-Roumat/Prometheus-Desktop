import { Companion, type CompanionMotion } from "./comet";
import { MASCOT_LABELS, type MascotState } from "../lib/mascotMotion";
export type { MascotState } from "../lib/mascotMotion";

export function Mascot({ state = "idle", size = 32, className = "" }: { state?: MascotState; size?: number; className?: string }) {
  const motion: CompanionMotion = "none";
  return (
    <span className={`mascot relative inline-flex shrink-0 items-center justify-center ${className}`} style={{ width: size, height: size }} data-state={state} title={state !== "idle" ? MASCOT_LABELS[state] : undefined} aria-hidden>
      <Companion size={size} motion={motion} activity={state} />
    </span>
  );
}
