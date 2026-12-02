// A short recording of the terminal interface for the README (`make tui-video`,
// card RDV): the real App driven through the FakeTerminal at 120x36, as a
// person types, on the workspace `make tui-screens` seeds from
// fixtures/workspaces/inspector/ (the clock fixed at 2026-10-29T12:00:00Z, ids
// from a counter), through Home, a read and its explanation, the item page,
// the command palette, a policy test, log verify, and quit with the commands
// the session ran. Each step's frame is read back from @xterm/headless and
// held for a fixed time; the frames are written as one animated SVG,
// docs/design/tui-video.svg: text and rectangles only, each distinct row
// drawn once and placed by <use>, the frames shown in turn by a CSS animation
// with step-end timing. No browser and no encoder, so the file is byte-stable:
// the same commit writes the same bytes on any machine.
//
//   node packages/cli/scripts/tui-video.ts [--out <file>] [--work <dir>] [--text]
// --work follows tui-screens' rule (workFolder): under .engram/tui-screens/ or
// an engram-tui-screens-* folder in the OS temp folder, emptied and removed.
// --text prints each frame's text and hold instead of writing the file.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type xterm from "@xterm/headless";
import { BACKGROUNDS } from "../src/tui/theme.ts";
import { detectShell, summaryText } from "../src/tui/words.ts";
import {
  buildWorkspace,
  type Driver,
  GIVEN,
  openSession,
  REPO,
  workFolder,
} from "./tui-screens.ts";

export const OUT = join(REPO, "docs", "design", "tui-video.svg");
export const WORK = join(REPO, ".engram", "tui-screens", "video");
/** The policy suite the recording runs, copied into the workspace under SUITE. */
const SUITE_FROM = join(REPO, "packages", "core", "policies", "tests", "medium.yaml");
export const SUITE = "suite.yaml";

const ENTER = "\r";
const ESC = "\x1b";
const DOWN = "\x1b[B";
const CTRL_S = "\x13";
/** How long a typed character is held, in milliseconds. */
const TYPE_MS = 110;

const COLUMNS = 120;
const ROWS = 36;

export interface Cell {
  col: number;
  /** Columns the run covers (a wide character takes two). */
  width: number;
  text: string;
  fg: string | undefined;
  bg: string | undefined;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  inverse: boolean;
}

export interface Frame {
  /** Each terminal row as runs of cells with one style. */
  rows: Cell[][];
  /** How long the frame is shown, in milliseconds. */
  hold: number;
  /** The caption under the terminal. */
  caption: string;
  /** The frame as plain text, for --text and the tests. */
  text: string;
}

/** The xterm cell's colour as #rrggbb, or undefined for the default. */
function colour(cell: xterm.IBufferCell, which: "fg" | "bg"): string | undefined {
  const isDefault = which === "fg" ? cell.isFgDefault() : cell.isBgDefault();
  if (isDefault) return undefined;
  const rgb = which === "fg" ? cell.isFgRGB() : cell.isBgRGB();
  const n = which === "fg" ? cell.getFgColor() : cell.getBgColor();
  if (rgb) return `#${n.toString(16).padStart(6, "0")}`;
  return ANSI16[n] ?? "#d4d4d4";
}

/** The 16 colours a palette index names, as tui-screens draws them. */
const ANSI16 = [
  "#000000",
  "#cd3131",
  "#0dbc79",
  "#e5e510",
  "#2472c8",
  "#bc3fbc",
  "#11a8cd",
  "#e5e5e5",
  "#666666",
  "#f14c4c",
  "#23d18b",
  "#f5f543",
  "#3b8eea",
  "#d670d6",
  "#29b8db",
  "#ffffff",
];

const sameStyle = (a: Cell, b: Cell) =>
  a.fg === b.fg &&
  a.bg === b.bg &&
  a.bold === b.bold &&
  a.dim === b.dim &&
  a.italic === b.italic &&
  a.underline === b.underline &&
  a.inverse === b.inverse;

/** Each row of the terminal as runs of one style, with the column each starts at. */
export function cellsOf(xt: xterm.Terminal): Cell[][] {
  const buf = xt.buffer.active;
  const cell = buf.getNullCell();
  const rows: Cell[][] = [];
  for (let y = 0; y < xt.rows; y++) {
    const line = buf.getLine(buf.viewportY + y);
    const runs: Cell[] = [];
    for (let x = 0; line !== undefined && x < xt.cols; x++) {
      line.getCell(x, cell);
      const w = cell.getWidth();
      if (w === 0) continue; // the second half of a wide character
      const c: Cell = {
        col: x,
        width: w,
        text: cell.getChars() || " ",
        fg: colour(cell, "fg"),
        bg: colour(cell, "bg"),
        bold: cell.isBold() !== 0,
        dim: cell.isDim() !== 0,
        italic: cell.isItalic() !== 0,
        underline: cell.isUnderline() !== 0,
        inverse: cell.isInverse() !== 0,
      };
      const last = runs.at(-1);
      if (last !== undefined && sameStyle(last, c) && w === 1 && last.width === last.text.length) {
        last.text += c.text;
        last.width += 1;
      } else runs.push(c);
    }
    rows.push(runs);
  }
  return rows;
}

/** Plain text rows, as a frame shows them; for a frame drawn from text, not a terminal. */
function textRows(lines: string[]): Cell[][] {
  const rows: Cell[][] = [];
  for (let y = 0; y < ROWS; y++) {
    const line = (lines[y] ?? "").slice(0, COLUMNS);
    rows.push(
      line === ""
        ? []
        : [
            {
              col: 0,
              width: line.length,
              text: line,
              fg: undefined,
              bg: undefined,
              bold: false,
              dim: false,
              italic: false,
              underline: false,
              inverse: false,
            },
          ],
    );
  }
  return rows;
}

/** The plain text of rows of runs. */
function plain(rows: Cell[][]): string {
  return rows
    .map((runs) => {
      let s = "";
      for (const r of runs) s = s.padEnd(r.col) + r.text;
      return s.replace(/ +$/, "");
    })
    .join("\n");
}

/** One recorded step: what it shows, and how long. */
interface Recorder {
  d: Driver;
  /** The frame as the terminal now holds it, held for `hold` ms under `caption`. */
  shot(caption: string, hold: number): Promise<void>;
  /** Types `text` a character at a time, one frame a character. */
  typeShown(text: string, caption: string, last: number): Promise<void>;
}

/** Presses Esc until Home is on top (at most eight times); a form's "Leave this form?" is answered y. */
async function home(d: Driver): Promise<void> {
  for (let i = 0; i < 8 && d.app.top().kind !== "home"; i++)
    await d.press(d.app.overlayOnTop()?.kind === "confirm" ? "y" : ESC);
  if (d.app.top().kind !== "home") throw new Error(`Esc did not reach Home: ${d.app.top().kind}`);
}

/** The session the recording drives: every step a person would take, in order. */
async function script(r: Recorder): Promise<void> {
  const { d } = r;
  const PALETTE = "; opens the command palette: a fuzzy search over every command";
  const TEST = "Test a policy: the suite file is the one field it needs";
  await r.shot(
    "Home: the commands in six groups, each with its key; the palette reaches the rest",
    3000,
  );
  await d.press("r");
  await r.shot("r opens Read; the last line is the plain engram command it will run", 1800);
  await d.press(CTRL_S);
  if (d.app.overlayOnTop()?.kind === "confirm") {
    await r.shot("The first read adopts the store folder into the log, so it asks first", 1800);
    await d.press("y");
  }
  await r.shot(
    "The read: items by scope lane; the selected one's score and the rule that admitted it",
    4500,
  );
  await d.press("e");
  await r.shot("e explains the read: what it returned and what it filtered, and why", 3500);
  await d.press(ENTER);
  await r.shot(
    "enter opens the item page: provenance, versions and the events naming the item",
    4500,
  );
  await home(d);
  await d.press(";");
  await r.shot(PALETTE, 1200);
  await r.typeShown("policy test", PALETTE, 1000);
  await d.press(DOWN);
  await r.shot(PALETTE, 1000);
  await d.press(ENTER);
  await r.shot(TEST, 1200);
  await r.typeShown(SUITE, TEST, 1000);
  await d.press(CTRL_S);
  await r.shot(
    "A YAML suite of cases, each judged by the write gate or the read filter alone",
    4000,
  );
  await home(d);
  await d.press("f");
  await r.shot("f verifies the event log's hash chain", 1500);
  await d.press(CTRL_S);
  await r.shot(
    "UNSIGNED, exit 3: every link holds, but no signed checkpoint covers the log yet",
    4500,
  );
  await home(d);
}

/** Records the session on `work` (seeded afresh): the frames, the last one quit's summary. */
export async function record(work: string): Promise<Frame[]> {
  await buildWorkspace(work);
  copyFileSync(SUITE_FROM, join(work, SUITE));
  const frames: Frame[] = [];
  const { d, close } = await openSession(work, "dark");
  const shot = async (caption: string, hold: number) => {
    const text = await d.text();
    frames.push({ rows: cellsOf(d.xt), hold, caption, text });
  };
  const rec: Recorder = {
    d,
    shot,
    async typeShown(text, caption, last) {
      for (const [i, ch] of [...text].entries()) {
        await d.type(ch);
        await shot(caption, i === text.length - 1 ? last : TYPE_MS);
      }
    },
  };
  let ran: Parameters<typeof summaryText>[0];
  try {
    await script(rec);
    await d.press("q");
    ran = await d.app.done;
  } finally {
    await close();
  }
  // What the terminal shows once the TUI has quit: the prompt that started it, then the summary.
  const typed = `$ engram tui ${flags(GIVEN).join(" ")}`;
  const summary = summaryText(ran, detectShell({}), false).replace(/\n$/, "").split("\n");
  const lines = [typed, ...summary.flatMap((l) => wrap(l, COLUMNS))];
  const rows = textRows(lines);
  frames.push({
    rows,
    hold: 5000,
    caption: "q quits and prints the commands the session ran, ready to paste into a script",
    text: plain(rows),
  });
  return standIns(frames);
}

/**
 * The frames with each 64-digit hex digest written as a stand-in: the
 * sha256 of "engram tui-video <n>", n its order of first appearance. The
 * log's chain salts and digest key are random by design (a fresh log draws
 * them from node:crypto, ADR 0038), so log verify's log id, head and root
 * differ on every run; their stand-ins keep the recording byte-stable.
 * Nothing else in a frame is changed.
 */
export function standIns(frames: Frame[]): Frame[] {
  const seen = new Map<string, string>();
  const swap = (text: string) =>
    text.replace(/\b[0-9a-f]{64}\b/g, (hex) => {
      let s = seen.get(hex);
      if (s === undefined) {
        s = createHash("sha256")
          .update(`engram tui-video ${seen.size + 1}`)
          .digest("hex");
        seen.set(hex, s);
      }
      return s;
    });
  return frames.map((f) => ({
    ...f,
    rows: f.rows.map((runs) => runs.map((r) => ({ ...r, text: swap(r.text) }))),
    text: swap(f.text),
  }));
}

function wrap(line: string, width: number): string[] {
  const out: string[] = [];
  for (let s = line; ; s = s.slice(width)) {
    out.push(s.slice(0, width));
    if (s.length <= width) return out;
  }
}

function flags(values: typeof GIVEN): string[] {
  return Object.entries(values).flatMap(([k, v]) =>
    Array.isArray(v) ? v.flatMap((x) => [`--${k}`, String(x)]) : [`--${k}`, String(v)],
  );
}

// The SVG's geometry: a cell 8.4 by 18 px (14 px monospace), a caption row, a margin.
const CW = 8.4;
const LH = 18;
const PAD = 12;
const CAPTION = 30;
const FONT =
  "'Cascadia Mono','Cascadia Code',Consolas,'DejaVu Sans Mono','Liberation Mono',Menlo,monospace";
const PAGE = { bg: BACKGROUNDS.dark, fg: "#d4d4d4", caption: "#9cdcfe", bar: "#252526" };

const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
/** A number as the SVG writes it: at most two decimals, no trailing zeros. */
const num = (n: number) => String(Math.round(n * 100) / 100);

/** One row's drawing at y = 0: background rectangles, then text, each run at its column. */
function rowSvg(runs: Cell[]): string {
  const rects: string[] = [];
  const texts: string[] = [];
  for (const r of runs) {
    let fg = r.fg ?? PAGE.fg;
    let bg = r.bg ?? PAGE.bg;
    if (r.inverse) [fg, bg] = [bg, fg];
    const x = r.col * CW;
    if (bg !== PAGE.bg)
      rects.push(`<rect x="${num(x)}" width="${num(r.width * CW)}" height="${LH}" fill="${bg}"/>`);
    // A full block is a filled cell; text is split at runs of two or more spaces, each
    // piece placed at its own column, so no viewer's whitespace rule can move a glyph.
    const attrs = [
      fg === PAGE.fg ? "" : ` fill="${fg}"`,
      r.bold ? ' font-weight="bold"' : "",
      r.dim ? ' opacity=".6"' : "",
      r.italic ? ' font-style="italic"' : "",
      r.underline ? ' text-decoration="underline"' : "",
    ].join("");
    if (r.width !== r.text.length) {
      // A wide character: drawn alone across its two columns.
      texts.push(`<text x="${num(x)}" y="14"${attrs}>${esc(r.text)}</text>`);
      continue;
    }
    for (const m of r.text.matchAll(/[^ ]+(?: [^ ]+)*/g)) {
      const piece = m[0];
      const px = x + (m.index ?? 0) * CW;
      for (const b of piece.matchAll(/█+|[^█]+/g)) {
        const bx = px + (b.index ?? 0) * CW;
        const len = b[0].length;
        if (b[0][0] === "█")
          rects.push(`<rect x="${num(bx)}" width="${num(len * CW)}" height="${LH}" fill="${fg}"/>`);
        else
          texts.push(
            `<text x="${num(bx)}" y="14" textLength="${num(len * CW)}"${attrs}>${esc(b[0])}</text>`,
          );
      }
    }
  }
  return [...rects, ...texts].join("");
}

/** The frames as one animated SVG: each distinct row once, each frame its rows by <use>. */
export function svgOf(frames: Frame[]): string {
  const width = COLUMNS * CW + 2 * PAD;
  const height = ROWS * LH + 2 * PAD + CAPTION;
  const total = frames.reduce((n, f) => n + f.hold, 0);
  const ids = new Map<string, string>();
  const defs: string[] = [];
  const idOf = (svg: string) => {
    let id = ids.get(svg);
    if (id === undefined) {
      id = `r${ids.size}`;
      ids.set(svg, id);
      defs.push(`<g id="${id}">${svg}</g>`);
    }
    return id;
  };
  const film: string[] = [];
  const keys: string[] = [];
  let at = 0;
  frames.forEach((f, i) => {
    const top = i * height;
    const uses: string[] = [];
    f.rows.forEach((runs, y) => {
      const svg = rowSvg(runs);
      if (svg !== "")
        uses.push(`<use href="#${idOf(svg)}" x="${PAD}" y="${num(top + PAD + y * LH)}"/>`);
    });
    const caption = `<text class="c" fill="${PAGE.caption}" x="${PAD}" y="${num(top + PAD + ROWS * LH + 20)}">${esc(
      `${i + 1}/${frames.length}  ${f.caption}`,
    )}</text>`;
    film.push(`<g>${uses.join("")}${caption}</g>`);
    keys.push(`${num((at / total) * 100)}%{transform:translateY(${num(-top)}px)}`);
    at += f.hold;
  });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}" role="img" aria-label="engram tui: Home, a read and its explanation, the item page, the command palette, a policy test, log verify, and quit with the commands the session ran">`,
    "<title>engram tui, a recorded session</title>",
    "<style>",
    // Only what no element sets: a CSS rule would override the runs' fill and weight attributes.
    `text{font-family:${FONT};font-size:14px;white-space:pre;font-variant-ligatures:none}`,
    ".c{font-size:13px}",
    `.film{animation:film ${total}ms step-end infinite}`,
    `@keyframes film{${keys.join("")}100%{transform:translateY(${num(-(frames.length - 1) * height)}px)}}`,
    "@media (prefers-reduced-motion:reduce){.film{animation:none}}",
    "</style>",
    `<rect width="100%" height="100%" fill="${PAGE.bg}"/>`,
    `<rect y="${num(height - CAPTION)}" width="100%" height="${CAPTION}" fill="${PAGE.bar}"/>`,
    `<defs>${defs.join("")}</defs>`,
    `<g class="film" fill="${PAGE.fg}">${film.join("")}</g>`,
    "</svg>",
    "",
  ].join("\n");
}

async function main(argv: string[]) {
  const arg = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const out = resolve(arg("--out") ?? OUT);
  const work = workFolder(arg("--work") ?? WORK);
  const frames = await record(work);
  rmSync(workFolder(work), { recursive: true, force: true });
  if (argv.includes("--text")) {
    for (const [i, f] of frames.entries())
      process.stdout.write(`--- frame ${i + 1} (${f.hold} ms): ${f.caption}\n${f.text}\n`);
    return;
  }
  mkdirSync(dirname(out), { recursive: true });
  const svg = svgOf(frames);
  writeFileSync(out, svg, "utf8");
  const bytes = Buffer.byteLength(svg, "utf8");
  const seconds = frames.reduce((n, f) => n + f.hold, 0) / 1000;
  process.stdout.write(
    `tui-video: ${frames.length} frames, ${seconds} s, ${bytes} bytes into ${relative(REPO, out)}\n`,
  );
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main(process.argv.slice(2));
