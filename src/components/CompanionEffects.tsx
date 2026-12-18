import type { MascotState } from "../lib/mascotMotion";

/** Gentle visual cues use the current theme and remain readable as still illustrations. */
export function CompanionEffects({ state }: { state?: MascotState }) {
  if (!state || state === "idle") return null;
  const badge = (x: number, y: number, glyph: React.ReactNode, cls = "") => (
    <g transform={`translate(${x} ${y})`}>
      <g className={`companion-cue ${cls}`}>
        <rect x="-16" y="-16" width="32" height="32" rx="10" className="companion-cue-surface"/>
        {glyph}
      </g>
    </g>
  );
  const spark = (x: number,y: number,r: number, cls: string) => <g transform={`translate(${x} ${y})`}><path className={cls} d={`M0 ${-r}Q1 -1 ${r} 0Q1 1 0 ${r}Q-1 1 ${-r} 0Q-1 -1 0 ${-r}Z`} fill="currentColor"/></g>;
  return <g className="companion-effects" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {state === "loading" && badge(125,74,<><circle r="8" opacity=".25"/><g className="load-arc"><path d="M0-8a8 8 0 0 1 8 8"/></g></>)}
    {state === "running" && badge(125,74,<g className="run-glyph"><path d="M-9-6 -3 0 -9 6"/><path className="run-caret" d="M0 7H9"/></g>)}
    {state === "creating" && <g stroke="none"><g className="create-orbit">{spark(26,22,5,"create-spark")}{spark(122,26,6,"create-spark")}{spark(120,86,4.5,"create-spark")}</g><g transform="translate(130 58)">{spark(0,0,9,"create-star")}</g></g>}
    {state === "thinking" && <g className="think-dots" fill="currentColor" stroke="none"><circle cx="116" cy="13" r="3.8"/><circle cx="129" cy="9" r="4.3"/><circle cx="141" cy="14" r="3.8"/></g>}
    {state === "writing" && badge(125,75,<><path className="write-line" d="M-10 9H9"/><g className="write-pen"><path d="M-8 4 5-9 10-4-3 9-9 10Z" fill="var(--pm-el)"/><path d="m3-7 5 5"/></g></>)}
    {state === "speaking" && <g transform="translate(126 53)"><g className="speech-waves"><path d="M-6-7Q2 0-6 7"/><path d="M0-12Q13 0 0 12"/><path d="M6-17Q23 0 6 17"/></g></g>}
    {state === "coding" && badge(124,76,<g className="code-glyph"><path d="m-4-6-6 6 6 6M4-6l6 6-6 6M2-9-2 9"/></g>)}
    {state === "searching" && badge(125,71,<g className="search-lens"><circle cx="-2" cy="-2" r="7"/><path d="m3 3 7 7"/><path d="M-5-3v-1" opacity=".5"/></g>,"search-cue")}
    {state === "memory" && badge(124,74,<g className="memory-glyph"><path d="M-8-10H8V11L0 6-8 11Z" fill="var(--pm-el)"/><path className="memory-check" d="m-4-1 3 3 6-6"/></g>,"memory-cue")}
    {state === "saving" && badge(125,75,<g className="save-glyph"><path d="M-10-9H6l4 4V10H-10Z"/><path d="M-5-9v5h9v-5M-5 5h10"/></g>)}
    {state === "sleeping" && <g className="sleep-z"><path d="M116 21h10l-10 10h10M133 8h9l-9 9h9"/></g>}
    {state === "error" && badge(125,75,<g stroke="var(--pm-warn)"><path d="M0-9V2"/><circle cx="0" cy="9" r="1" fill="var(--pm-warn)"/></g>)}
    {state === "celebrate" && <g stroke="none">{spark(24,18,8,"celebrate-spark")}{spark(125,13,9,"celebrate-spark")}{spark(137,58,5,"celebrate-spark")}</g>}
  </g>;
}
