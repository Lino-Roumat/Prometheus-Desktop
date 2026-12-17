/** The six Comet companions. Violet is the default. The seed colour stays the same in every theme;
 *  appearance.ts derives contrast-safe variants from it for text, focus and selection. */
export type CompanionId = "violet" | "ember" | "volt" | "frost" | "bloom" | "mono";

export const COMPANIONS: { id: CompanionId; name: string; seed: string; cue: string }[] = [
  { id: "violet", name: "Violet", seed: "#7355A8", cue: "A mischievous purple spirit with floating wisps" },
  { id: "ember", name: "Ember", seed: "#CE6B36", cue: "An orange flame with curled tips" },
  { id: "volt", name: "Volt", seed: "#FFE200", cue: "A yellow ring with two lightning sparks" },
  { id: "frost", name: "Frost", seed: "#467D9D", cue: "Flurry, a six-lobed pale blue snowflake" },
  { id: "bloom", name: "Bloom", seed: "#4D795F", cue: "A green seed spirit with two leaves" },
  { id: "mono", name: "Luna", seed: "#555555", cue: "A monochrome moon with a silver crescent" },
];

export const companionOf = (id: string | undefined) => COMPANIONS.find((c) => c.id === id) ?? COMPANIONS[0];
