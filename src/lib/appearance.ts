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

/** Accent colours (Clay kit). "theme" uses the theme's own accent; Clay's is the terracotta. */
export const ACCENTS: Record<Exclude<Settings["accent"], "theme">, { label: string; light: string; dark: string }> = {
  clay: { label: "Clay", light: "#c6613f", dark: "#e0805a" },
  ember: { label: "Ember", light: "#d9480f", dark: "#ff7a1a" },
  teal: { label: "Teal", light: "#0b7d96", dark: "#22d3ee" },
  violet: { label: "Violet", light: "#5b4fe0", dark: "#8b7cf6" },
  moss: { label: "Moss", light: "#3f7d12", dark: "#a3e635" },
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

const lum = (c: string) => {
  const [r, g, b] = hex(c).map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

function accentRamp(a: string): Record<number, string> {
  return {
    50: mix(a, "#ffffff", 0.9), 100: mix(a, "#ffffff", 0.8), 200: mix(a, "#ffffff", 0.6), 300: mix(a, "#ffffff", 0.35),
    400: mix(a, "#ffffff", 0.15), 500: a, 600: mix(a, "#000000", 0.2), 700: mix(a, "#000000", 0.4),
  };
}

/** The semantic colour set every component uses (see index.css). */
export function themeVars(t: ThemeDef, accent: Settings["accent"] = "theme"): Record<string, string> {
  const c = t.colors;
  const dark = t.mode === "dark";
  const own = accent === "theme" || !ACCENTS[accent as keyof typeof ACCENTS];
  const ac = own ? c.accent : ACCENTS[accent as keyof typeof ACCENTS][dark ? "dark" : "light"];
  const ac2 = own ? c["accent-hover"] : mix(ac, dark ? "#ffffff" : "#000000", 0.15);
  const act = own ? c["accent-text"] : lum(ac) > 0.36 ? mix(c.bg, "#000000", 0.4) : "#ffffff";
  const soft = (col: string, t2 = dark ? 0.8 : 0.87) => mix(col, c.bg, t2);
  return {
    bg: c.bg,
    side: c["bg-sidebar"],
    el: c["bg-elevated"],
    hover: c["bg-hover"],
    active: c["bg-active"],
    line: c.border,
    line2: c.line2 ?? mix(c.border, c.text, dark ? 0.12 : 0.1),
    tx: c.text,
    mu: c["text-muted"],
    fa: c["text-faint"],
    ac,
    ac2,
    act,
    acs: own && c["accent-soft"] ? c["accent-soft"] : soft(ac, dark ? 0.82 : 0.88),
    bub: own ? c["user-bubble"] : soft(ac, dark ? 0.72 : 0.82),
    bubt: own ? c["user-bubble-text"] : c.text,
    code: c["code-bg"],
    codet: c["code-text"],
    lk: own ? c.link : dark ? mix(ac, "#ffffff", 0.25) : ac2,
    ok: c.success,
    oks: soft(c.success),
    warn: c.warning,
    warns: soft(c.warning),
    err: c.danger,
    errs: soft(c.danger),
    raise: dark ? c["bg-active"] : c["bg-elevated"],
    track: dark ? mix(c.bg, c["bg-elevated"], 0.5) : c["bg-hover"],
    inv: c.text,
    invt: c.bg,
    ring: own ? c["focus-ring"] : ac,
  };
}
/** Applies theme, accent, font, zoom and width to the page. Returns the theme in use. */
export function applyAppearance(s: Pick<Settings, "themeId" | "colorMode" | "headingFont" | "codeFont" | "accent" | "font" | "zoom" | "chatWidth"> & { iconStyle?: Settings["iconStyle"]; animations?: boolean }): ThemeDef {
  const t = resolveTheme(s.themeId, s.colorMode);
  const root = document.documentElement;
  const set = (k: string, v: string) => root.style.setProperty(k, v);

  root.classList.toggle("dark", t.mode === "dark");
  root.dataset.theme = familyId(s.themeId);
  root.dataset.icons = s.iconStyle === "pixel" ? "pixel" : "line";

  for (const [shade, col] of Object.entries(greys(t))) set(`--color-zinc-${shade}`, col);
  set("--color-white", t.colors.bg);
  set("--color-black", t.mode === "dark" ? "#000000" : t.colors.text);

  const v = themeVars(t, s.accent);
  for (const [k, col] of Object.entries(v)) set(`--pm-${k}`, col);
  for (const [shade, col] of Object.entries(accentRamp(v.ac))) set(`--color-ember-${shade}`, col);
  set("--pm-accent", v.ac);
  root.dataset.motion = s.animations === false ? "off" : "on";

  set("--pm-font-ui", fontCss(s.font, t.fonts.ui));
  set("--font-heading", fontCss(s.headingFont, t.fonts.heading));
  set("--pm-font-mono", fontCss(s.codeFont, t.fonts.mono));
  set("--font-mono", fontCss(s.codeFont, t.fonts.mono));
  // Big headings (home, empty states). Clay shows them in the pixel font unless the user picks another.
  set("--font-display", fontCss(s.headingFont, t.fonts.display ?? t.fonts.heading));
  // Pixel fonts look much bigger than normal ones, so small text in them is scaled down a little.
  root.dataset.pixelBody = FONTS[s.font]?.pixel ? "1" : "";

  const r = parseFloat(t.shape.radius) || 0;
  const rs = parseFloat(t.shape["radius-sm"]) || 0;
  const square = r === 0;
  set("--radius-sm", `${rs * 0.6}px`);
  set("--radius-md", `${rs * 0.8}px`);
  set("--radius-lg", `${rs}px`);
  set("--radius-xl", `${r}px`);
  set("--radius-2xl", `${r * 1.3}px`);
  set("--radius-3xl", `${r * 1.6}px`);
  set("--pm-r-ctl", `${rs}px`);
  set("--pm-r-card", `${r}px`);
  set("--pm-r-menu", `${Math.round(r * 0.875)}px`);
  set("--pm-r-dialog", `${Math.round(r * 1.25)}px`);
  set("--pm-r-item", `${Math.round(rs * 0.9)}px`);
  set("--pm-r-pill", square ? "0px" : "999px");
  set("--pm-border-width", t.shape["border-width"] ?? "1px");

  const scale = parseFloat(t.shape["font-scale"]) || 1;
  root.style.fontSize = `${(s.zoom || 100) * 0.16 * scale}px`;
  set("--chat-w", CHAT_WIDTHS[s.chatWidth] ?? CHAT_WIDTHS.normal);
  return t;
}
