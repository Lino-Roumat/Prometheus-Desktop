import { Lightbulb } from "lucide-react";

export type MascotState = "idle" | "thinking" | "speaking" | "coding" | "error";

// Our own 16x16 pixel flame. R/O/Y/P/D are colours, E marks the eyes.
const GRID = [
  "................",
  ".......RR.......",
  ".......RR.......",
  "..R...RRRR...R..",
  "..R..RROORR..R..",
  "..RRRROOOORRRR..",
  "..RROOOOOOOORR..",
  ".RROOOOOOOOOORR.",
  ".ROOOOOOOOOOOOR.",
  ".ROOEOOOOOOEOOR.",
  ".ROOEOOOOOOEOOR.",
  ".ROPOOYYYYOOPOR.",
  ".RROOYYYYYYOORR.",
  "..RROOYYYYOORR..",
  "...RROOOOOORR...",
  "....DD....DD....",
];
const COLORS: Record<string, string> = {
  R: "#de4a26",
  O: "#f78028",
  Y: "#ffce5c",
  P: "#ff968c",
  D: "#aa341a",
  E: "#2a1810",
};

type Run = { x: number; y: number; w: number; c: string };
function runs(filter: (x: number, y: number, ch: string) => boolean, mapChar?: (ch: string) => string): Run[] {
  const out: Run[] = [];
  GRID.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === "." || !filter(x, y, ch)) {
        x++;
        continue;
      }
      const c = mapChar ? mapChar(ch) : ch;
      let w = 1;
      while (x + w < row.length && row[x + w] !== "." && filter(x + w, y, row[x + w]) && (mapChar ? mapChar(row[x + w]) : row[x + w]) === c) w++;
      out.push({ x, y, w, c });
      x += w;
    }
  });
  return out;
}

const isEye = (_x: number, _y: number, ch: string) => ch === "E";
// Eyes are painted over a body colour, so the body underneath is orange there.
const FLAME_ROWS = 5;
const flame = runs((_x, y, ch) => y < FLAME_ROWS && ch !== "E", (ch) => ch);
const bodyPieces = runs((_x, y, ch) => y >= FLAME_ROWS && ch !== "D", (ch) => (ch === "E" ? "O" : ch));
const feet = runs((_x, _y, ch) => ch === "D");
const eyes = runs(isEye);

const R = ({ r }: { r: Run }) => <rect x={r.x} y={r.y} width={r.w} height={1.02} fill={COLORS[r.c]} />;

/** Prometheus' little flame. It acts out what the AI is doing. */
export function Mascot({ state = "idle", size = 32, className = "" }: { state?: MascotState; size?: number; className?: string }) {
  return (
    <span className={`relative inline-block shrink-0 ${className}`} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 16 16" width={size} height={size} shapeRendering="crispEdges" className={`mascot mascot-${state} overflow-visible`}>
        <g className="mascot-shadow">
          <ellipse cx="8" cy="16.2" rx="4" ry="0.6" fill="#000" opacity="0.25" />
        </g>
        <g className="mascot-bob">
          <g className="mascot-flame">
            {flame.map((r, i) => (
              <R key={i} r={r} />
            ))}
          </g>
          {bodyPieces.map((r, i) => (
            <R key={i} r={r} />
          ))}
          <g className="mascot-eyes">
            {eyes.map((r, i) => (
              <R key={i} r={r} />
            ))}
          </g>
          <g className="mascot-mouth">
            <rect x="7" y="11" width="2" height="1" fill={COLORS.E} />
          </g>
          <g className="mascot-feet">
            {feet.map((r, i) => (
              <R key={i} r={r} />
            ))}
          </g>
        </g>
      </svg>
      {state === "thinking" && (
        <span className="mascot-bulb absolute -right-3 -top-3 text-yellow-400">
          <Lightbulb size={15} fill="currentColor" fillOpacity={0.35} />
        </span>
      )}
      {state === "speaking" && (
        <span className="absolute -right-4 -top-3 flex gap-[2px] rounded-full rounded-bl-none bg-zinc-200 px-1.5 py-[4px] dark:bg-zinc-700">
          <i className="mascot-dot" />
          <i className="mascot-dot" style={{ animationDelay: "0.15s" }} />
          <i className="mascot-dot" style={{ animationDelay: "0.3s" }} />
        </span>
      )}
      {state === "coding" && (
        <span className="mascot-code absolute -right-4 -top-2 rounded-md bg-zinc-200 px-1 font-mono text-[9px] leading-4 text-ember-500 dark:bg-zinc-700 dark:text-ember-300">
          {"</>"}
        </span>
      )}
    </span>
  );
}
