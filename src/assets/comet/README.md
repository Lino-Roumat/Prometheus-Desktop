# Comet artwork

Shared drawings for the Comet design (from Lino's design handoff, December 2026).
Every screen uses these files through `src/components/comet.tsx`; do not redraw them per screen.

- `orbit.svg`: the Orbit logo (inherits `currentColor`).
- `kit.svg` (fox), `nova.svg` (owl), `tide.svg` (whale), `sprout.svg` (frog), `mochi.svg` (axolotl), `honey.svg` (bee): the six companions, reworked Dec 2026 on a shared 150x100 canvas. Every id starting with `fill` is made unique when drawn inline. Keep the `companion-eye`, `companion-smile` and `companion-mouth` hooks: the motion CSS uses them.
- `<companion>-sky.svg`: the New chat landscape for each companion (a mask filled with the accent).
- `projects.svg`, `send.svg`, `clip.svg`, `collapse.svg`, `expand.svg`: control icons (inherit `currentColor`).
