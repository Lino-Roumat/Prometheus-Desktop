import { useEffect, useRef } from "react";

const COLS = 26;
const ROWS = 5;
const CELL = 10;

/** The little pixel flame strip on the empty chat. Flickers unless the user prefers reduced motion. */
export function FlameBanner() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const heights = Array.from({ length: COLS }, (_, i) => 2 + Math.round(2 * Math.abs(Math.sin(i * 1.3))));
    const draw = () => {
      const dark = document.documentElement.classList.contains("dark");
      const cols = dark ? ["#f4a77d", "#e0805a", "#c9633d", "#8f3f26"] : ["#f2a572", "#e0805a", "#c6613f", "#8f3f26"];
      ctx.clearRect(0, 0, cv.width, cv.height);
      heights.forEach((h, i) => {
        for (let r = 0; r < h; r++) {
          ctx.fillStyle = cols[Math.min(3, Math.floor((r * 4) / ROWS))];
          ctx.fillRect(i * CELL, (ROWS - 1 - r) * CELL, CELL - 1, CELL - 1);
        }
      });
    };
    draw();
    if (still) return;
    const t = setInterval(() => {
      for (let i = 0; i < COLS; i++) {
        if (Math.random() < 0.45) heights[i] = Math.max(1, Math.min(ROWS, heights[i] + (Math.random() < 0.5 ? -1 : 1)));
      }
      draw();
    }, 210);
    return () => clearInterval(t);
  }, []);
  return <canvas ref={ref} width={COLS * CELL} height={ROWS * CELL} aria-hidden="true" style={{ imageRendering: "pixelated" }} className="my-1" />;
}
