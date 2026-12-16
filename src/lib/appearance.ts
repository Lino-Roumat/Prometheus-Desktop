import type { Settings } from "./types";
import themeData from "./themes.json";

export interface ThemeDef {
  id: string;
  name: string;
  mode: "dark" | "light";
  description: string;
  fonts: { ui: string; body: string; heading: string; display?: string; mono: string };
  shape: Record<string, string>;
  colors: Record<string, string>;
}

/** A theme "family" is one look (e.g. Blockland) with a hand-made dark and light version. */
export interface ThemeFamily {
  id: string;
  name: string;
  description: string;
  dark: ThemeDef;
  light: ThemeDef;
}

const ALL = themeData.themes as ThemeDef[];
const LEGACY = themeData.legacy_ids as Record<string, string>;
export const THEME_FAMILIES: ThemeFamily[] = (themeData.families as { id: string; name: string; description: string; dark: string; light: string }[]).map((f) => ({
  id: f.id,
  name: f.name,
  description: f.description,
  dark: ALL.find((t) => t.id === f.dark)!,
  light: ALL.find((t) => t.id === f.light)!,
}));
export const THEMES = THEME_FAMILIES;
export type ColorMode = "system" | "light" | "dark";

export function systemIsDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Turns an old saved theme id (like "daylight") into a family id. */
export function familyId(id: string): string {
  const v = LEGACY[id] ?? id;
  const fam = THEME_FAMILIES.find((f) => f.id === id || f.dark.id === v || f.light.id === v);
  return fam?.id ?? "ember";
}

export function resolveTheme(id: string, mode: ColorMode = "dark"): ThemeDef {
  const fam = THEME_FAMILIES.find((f) => f.id === familyId(id)) ?? THEME_FAMILIES[0];
  const dark = mode === "system" ? systemIsDark() : mode === "dark";
  return dark ? fam.dark : fam.light;
}

export const ACCENTS: Record<Exclude<Settings["accent"], "theme">, Record<number, string>> = {
  ember: { 50: "#fff6ed", 100: "#ffe9d4", 200: "#ffcfa8", 300: "#ffad70", 400: "#fb8a3c", 500: "#ea6a1f", 600: "#c25118", 700: "#9a3e17" },
  sky: { 50: "#f0f9ff", 100: "#e0f2fe", 200: "#bae6fd", 300: "#7dd3fc", 400: "#38bdf8", 500: "#0ea5e9", 600: "#0284c7", 700: "#0369a1" },
  emerald: { 50: "#ecfdf5", 100: "#d1fae5", 200: "#a7f3d0", 300: "#6ee7b7", 400: "#34d399", 500: "#10b981", 600: "#059669", 700: "#047857" },
  violet: { 50: "#f5f3ff", 100: "#ede9fe", 200: "#ddd6fe", 300: "#c4b5fd", 400: "#a78bfa", 500: "#8b5cf6", 600: "#7c3aed", 700: "#6d28d9" },
  rose: { 50: "#fff1f2", 100: "#ffe4e6", 200: "#fecdd3", 300: "#fda4af", 400: "#fb7185", 500: "#f43f5e", 600: "#e11d48", 700: "#be123c" },
};

export const FONTS: Record<string, { label: string; css: string; pixel?: boolean }> = {
  system: { label: "Default", css: '"Segoe UI Variable", "Segoe UI", system-ui, -apple-system, sans-serif' },
  serif: { label: "Serif", css: 'Georgia, "Times New Roman", serif' },
  rounded: { label: "Rounded", css: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif' },
  mono: { label: "Mono", css: '"Cascadia Code", Consolas, "Courier New", monospace' },
  silkscreen: { label: "Pixel: Silkscreen", css: '"Silkscreen", monospace', pixel: true },
  pressstart: { label: "Pixel: Press Start", css: '"Press Start 2P", monospace', pixel: true },
  vt323: { label: "Pixel: VT323", css: '"VT323", monospace', pixel: true },
};
const fontCss = (choice: string | undefined, themeCss: string) =>
  !choice || choice === "theme" || !FONTS[choice] ? themeCss : FONTS[choice].css;

export const APP_ICONS: { id: string; label: string; dark?: boolean }[] = [
  { id: "mascot-ember-dark", label: "Mascot, dark" },
  { id: "mascot-clear", label: "Mascot, no background", dark: true },
  { id: "mascot-cream", label: "Mascot, cream" },
  { id: "mascot-midnight", label: "Mascot, midnight" },
  { id: "mascot-teal", label: "Mascot, teal" },
  { id: "flame-only", label: "Flame only" },
  { id: "mono-white", label: "White silhouette", dark: true },
  { id: "mono-ember-tile", label: "Orange tile" },
];

export const CHAT_WIDTHS: Record<Settings["chatWidth"], string> = {
  narrow: "40rem",
  normal: "48rem",
  wide: "64rem",
};

// ---- small colour helpers ----
const hex = (c: string): [number, number, number] => {
  const h = c.replace("#", "");
  const f = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
};
const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const mix = (a: string, b: string, t: number) => {
  const x = hex(a), y = hex(b);
  return toHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
};

/** Builds the grey ramp (Tailwind's zinc) from a theme's own colours. */
function greys(t: ThemeDef): Record<string, string> {
  const c = t.colors;
  if (t.mode === "dark") {
    return {
      50: c.text, 100: c.text, 200: mix(c["text-muted"], c.text, 0.6), 300: mix(c["text-muted"], c.text, 0.3), 400: c["text-muted"],
      500: c["text-faint"], 600: c.border, 700: c["bg-active"], 800: c["bg-elevated"], 900: c.bg, 950: c["bg-sidebar"],
    };
  }
  return {
    50: c["bg-sidebar"], 100: c["bg-elevated"], 200: c["bg-active"], 300: c.border, 400: c["text-faint"], 500: c["text-muted"],
    600: mix(c["text-muted"], c.text, 0.4), 700: mix(c["text-muted"], c.text, 0.75), 800: c.text, 900: c.text, 950: c.text,
  };
}

function accentRamp(t: ThemeDef): Record<number, string> {
  const a = t.colors.accent;
  const h = t.colors["accent-hover"];
  return {
    50: mix(a, "#ffffff", 0.9), 100: mix(a, "#ffffff", 0.8), 200: mix(a, "#ffffff", 0.6), 300: mix(a, "#ffffff", 0.35),
    400: h, 500: a, 600: mix(a, "#000000", 0.2), 700: mix(a, "#000000", 0.4),
  };
}

/** Applies theme, accent, font, zoom and width to the page. Returns the theme in use. */
export function applyAppearance(s: Pick<Settings, "themeId" | "colorMode" | "headingFont" | "codeFont" | "accent" | "font" | "zoom" | "chatWidth"> & { iconStyle?: Settings["iconStyle"] }): ThemeDef {
  const t = resolveTheme(s.themeId, s.colorMode);
  const root = document.documentElement;
  const set = (k: string, v: string) => root.style.setProperty(k, v);

  root.classList.toggle("dark", t.mode === "dark");
  root.dataset.theme = familyId(s.themeId);
  root.dataset.icons = s.iconStyle === "pixel" ? "pixel" : "line";

  for (const [shade, col] of Object.entries(greys(t))) set(`--color-zinc-${shade}`, col);
  set("--color-white", t.colors.bg);
  set("--color-black", t.mode === "dark" ? "#000000" : t.colors.text);

  const ramp = s.accent === "theme" || !ACCENTS[s.accent] ? accentRamp(t) : ACCENTS[s.accent];
  for (const [shade, col] of Object.entries(ramp)) set(`--color-ember-${shade}`, col);
  set("--pm-accent", s.accent === "theme" ? t.colors.accent : (ramp[500] as string));

  set("--font-sans", fontCss(s.font, t.fonts.ui));
  set("--font-heading", fontCss(s.headingFont, t.fonts.heading));
  set("--font-mono", fontCss(s.codeFont, t.fonts.mono));
  // Big headings (home, empty states). Clay shows them in the pixel font unless the user picks another.
  set("--font-display", fontCss(s.headingFont, t.fonts.display ?? t.fonts.heading));
  set("--pm-act", t.colors["accent-text"] ?? "#ffffff");
  set("--pm-line2", t.colors.line2 ?? t.colors.border);
  set("--pm-acs", t.colors["accent-soft"] ?? mix(t.colors.accent, t.colors.bg, 0.88));
  set("--pm-bub", t.colors["user-bubble"]);
  set("--pm-bubt", t.colors["user-bubble-text"]);
  // Pixel fonts look much bigger than normal ones, so small text in them is scaled down a little.
  root.dataset.pixelBody = FONTS[s.font]?.pixel ? "1" : "";

  const r = parseFloat(t.shape.radius) || 0;
  const rs = parseFloat(t.shape["radius-sm"]) || 0;
  set("--radius-sm", `${rs * 0.6}px`);
  set("--radius-md", `${rs * 0.8}px`);
  set("--radius-lg", `${rs}px`);
  set("--radius-xl", `${r}px`);
  set("--radius-2xl", `${r * 1.3}px`);
  set("--radius-3xl", `${r * 1.6}px`);
  set("--shadow-lg", t.shape.shadow);
  set("--shadow-xl", t.shape.shadow);
  set("--shadow-2xl", t.shape.shadow);
  set("--pm-border-width", t.shape["border-width"] ?? "1px");

  const scale = parseFloat(t.shape["font-scale"]) || 1;
  root.style.fontSize = `${(s.zoom || 100) * 0.16 * scale}px`;
  set("--chat-w", CHAT_WIDTHS[s.chatWidth] ?? CHAT_WIDTHS.normal);
  return t;
}
