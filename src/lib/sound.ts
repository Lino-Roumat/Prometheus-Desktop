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

// ---------- Companion sounds ----------
// Each companion has its own voice (wave, pitch and a little trait), and each state has its own short motif.
// They play once when a state starts, never in a loop. Like the UI sounds, they are made on the fly.

type A = { ctx: AudioContext; out: GainNode };
type Voice = { wave: OscillatorType; base: number; vol: number; trait: (a: A, t: number, f: number) => void };

/** A short filtered noise puff: Kit's crackle, Tide's splash. */
function noise(a: A, start: number, dur: number, freq: number, vol: number) {
  const c = a.ctx;
  const t0 = c.currentTime + start;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const bp = c.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = freq;
  bp.Q.value = 1.2;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(bp).connect(g).connect(a.out);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

/** Honey's buzz: a note with a fast wobble. */
function buzz(a: A, freq: number, start: number, dur: number, vol: number) {
  const c = a.ctx;
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const lfo = c.createOscillator();
  const depth = c.createGain();
  const g = c.createGain();
  osc.type = "sawtooth";
  osc.frequency.value = freq;
  lfo.frequency.value = 38;
  depth.gain.value = freq * 0.03;
  lfo.connect(depth).connect(osc.frequency);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.out);
  osc.start(t0); lfo.start(t0);
  osc.stop(t0 + dur + 0.02); lfo.stop(t0 + dur + 0.02);
}

const VOICES: Record<string, Voice> = {
  // Kit: a warm triangle with a little fire crackle
  kit: { wave: "triangle", base: 660, vol: 0.13, trait: (a, t) => noise(a, t, 0.06, 2600, 0.05) },
  // Nova: a soft round "hoo" that slides down
  nova: { wave: "sine", base: 494, vol: 0.16, trait: (a, t, f) => note(a, f * 0.75, t, 0.22, { type: "sine", vol: 0.08, slideTo: f * 0.6 }) },
  // Tide: low and bubbly, a quick "bloop" up
  tide: { wave: "sine", base: 392, vol: 0.16, trait: (a, t, f) => note(a, f * 0.8, t, 0.09, { type: "sine", vol: 0.1, slideTo: f * 1.9 }) },
  // Sprout: a soft double "rib-bit"
  sprout: { wave: "square", base: 523, vol: 0.05, trait: (a, t, f) => { note(a, f * 0.5, t, 0.05, { type: "square", vol: 0.04 }); note(a, f * 0.56, t + 0.07, 0.06, { type: "square", vol: 0.04 }); } },
  // Mochi: high and squishy, slides up
  mochi: { wave: "sine", base: 880, vol: 0.13, trait: (a, t, f) => note(a, f, t, 0.12, { type: "sine", vol: 0.07, slideTo: f * 1.35 }) },
  // Honey: a tiny buzz
  honey: { wave: "triangle", base: 622, vol: 0.12, trait: (a, t, f) => buzz(a, f * 0.5, t, 0.16, 0.035) },
};

export type CompanionSound = "hello" | "loading" | "thinking" | "coding" | "running" | "searching" | "memory" | "saving" | "creating" | "celebrate" | "error" | "sleeping";

/** Each motif: note steps (semitones from the voice's base), spacing, length, and where the trait goes. */
const MOTIFS: Record<CompanionSound, { steps: number[]; gap: number; len: number; trait?: number; slide?: number }> = {
  hello: { steps: [0, 7], gap: 0.09, len: 0.14, trait: 0.2 },
  loading: { steps: [-5, 0, 4], gap: 0.16, len: 0.2 },
  thinking: { steps: [0, 2], gap: 0.18, len: 0.22 },
  coding: { steps: [12, 12, 7], gap: 0.06, len: 0.04 },
  running: { steps: [0, 4, 7, 12], gap: 0.05, len: 0.05, trait: 0.22 },
  searching: { steps: [0], gap: 0, len: 0.28, slide: 7 },
  memory: { steps: [0, 5], gap: 0.12, len: 0.22 },
  saving: { steps: [7, 0], gap: 0.08, len: 0.12 },
  creating: { steps: [7, 12, 16, 19], gap: 0.07, len: 0.12, trait: 0.32 },
  celebrate: { steps: [0, 4, 7], gap: 0.07, len: 0.18, trait: 0.24 },
  error: { steps: [-3, -8], gap: 0.13, len: 0.2 },
  sleeping: { steps: [0], gap: 0, len: 0.5, slide: -7 },
};

let companionSounds = true;
export function setCompanionSoundsEnabled(on: boolean) {
  companionSounds = on;
}

function companionMotif(a: A, id: string, sound: CompanionSound) {
  const v = VOICES[id] ?? VOICES.kit;
  const m = MOTIFS[sound];
  const hz = (st: number) => v.base * 2 ** (st / 12);
  m.steps.forEach((st, i) => note(a, hz(st), i * m.gap, m.len, { type: v.wave, vol: v.vol * (sound === "coding" ? 0.6 : 1), slideTo: m.slide ? hz(st + m.slide) : undefined }));
  if (m.trait !== undefined) v.trait(a, m.trait, v.base);
}

/** The companion's sound for a state, if sounds and companion sounds are on. */
export function playCompanion(id: string, sound: CompanionSound) {
  if (!enabled || !companionSounds) return;
  const now = performance.now();
  const key = "companion:" + sound;
  if (now - (lastAt[key] ?? 0) < 400) return;
  lastAt[key] = now;
  const a = audio();
  if (a) companionMotif(a, id, sound);
}

/** Plays a companion sound even when sounds are off (Settings previews). */
export function previewCompanion(id: string, sound: CompanionSound) {
  const a = audio();
  if (a) companionMotif(a, id, sound);
}
