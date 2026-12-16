// Prometheus' UI sounds: tiny, soft "pixel" blips made on the fly with the Web Audio API.
// Nothing is a recording, so every sound is original. Switch them off in Settings > General > Sound effects.

export type SoundName = "send" | "done" | "error" | "toggleOn" | "toggleOff" | "notify" | "copy" | "delete" | "open";

let enabled = true;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let lastAt: Record<string, number> = {};

export function setSoundsEnabled(on: boolean) {
  enabled = on;
}

function audio(): { ctx: AudioContext; out: GainNode } | null {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.5;
      // a gentle low-pass keeps the square waves soft and "pixel", never harsh
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3200;
      lp.Q.value = 0.4;
      master.connect(lp).connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return { ctx, out: master! };
  } catch {
    return null;
  }
}

/** One note: a wave with a quick attack and a soft decay. */
function note(a: { ctx: AudioContext; out: GainNode }, freq: number, start: number, dur: number, opts: { type?: OscillatorType; vol?: number; slideTo?: number } = {}) {
  const { ctx: c, out } = a;
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = opts.type ?? "triangle";
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + dur);
  const v = opts.vol ?? 0.18;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(v, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(out);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

const SOUNDS: Record<SoundName, (a: { ctx: AudioContext; out: GainNode }) => void> = {
  // a quick rising double blip, like a spark leaving
  send: (a) => {
    note(a, 587.33, 0, 0.07, { type: "square", vol: 0.06 });
    note(a, 880, 0.055, 0.11, { type: "square", vol: 0.06 });
  },
  // a warm three-note chime when the answer is finished
  done: (a) => {
    note(a, 659.25, 0, 0.16, { vol: 0.16 });
    note(a, 783.99, 0.07, 0.16, { vol: 0.14 });
    note(a, 1046.5, 0.14, 0.32, { vol: 0.12 });
  },
  // two low, muffled notes going down
  error: (a) => {
    note(a, 311.13, 0, 0.14, { type: "square", vol: 0.07 });
    note(a, 233.08, 0.12, 0.24, { type: "square", vol: 0.07 });
  },
  toggleOn: (a) => note(a, 740, 0, 0.06, { type: "square", vol: 0.05, slideTo: 1100 }),
  toggleOff: (a) => note(a, 740, 0, 0.06, { type: "square", vol: 0.05, slideTo: 480 }),
  // a little bell for updates and things that finished in the background
  notify: (a) => {
    note(a, 987.77, 0, 0.18, { vol: 0.13 });
    note(a, 1318.5, 0.1, 0.36, { vol: 0.11 });
  },
  copy: (a) => note(a, 1200, 0, 0.045, { type: "square", vol: 0.04 }),
  delete: (a) => note(a, 300, 0, 0.12, { type: "triangle", vol: 0.16, slideTo: 140 }),
  open: (a) => note(a, 520, 0, 0.05, { type: "triangle", vol: 0.08, slideTo: 700 }),
};

/** Plays a sound if sounds are on. Rapid repeats of the same sound are skipped. */
export function play(name: SoundName) {
  if (!enabled) return;
  const now = performance.now();
  if (now - (lastAt[name] ?? 0) < 70) return;
  lastAt[name] = now;
  const a = audio();
  if (a) SOUNDS[name](a);
}

/** Plays a sound even when sounds are off (used by the preview button in Settings). */
export function preview(name: SoundName) {
  const a = audio();
  if (a) SOUNDS[name](a);
}

export function resetSoundThrottle() {
  lastAt = {};
}
