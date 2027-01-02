// Drawing helpers (card E8.15b): lines padded or cut to a width, boxes in
// the theme's glyphs, two panes side by side, an overlay composited over a
// frame. Widths are pi-tui's visibleWidth, east Asian widths included, so
// content in any script lays out (docs/design/tui.md 11.7).
import {
  compositeTuiLine,
  stripTerminalSequences,
  truncateToWidth,
  visibleWidth,
  wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import type { Theme } from "./theme.ts";

export { visibleWidth };

/**
 * The bidirectional controls (U+061C, U+200E, U+200F, U+202A to U+202E,
 * U+2066 to U+2069): a value holding one would draw reversed on any screen
 * (card TW10's review; dropped since card TW43, which draws other people's
 * words in a twin's answer).
 */
const BIDI = new Set([
  0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069,
]);

/**
 * `text` with every escape sequence and every C0 and C1 control character
 * removed but the newline, tabs as spaces (review finding I2), and no
 * bidirectional control (BIDI): a command's output, a memory's content,
 * never reaches the terminal raw.
 */
export function clean(text: string): string {
  let out = "";
  for (const ch of stripTerminalSequences(text)) {
    const c = ch.codePointAt(0) ?? 0;
    if (ch === "\n") out += ch;
    else if (ch === "\t") out += "    ";
    else if (BIDI.has(c)) continue;
    else if (c >= 32 && (c < 127 || c > 159)) out += ch;
  }
  return out;
}

/** `text` cut to `width` with no ellipsis and padded to exactly `width`. */
export const fit = (text: string, width: number) =>
  width <= 0 ? "" : truncateToWidth(text, width, "", true);

/** `text` cut to `width` with `...`, padded to exactly `width`. */
export const cut = (text: string, width: number) =>
  width <= 0 ? "" : truncateToWidth(text, width, "...", true);

/** A table's cell: `text` cut with `...` one short of `width`, so it never runs into the next. */
export const cell = (text: string, width: number) => `${cut(text, width - 1)} `;

/** The width of a text field's box that may be `most` wide: twice that on a wide terminal. */
export const fieldWidth = (width: number, most = 40) => (width >= 160 ? most * 2 : most);

/** `text` wrapped at `width`, each line cut to it in case a word is longer. */
export const wrap = (text: string, width: number): string[] =>
  width <= 0 ? [] : wrapTextWithAnsi(text, width).map((l) => truncateToWidth(l, width, ""));

/** `text` wrapped at `width`, every line after an `indent` (one space by default). */
export const para = (text: string, width: number, indent = " "): string[] =>
  wrap(text, width - visibleWidth(indent)).map((l) => indent + l);

/** Exactly `height` lines: cut, or padded with blank ones. */
export function rows(lines: readonly string[], height: number, width: number): string[] {
  const out = lines.slice(0, Math.max(0, height)).map((l) => fit(l, width));
  while (out.length < height) out.push(" ".repeat(Math.max(0, width)));
  return out;
}

/** A box of `width` by `height` with `title` in its top border and `body` inside. */
export function box(
  theme: Theme,
  title: string,
  body: readonly string[],
  width: number,
  height: number,
): string[] {
  const g = theme.glyphs;
  const inner = Math.max(0, width - 2);
  const head = title === "" ? "" : `${g.h} ${title} `;
  const top = `${g.tl}${truncateToWidth(head + g.h.repeat(inner), inner, "")}${g.tr}`;
  const lines = [top];
  for (const line of rows(body, Math.max(0, height - 2), inner)) lines.push(`${g.v}${line}${g.v}`);
  lines.push(`${g.bl}${g.h.repeat(inner)}${g.br}`);
  return lines;
}

/** Two columns of lines side by side; the shorter is padded with blanks of its width. */
export function sideBySide(
  left: readonly string[],
  leftWidth: number,
  right: readonly string[],
  rightWidth: number,
): string[] {
  const n = Math.max(left.length, right.length);
  const out: string[] = [];
  for (let i = 0; i < n; i++)
    out.push(fit(left[i] ?? "", leftWidth) + fit(right[i] ?? "", rightWidth));
  return out;
}

/** `over` composited onto `base` at (`row`, `col`), each overlay line `width` wide. */
export function overlay(
  base: string[],
  over: readonly string[],
  row: number,
  col: number,
  width: number,
  total: number,
): string[] {
  const out = [...base];
  for (let i = 0; i < over.length; i++) {
    const at = row + i;
    if (at < 0 || at >= out.length) continue;
    out[at] = compositeTuiLine(out[at] ?? "", fit(over[i] ?? "", width), col, width, total);
  }
  return out;
}
