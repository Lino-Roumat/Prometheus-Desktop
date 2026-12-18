import { useState } from "react";
import { Companion } from "./comet";
import { companionOf, type CompanionId } from "../lib/companions";
import { playCompanion, type CompanionSound } from "../lib/sound";
import { MASCOT_LABELS, type MascotState } from "../lib/mascotMotion";

const states: [MascotState, string][] = [
  ["idle", "Idle"], ["loading", "Loading model"], ["thinking", "Thinking"], ["writing", "Writing"], ["speaking", "Speaking"],
  ["coding", "Writing code"], ["running", "Running code"], ["searching", "Searching"], ["memory", "Memory"], ["saving", "Saving"], ["creating", "Creating"],
  ["sleeping", "Sleeping"], ["celebrate", "Success"], ["error", "Error"],
];

/** What each preview button sounds like (with sound on); writing and speaking stay quiet. */
const SOUND_OF: Partial<Record<MascotState, CompanionSound>> = { idle: "hello", loading: "loading", thinking: "thinking", coding: "coding", running: "running", searching: "searching", memory: "memory", saving: "saving", creating: "creating", sleeping: "sleeping", celebrate: "celebrate", error: "error" };

export function CompanionMotionPreview({ id }: { id?: CompanionId }) {
  const [state, setState] = useState<MascotState>("thinking");
  const [replay, setReplay] = useState(0);
  return (
    <div className="my-3 rounded-ctl border border-line bg-el p-4" data-testid="motion-preview">
      <div className="mb-3 text-[14px] font-semibold">Animation preview</div>
      <div className="flex flex-wrap items-center gap-5">
        <div className="flex min-h-[130px] w-[170px] shrink-0 flex-col items-center justify-center rounded-ctl bg-bg">
          <Companion key={id + ":" + replay} id={id} size={142} activity={state} motion={state === "idle" ? "float" : "none"} />
          <span className="mt-1 text-[12px] text-mu" aria-live="polite">{MASCOT_LABELS[state]}</span>
        </div>
        <div role="group" aria-label="Preview companion activity" className="grid min-w-[170px] flex-1 grid-cols-2 gap-1.5 sm:grid-cols-3">
          {states.map(([value, name]) => <button key={value} type="button" aria-pressed={state === value} onClick={() => { setState(value); setReplay(n => n + 1); const snd = SOUND_OF[value]; if (snd) playCompanion(companionOf(id).id, snd); }} className={`rounded-ctl px-2 py-2 text-left text-[12px] font-medium transition-colors ${state === value ? "bg-acs text-ac" : "text-mu hover:bg-hover hover:text-tx"}`}>{name}</button>)}
        </div>
      </div>
    </div>
  );
}
