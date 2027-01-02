// The headless TUI for tests (card E8.15b, docs/design/tui.md 13): the real
// App on pi-tui's TuiAltScreen, drawn on a FakeTerminal whose bytes feed
// @xterm/headless, so a frame is read back as the terminal would show it.
// Keys go in through the terminal's input, as a person types them; the clock
// is fixed and ids come from a counter, as in every CLI test.
import xterm from "@xterm/headless";
import { onTestFinished } from "vitest";
import { type CommandSpec, REGISTRY, type Values } from "../../src/registry.ts";
import type { Io } from "../../src/run.ts";
import {
  type App,
  type StartOptions,
  type Summary,
  startTui,
  type TuiOptions,
} from "../../src/tui/app.ts";
import type { Runner, RunResult } from "../../src/tui/runner.ts";
import { FakeTerminal } from "../../src/tui/term.ts";
import { HOME, NOW, REPO, testId } from "../helpers.ts";

export interface HarnessOptions {
  home?: string;
  cwd?: string;
  env?: Record<string, string | undefined>;
  options?: Partial<TuiOptions>;
  given?: Values;
  columns?: number;
  rows?: number;
  platform?: NodeJS.Platform;
  transport?: Io["transport"];
  /** The log check of a Postgres log (App option), a fake in tests. */
  logCheck?: StartOptions["logCheck"];
  /** The fetch a named server is called through. */
  fetch?: Io["fetch"];
  /** The ids the TUI's commands draw; a shared counter by default (card E8.15c's parity test sets its own). */
  newId?: Io["newId"];
  /** The busy line's timers (card E8.15e): a test's hand. */
  timers?: StartOptions["timers"];
  /** What runs a command (card GV59e2), in place of this thread. */
  run?: StartOptions["run"];
}

export const DEFAULT_OPTIONS: TuiOptions = {
  noColor: false,
  highContrast: false,
  ascii: false,
  reducedMotion: false,
  mouse: false,
  quiet: false,
  noSaved: false,
};

/** Cheap doctor probes, so no test opens Mem0 or a MemFS repository. */
const PROBES: Io["doctorProbes"] = {
  "adapter mem0": async () => ["ok", "probe skipped in the TUI tests"],
  "adapter letta": async () => ["ok", "probe skipped in the TUI tests"],
};

let ids = 5000;

export interface Cell {
  row: number;
  col: number;
  char: string;
  fg: string;
  bold: boolean;
  underline: boolean;
  inverse: boolean;
  dim: boolean;
}

/** What a screen says, its lines one: where a line wraps depends on how long the temporary folder's path is. */
export const words = (screen: string) => screen.replace(/\s+/g, " ");

export async function startHarness(o: HarnessOptions = {}) {
  const columns = o.columns ?? 80;
  const rows = o.rows ?? 24;
  const xt = new xterm.Terminal({ cols: columns, rows, allowProposedApi: true });
  const term = new FakeTerminal({
    columns,
    rows,
    write: (d) => xt.write(d),
    resize: (c, r) => xt.resize(c, r),
  });
  const io: Io = {
    out: () => undefined,
    err: () => undefined,
    cwd: o.cwd ?? process.cwd(),
    home: o.home ?? HOME,
    now: () => NOW,
    newId: o.newId ?? (() => testId(++ids)),
    env: { LANG: "C.UTF-8", ...(o.env ?? {}) },
    nodeVersion: process.versions.node,
    repo: REPO,
    doctorProbes: PROBES,
    ...(o.transport ? { transport: o.transport } : {}),
    ...(o.fetch ? { fetch: o.fetch } : {}),
  };
  const { app, tui } = startTui({
    terminal: term,
    io,
    given: o.given ?? {},
    options: { ...DEFAULT_OPTIONS, ...(o.options ?? {}) },
    platform: o.platform ?? "linux",
    native: () => undefined,
    ...(o.logCheck ? { logCheck: o.logCheck } : {}),
    ...(o.timers ? { timers: o.timers } : {}),
    ...(o.run ? { run: o.run } : {}),
  });
  const flush = () => new Promise<void>((r) => xt.write("", r));
  // Vitest does not stop a test that has passed its limit: it goes on beside the
  // next one. Its keys are refused from then on, so it acts no further (card
  // GV54, item 14).
  let over = false;
  onTestFinished(() => {
    over = true;
  });
  const send = (key: string) => {
    if (over) throw new Error("the test this terminal was opened in has ended");
    term.send(key);
  };
  const h = {
    app: app as App,
    term,
    /** A command's registry entry, by its name. */
    commandNamed: (name: string): CommandSpec => {
      const spec = REGISTRY.find((s) => s.name === name);
      if (spec === undefined) throw new Error(`no command ${name}`);
      return spec;
    },
    /** The rows as the terminal shows them now, nothing drawn first. */
    async seen(): Promise<string[]> {
      await flush();
      const buf = xt.buffer.active;
      return Array.from(
        { length: xt.rows },
        (_, i) => buf.getLine(buf.viewportY + i)?.translateToString(true) ?? "",
      );
    },
    xt,
    io,
    screen: () => app.top().kind,
    focused: () => app.top().focused?.(),
    overlay: () => app.overlayOnTop()?.kind,
    /** Sends keys, each handled before the next. */
    async press(...keys: string[]) {
      for (const k of keys) {
        send(k);
        await app.settled();
      }
    },
    /** Types text one character at a time. */
    async type(text: string) {
      for (const ch of [...text]) {
        send(ch);
        await app.settled();
      }
    },
    /** Tabs until the focused row is `id`. */
    async focusField(id: string) {
      for (let i = 0; i < 40 && h.focused() !== id; i++) await h.press("\t");
      if (h.focused() !== id) throw new Error(`no field ${id}; focused ${h.focused()}`);
    },
    async resize(c: number, r: number) {
      term.setSize(c, r);
      await app.settled();
    },
    /** The screen as the terminal shows it, one string a row. */
    async frame(): Promise<string[]> {
      await app.settled();
      tui.renderNow(true);
      await flush();
      const buf = xt.buffer.active;
      const out: string[] = [];
      for (let i = 0; i < xt.rows; i++)
        out.push(buf.getLine(buf.viewportY + i)?.translateToString(true) ?? "");
      return out;
    },
    /** The screen now, without waiting for the keys in flight to settle (a call held open, card E8.15e). */
    async frameNow(): Promise<string[]> {
      tui.renderNow(true);
      await flush();
      const buf = xt.buffer.active;
      const out: string[] = [];
      for (let i = 0; i < xt.rows; i++)
        out.push(buf.getLine(buf.viewportY + i)?.translateToString(true) ?? "");
      return out;
    },
    async text(): Promise<string> {
      return (await h.frame()).join("\n");
    },
    /** Every cell that is not plain default text: its colour and attributes. */
    async cells(): Promise<Cell[]> {
      await h.frame();
      const buf = xt.buffer.active;
      const out: Cell[] = [];
      const cell = buf.getNullCell();
      for (let y = 0; y < xt.rows; y++) {
        const line = buf.getLine(buf.viewportY + y);
        if (line === undefined) continue;
        for (let x = 0; x < xt.cols; x++) {
          line.getCell(x, cell);
          const fg = cell.isFgDefault()
            ? "default"
            : cell.isFgRGB()
              ? `#${cell.getFgColor().toString(16).padStart(6, "0").toUpperCase()}`
              : `p${cell.getFgColor()}`;
          const c: Cell = {
            row: y,
            col: x,
            char: cell.getChars(),
            fg,
            bold: cell.isBold() !== 0,
            underline: cell.isUnderline() !== 0,
            inverse: cell.isInverse() !== 0,
            dim: cell.isDim() !== 0,
          };
          if (c.fg !== "default" || c.bold || c.underline || c.inverse || c.dim) out.push(c);
        }
      }
      return out;
    },
    tui,
    ran: () => app.ran.map((r) => r.argv),
    async quit(): Promise<Summary> {
      app.quit();
      return app.done;
    },
  };
  await app.settled();
  return h;
}

export type Harness = Awaited<ReturnType<typeof startHarness>>;

/** A runner whose commands answer when the test says. */
export function byHand() {
  const asked: {
    argv: readonly string[];
    answer: (r?: Partial<RunResult>) => void;
    say: (line: string) => void;
  }[] = [];
  const run: Runner = (argv, _io, say) =>
    new Promise((done) => {
      asked.push({
        argv,
        answer: (r) => done({ argv: [...argv], code: 0, out: "", err: "", calls: [], ...r }),
        say: (line) => say?.(line),
      });
    });
  return { asked, run };
}

/** Lets what was resolved be taken up, without waiting for a command that is held. */
export const turn = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};
