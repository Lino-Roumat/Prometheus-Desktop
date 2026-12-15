import type { Settings } from "./types";

export const ACCENTS: Record<Settings["accent"], Record<number, string>> = {
  ember: { 50: "#fff6ed", 100: "#ffe9d4", 200: "#ffcfa8", 300: "#ffad70", 400: "#fb8a3c", 500: "#ea6a1f", 600: "#c25118", 700: "#9a3e17" },
  sky: { 50: "#f0f9ff", 100: "#e0f2fe", 200: "#bae6fd", 300: "#7dd3fc", 400: "#38bdf8", 500: "#0ea5e9", 600: "#0284c7", 700: "#0369a1" },
  emerald: { 50: "#ecfdf5", 100: "#d1fae5", 200: "#a7f3d0", 300: "#6ee7b7", 400: "#34d399", 500: "#10b981", 600: "#059669", 700: "#047857" },
  violet: { 50: "#f5f3ff", 100: "#ede9fe", 200: "#ddd6fe", 300: "#c4b5fd", 400: "#a78bfa", 500: "#8b5cf6", 600: "#7c3aed", 700: "#6d28d9" },
  rose: { 50: "#fff1f2", 100: "#ffe4e6", 200: "#fecdd3", 300: "#fda4af", 400: "#fb7185", 500: "#f43f5e", 600: "#e11d48", 700: "#be123c" },
};

export const FONTS: Record<Settings["font"], { label: string; css: string }> = {
  system: { label: "Default", css: '"Segoe UI Variable", "Segoe UI", system-ui, -apple-system, sans-serif' },
  serif: { label: "Serif", css: 'Georgia, "Times New Roman", serif' },
  rounded: { label: "Rounded", css: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif' },
  mono: { label: "Mono", css: '"Cascadia Code", Consolas, "Courier New", monospace' },
};

export const CHAT_WIDTHS: Record<Settings["chatWidth"], string> = {
  narrow: "40rem",
  normal: "48rem",
  wide: "64rem",
};

/** Applies theme-independent look settings to the page. */
export function applyAppearance(s: Pick<Settings, "accent" | "font" | "zoom" | "chatWidth">) {
  const root = document.documentElement;
  for (const [shade, hex] of Object.entries(ACCENTS[s.accent] ?? ACCENTS.ember)) root.style.setProperty(`--color-ember-${shade}`, hex);
  root.style.setProperty("--font-sans", FONTS[s.font]?.css ?? FONTS.system.css);
  root.style.fontSize = `${(s.zoom || 100) * 0.16}px`;
  root.style.setProperty("--chat-w", CHAT_WIDTHS[s.chatWidth] ?? CHAT_WIDTHS.normal);
}
