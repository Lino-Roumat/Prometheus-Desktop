import { useEffect, useRef } from "react";

const rgb = (c: string) => {
  const h = c.replace("#", "");
  const f = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16));
};
const mix = (a: string, b: string, t: number) => {
  const x = rgb(a), y = rgb(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
};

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
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
    const heights = Array.from({ length: COLS }, (_, i) => 2 + Math.round(2 * Math.abs(Math.sin(i * 1.3))));
    const draw = () => {
      // the four flame shades follow the accent colour (Clay terracotta by default)
      const ac = getComputedStyle(document.documentElement).getPropertyValue("--pm-ac").trim() || "#c6613f";
      const cols = [mix(ac, "#ffe2c4", 0.38), mix(ac, "#ffd2ad", 0.18), ac, mix(ac, "#000000", 0.3)];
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
