// The Govern console's design tokens (card GV24, docs/design/govern-console.md):
// one typeface pair, a type scale, a spacing scale, a restrained neutral
// palette with one accent and the semantic colours for allow, deny, ask and
// warn, in light and dark. packages/ui/src/style.css declares the same values
// as CSS custom properties (packages/ui/test/tokens.test.ts holds the two to
// each other), and packages/view/test/tokens.test.ts checks every text pair
// for WCAG 2.2 AA contrast in both themes.

/** The typeface pair: the platform's own sans for words, its own monospace for ids, times and numbers. Nothing is loaded from elsewhere. */
export const FONTS = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  mono: 'ui-monospace, "SF Mono", "Cascadia Mono", "Roboto Mono", Consolas, monospace',
} as const;

/** The type scale in pixels (a minor third from 12): caption, small, body, emphasis, title, display. */
export const TYPE_SCALE = { xs: 11, sm: 12, md: 13, lg: 15, xl: 18, xxl: 24 } as const;

/** The spacing scale in pixels, on a 4 px grid. */
export const SPACE = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48 } as const;

/** One theme's colours. */
export interface Palette {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  accent: string;
  accentWeak: string;
  allow: string;
  deny: string;
  ask: string;
  warn: string;
  allowWeak: string;
  denyWeak: string;
  askWeak: string;
  warnWeak: string;
  focus: string;
}

export const LIGHT: Palette = {
  bg: "#ffffff",
  surface: "#f7f8fa",
  surface2: "#eef0f3",
  border: "#dfe2e7",
  borderStrong: "#c3c8d1",
  text: "#16181d",
  textMuted: "#565d6b",
  accent: "#3451b2",
  accentWeak: "#eef1fb",
  allow: "#17732f",
  deny: "#c42b2b",
  ask: "#8a5d00",
  warn: "#a34f00",
  allowWeak: "#e7f5ec",
  denyWeak: "#fbeaea",
  askWeak: "#fbf3e0",
  warnWeak: "#fcefe3",
  focus: "#3451b2",
};

export const DARK: Palette = {
  bg: "#0f1115",
  surface: "#161920",
  surface2: "#1d2129",
  border: "#2a2f39",
  borderStrong: "#3b414d",
  text: "#e6e8ec",
  textMuted: "#a3aab7",
  accent: "#93a6fb",
  accentWeak: "#1d2440",
  allow: "#4fc472",
  deny: "#f4776d",
  ask: "#d9ad3a",
  warn: "#f0904a",
  allowWeak: "#15291c",
  denyWeak: "#331b1a",
  askWeak: "#2e2612",
  warnWeak: "#33210f",
  focus: "#93a6fb",
};

/** The CSS custom property of each palette key. */
export const CSS_VAR: Record<keyof Palette, string> = {
  bg: "--c-bg",
  surface: "--c-surface",
  surface2: "--c-surface-2",
  border: "--c-border",
  borderStrong: "--c-border-strong",
  text: "--c-text",
  textMuted: "--c-text-muted",
  accent: "--c-accent",
  accentWeak: "--c-accent-weak",
  allow: "--c-allow",
  deny: "--c-deny",
  ask: "--c-ask",
  warn: "--c-warn",
  allowWeak: "--c-allow-weak",
  denyWeak: "--c-deny-weak",
  askWeak: "--c-ask-weak",
  warnWeak: "--c-warn-weak",
  focus: "--c-focus",
};

/**
 * The pairs that carry text or a mark someone must read, foreground on
 * background, each needing WCAG AA: 4.5:1 for text, 3:1 for a mark or a
 * focus ring (WCAG 2.2, 1.4.3 and 1.4.11).
 */
export const CONTRAST_PAIRS: readonly {
  fg: keyof Palette;
  bg: keyof Palette;
  min: 4.5 | 3;
}[] = [
  ...(["bg", "surface", "surface2"] as const).flatMap((bg) =>
    (["text", "textMuted", "accent", "allow", "deny", "ask", "warn"] as const).map((fg) => ({
      fg,
      bg,
      min: 4.5 as const,
    })),
  ),
  { fg: "accent", bg: "accentWeak", min: 4.5 },
  { fg: "text", bg: "accentWeak", min: 4.5 },
  { fg: "allow", bg: "allowWeak", min: 4.5 },
  { fg: "deny", bg: "denyWeak", min: 4.5 },
  { fg: "ask", bg: "askWeak", min: 4.5 },
  { fg: "warn", bg: "warnWeak", min: 4.5 },
  { fg: "focus", bg: "bg", min: 3 },
  { fg: "focus", bg: "surface", min: 3 },
];

/** The relative luminance of a #rrggbb colour (WCAG 2.2). */
export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (m === null) throw new Error(`not a #rrggbb colour: ${hex}`);
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => {
    const c = Number.parseInt(h as string, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast ratio of two #rrggbb colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
