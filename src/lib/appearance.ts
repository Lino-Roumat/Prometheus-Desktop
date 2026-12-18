import type { Settings } from "./types";
import themeData from "./themes.json";
import { companionOf } from "./companions";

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
  return fam?.id ?? "comet";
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

/** Permanent Spark brand icon, independent of the selected companion. */
export const APP_ICONS: { id: string; label: string; dark?: boolean }[] = [
  { id: "spark", label: "Spark" },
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

const contrast = (a: string, b: string) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** Moves a colour towards black (light themes) or white (dark themes) until it reads as text on bg. */
function readable(col: string, bg: string, dark: boolean, min = 4.5) {
  let c = col;
  for (let i = 0; i < 20 && contrast(c, bg) < min; i++) c = mix(c, dark ? "#ffffff" : "#000000", 0.08);
  return c;
}

/** Comet: the accent comes from the companion's seed, made readable on the theme's background. */
function companionAccent(t: ThemeDef, companion: string | undefined, customAccent?: string) {
  const c = t.colors;
  const dark = t.mode === "dark";
  const seed = (customAccent && /^#[0-9a-f]{6}$/i.test(customAccent) ? customAccent : companionOf(companion).seed).toLowerCase();
  const sunny = companionOf(companion).id === "honey" && !customAccent;
  const acs = sunny ? mix(seed, c.bg, dark ? 0.82 : 0.64) : mix(readable(seed, c.bg, dark, 2), c.bg, dark ? 0.8 : 0.86);
  const ac = sunny ? (dark ? seed : "#292919") : readable(dark ? mix(seed, "#ffffff", 0.32) : seed, acs, dark);
  return {
    ac,
    ac2: mix(ac, dark ? "#ffffff" : "#000000", 0.14),
    act: lum(ac) > 0.36 ? "#191919" : "#ffffff",
    acs,
    lk: dark ? mix(ac, "#ffffff", 0.2) : mix(ac, "#000000", 0.12),
    ring: ac,
    seed,
  };
}

function accentRamp(a: string): Record<number, string> {
  return {
    50: mix(a, "#ffffff", 0.9), 100: mix(a, "#ffffff", 0.8), 200: mix(a, "#ffffff", 0.6), 300: mix(a, "#ffffff", 0.35),
    400: mix(a, "#ffffff", 0.15), 500: a, 600: mix(a, "#000000", 0.2), 700: mix(a, "#000000", 0.4),
  };
}

/** The semantic colour set every component uses (see index.css). */
/** Comet: each companion is its own theme. Backgrounds, sidebar, lines and bubbles lean slightly towards the
 *  companion's colour, light enough that text contrast stays the same. */
function companionTheme(t: ThemeDef, seed: string): ThemeDef {
  const c = t.colors;
  const dark = t.mode === "dark";
  const k = dark ? { bg: 0.06, side: 0.08, el: 0.07, hover: 0.1, active: 0.13, line: 0.12, line2: 0.12, bub: 0.14, mu: 0.05 }
    : { bg: 0.04, side: 0.07, el: 0.012, hover: 0.09, active: 0.12, line: 0.1, line2: 0.1, bub: 0.11, mu: 0.06 };
  const tint = (col: string | undefined, amt: number) => (col ? mix(col, seed, amt) : col);
  return {
    ...t,
    colors: {
      ...c,
      bg: tint(c.bg, k.bg)!,
      "bg-sidebar": tint(c["bg-sidebar"], k.side)!,
      "bg-elevated": tint(c["bg-elevated"], k.el)!,
      "bg-hover": tint(c["bg-hover"], k.hover)!,
      "bg-active": tint(c["bg-active"], k.active)!,
      border: tint(c.border, k.line)!,
      ...(c.line2 ? { line2: mix(c.line2, seed, k.line2) } : {}),
      "user-bubble": tint(c["user-bubble"], k.bub)!,
      "text-muted": tint(c["text-muted"], k.mu)!,
      "code-bg": dark ? tint(c["code-bg"], 0.05)! : c["code-bg"],
    },
  };
}

export function themeVars(t0: ThemeDef, accent: Settings["accent"] = "theme", companion?: string, customAccent?: string, tint = true): Record<string, string> {
  const comet = (t0 as ThemeDef & { family?: string }).family === "comet" || t0.id.startsWith("comet");
  const own = accent === "theme" || !ACCENTS[accent as keyof typeof ACCENTS];
  const tintSeed = customAccent && /^#[0-9a-f]{6}$/i.test(customAccent) ? customAccent : companionOf(companion).seed;
  const t = comet && tint ? companionTheme(t0, tintSeed.toLowerCase()) : t0;
  const c = t.colors;
  const dark = t.mode === "dark";
  const pal = comet && own ? companionAccent(t, companion, customAccent) : null;
  const ac = pal ? pal.ac : own ? c.accent : ACCENTS[accent as keyof typeof ACCENTS][dark ? "dark" : "light"];
  const ac2 = pal ? pal.ac2 : own ? c["accent-hover"] : mix(ac, dark ? "#ffffff" : "#000000", 0.15);
  const act = pal ? pal.act : own ? c["accent-text"] : lum(ac) > 0.36 ? mix(c.bg, "#000000", 0.4) : "#ffffff";
  const soft = (col: string, t2 = dark ? 0.8 : 0.87) => mix(col, c.bg, t2);
  return {
    bg: c.bg,
    side: c["bg-sidebar"],
    el: c["bg-elevated"],
    hover: c["bg-hover"],
    active: pal?.acs ?? c["bg-active"],
    line: c.border,
    line2: c.line2 ?? mix(c.border, c.text, dark ? 0.12 : 0.1),
    tx: c.text,
    mu: c["text-muted"],
    fa: c["text-faint"],
    ac,
    ac2,
    act,
    acs: pal ? pal.acs : own && c["accent-soft"] ? c["accent-soft"] : soft(ac, dark ? 0.82 : 0.88),
    bub: own ? c["user-bubble"] : soft(ac, dark ? 0.72 : 0.82),
    bubt: own ? c["user-bubble-text"] : c.text,
    code: c["code-bg"],
    codet: c["code-text"],
    lk: pal ? pal.lk : own ? c.link : dark ? mix(ac, "#ffffff", 0.25) : ac2,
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
    ring: pal ? pal.ring : own ? c["focus-ring"] : ac,
    // Primary buttons: Comet keeps them monochrome; older themes keep their accent buttons.
    pri: comet ? (dark ? "#eeeeee" : "#292929") : ac,
    pri2: comet ? (dark ? "#ffffff" : "#3d3d3d") : ac2,
    prit: comet ? (dark ? "#191919" : "#ffffff") : act,
    seed: pal ? pal.seed : ac,
  };
}
/** Applies theme, accent, font, zoom and width to the page. Returns the theme in use. */
export function applyAppearance(s: Pick<Settings, "themeId" | "colorMode" | "headingFont" | "codeFont" | "accent" | "font" | "zoom" | "chatWidth" | "customAccent"> & { iconStyle?: Settings["iconStyle"]; animations?: boolean; companion?: string; companionTint?: boolean }): ThemeDef {
  const t = resolveTheme(s.themeId, s.colorMode);
  const root = document.documentElement;
  const set = (k: string, v: string) => root.style.setProperty(k, v);

  root.classList.toggle("dark", t.mode === "dark");
  root.dataset.theme = familyId(s.themeId);
  // Comet keeps pixel art out (the pixel look is kept for other projects), so its icons are always line icons.
  root.dataset.icons = s.iconStyle === "pixel" && familyId(s.themeId) !== "comet" ? "pixel" : "line";
  root.dataset.companion = companionOf(s.companion).id;

  for (const [shade, col] of Object.entries(greys(t))) set(`--color-zinc-${shade}`, col);

  const v = themeVars(t, s.accent, s.companion, s.customAccent, s.companionTint !== false);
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
  set("--pm-r-btn", square ? "0px" : familyId(s.themeId) === "comet" ? `${rs}px` : "999px");
  set("--pm-border-width", t.shape["border-width"] ?? "1px");

  const scale = parseFloat(t.shape["font-scale"]) || 1;
  root.style.fontSize = `${(s.zoom || 100) * 0.16 * scale}px`;
  set("--chat-w", CHAT_WIDTHS[s.chatWidth] ?? CHAT_WIDTHS.normal);
  return t;
}
