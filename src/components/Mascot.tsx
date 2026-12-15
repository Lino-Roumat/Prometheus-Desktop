import { useEffect, useState } from "react";
import manifest from "../lib/mascot-manifest.json";

export type MascotState = "idle" | "thinking" | "speaking" | "coding" | "error" | "sleeping" | "celebrate";

type Anim = { frames: number; durations_ms: number[] };
const ANIMS = manifest.animations as Record<string, Anim>;

// Which of the designer's animations acts out each state.
const STRIP: Record<Exclude<MascotState, "error">, string> = {
  idle: "idle",
  thinking: "thinking",
  speaking: "talking",
  coding: "searching",
  sleeping: "sleeping",
  celebrate: "celebrate",
};

/** Prometheus' little flame (designer's pixel art, 24x24 frames). It acts out what the AI is doing. */
export function Mascot({ state = "idle", size = 32, className = "" }: { state?: MascotState; size?: number; className?: string }) {
  const name = state === "error" ? null : STRIP[state];
  const anim = name ? ANIMS[name] : null;
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    setFrame(0);
    if (!anim || anim.frames < 2) return;
    let i = 0;
    let t: ReturnType<typeof setTimeout>;
    const step = () => {
      t = setTimeout(() => {
        i = (i + 1) % anim.frames;
        setFrame(i);
        step();
      }, anim.durations_ms[i] ?? 200);
    };
    step();
    return () => clearTimeout(t);
  }, [name]);

  const frames = anim?.frames ?? 1;
  return (
    <span
      className={`mascot relative inline-block shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        imageRendering: "pixelated",
        backgroundImage: `url(/mascot/${name ? `mascot-${name}-strip` : "mascot-error"}.png)`,
        backgroundSize: `${frames * size}px ${size}px`,
        backgroundPosition: `${-frame * size}px 0`,
        backgroundRepeat: "no-repeat",
      }}
      aria-hidden
    />
  );
}
