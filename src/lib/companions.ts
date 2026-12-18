/** The six Comet companions (reworked Dec 2026). Kit is the default. The seed colour stays the same in every
 *  theme; appearance.ts derives contrast-safe variants from it for text, focus and selection, and tints the
 *  Comet surfaces with it (each companion is its own theme). */
export type CompanionId = "kit" | "nova" | "tide" | "sprout" | "mochi" | "honey";

export const COMPANIONS: { id: CompanionId; name: string; seed: string; theme: string; cue: string }[] = [
  { id: "kit", name: "Kit", seed: "#D2652D", theme: "Ember", cue: "A little fox whose tail is a flame" },
  { id: "nova", name: "Nova", seed: "#7B5CC4", theme: "Twilight", cue: "A night owl with a star on its forehead" },
  { id: "tide", name: "Tide", seed: "#3B7DB8", theme: "Ocean", cue: "A baby whale that blows bubbles" },
  { id: "sprout", name: "Sprout", seed: "#4E8A57", theme: "Meadow", cue: "A frog with a seedling on its head" },
  { id: "mochi", name: "Mochi", seed: "#D45C8A", theme: "Blossom", cue: "A soft pink axolotl" },
  { id: "honey", name: "Honey", seed: "#E3B22F", theme: "Sunny", cue: "A round bumblebee" },
];

/** Companions from before the rework move to the closest new one. */
const LEGACY: Record<string, CompanionId> = { ember: "kit", violet: "nova", frost: "tide", bloom: "sprout", volt: "honey", mono: "kit" };

export const companionOf = (id: string | undefined) =>
  COMPANIONS.find((c) => c.id === id) ?? COMPANIONS.find((c) => c.id === LEGACY[id ?? ""]) ?? COMPANIONS[0];
