// The terminal's entries looked at before they are timed (card GV59b): each
// pressed once in this process, on the CLI tests' headless terminal over the
// world. An entry says `focus <a field>`, which only the interface itself can
// tell has come; the scout finds the keys that bring it, and what the screen
// shows after each, so that ./terminal.ts can send those keys to a real
// terminal and know when each has been answered. It also times the press with
// no terminal in it, which ranks a group's screens and is never a result.
//
// One JSON order on standard input, one JSON line an entry on standard output.

import type { Io } from "@engram/cli";
import { uuidv7 } from "@engram/cli";
import xterm from "@xterm/headless";
import { startTui } from "../../../cli/src/tui/app.ts";
import { FakeTerminal } from "../../../cli/src/tui/term.ts";
import type { StoreKind } from "../budgets.ts";
import type { Entry } from "../entry.ts";
import { fill, REPO, type World } from "../world.ts";
import { gained, last } from "./log.ts";
import { couldNot, failure, typed } from "./refusals.ts";

/** One thing sent, or a resize, and the screen after it. */
export interface Step {
  send?: string;
  size?: readonly [columns: number, rows: number];
  shows: string;
}
export interface Scouted {
  id: string;
  /** The screen it starts on: nothing is sent before it is there. */
  start: string;
  steps: Step[];
  press: Step;
  /** The screen before the press. */
  was: string;
  /** The store beside the log it was come to with: some screens show what a store alone answers. */
  store?: StoreKind | null;
  /** The press with no terminal in it, drawn. */
  ms: number;
  /** Whether what it and the steps before it do to the log is more than a read. */
  writes: boolean;
  /** What the interface said in its last line in answer to the press, beside what it drew. */
  notice?: string;
  error?: string;
}

const QUIET: Io["doctorProbes"] = {
  "adapter mem0": async () => ["ok", "not probed here"],
  "adapter letta": async () => ["ok", "not probed here"],
};

/** The real interface on a terminal in memory, as the CLI's own tests start it (packages/cli/test/tui/harness.ts, which only vitest can load). */
async function headless(w: World, given: Record<string, string>, screen: string | undefined) {
  const xt = new xterm.Terminal({ cols: 120, rows: 36, allowProposedApi: true });
  const term = new FakeTerminal({
    ...{ columns: 120, rows: 36, write: (d: string) => xt.write(d) },
    resize: (c: number, r: number) => xt.resize(c, r),
  });
  const { app, tui } = startTui({
    ...{ terminal: term, given, platform: "linux", native: () => undefined },
    io: {
      ...{ out: () => undefined, err: () => undefined, cwd: w.dir, home: String(w.values.home) },
      ...{ now: () => new Date().toISOString(), newId: () => uuidv7(), repo: REPO },
      env: { LANG: "C.UTF-8", ...w.env },
      ...{ nodeVersion: process.versions.node, doctorProbes: QUIET },
    },
    options: {
      ...{ noColor: false, highContrast: false, ascii: false, reducedMotion: false },
      ...{ mouse: true, quiet: false, noSaved: true },
      ...(screen === undefined ? {} : { screen }),
    },
  } as Parameters<typeof startTui>[0]);
  const h = {
    tui,
    focused: () => app.top().focused?.(),
    notice: () => (app as unknown as { message?: string }).message,
    press: async (key: string) => {
      term.send(key);
      await app.settled();
    },
    type: async (text: string) => {
      for (const ch of [...text]) await h.press(ch);
    },
    resize: async (c: number, r: number) => {
      term.setSize(c, r);
      await app.settled();
    },
    text: async () => {
      await app.settled();
      tui.renderNow(true);
      await new Promise<void>((r) => xt.write("", r));
      const b = xt.buffer.active;
      return Array.from(
        { length: xt.rows },
        (_, i) => b.getLine(b.viewportY + i)?.translateToString(true) ?? "",
      ).join("\n");
    },
    quit: async () => {
      app.quit();
      await app.done;
    },
  };
  await app.settled();
  return h;
}

async function scout(entry: Entry, w: World, log: string): Promise<Scouted> {
  if (entry.run.by !== "keys") throw new Error(`${entry.id} is no key`);
  const { argv, before, press } = fill(entry.run, w.values);
  const flag = (name: string) => {
    const at = argv.indexOf(`--${name}`);
    return at < 0 ? undefined : (argv[at + 1] as string);
  };
  const given = Object.fromEntries(
    ["db", "policy", "root", "owner"].flatMap((f) =>
      flag(f) === undefined ? [] : [[f, flag(f) as string]],
    ),
  );
  const screen = flag("screen");
  const h = await headless(w, given, screen);
  try {
    const start = await h.text();
    // What is done on the way counts too: a session that granted first is not another's world.
    const seq = last(log);
    const steps: Step[] = [];
    const sent = async (send: string, act: () => Promise<void>) => {
      await act();
      steps.push({ send, shows: await h.text() });
    };
    for (const what of before) {
      const [, kind, rest = ""] = /^(type|focus|size|see) ([\s\S]*)$/.exec(what) ?? [];
      if (kind === "type") await sent(rest, () => h.type(rest));
      else if (kind === "focus") {
        let tabs = "";
        await sent("", async () => {
          for (; tabs.length < 40 && h.focused() !== rest; tabs += "\t") await h.press("\t");
          if (h.focused() !== rest) throw new Error(`no field ${rest}`);
        });
        (steps.at(-1) as Step).send = tabs;
      } else if (kind === "see") {
        for (let i = 0; i < 200 && !(await h.text()).includes(rest); i++)
          await new Promise((r) => setTimeout(r, 50));
        steps.push({ shows: await h.text() });
      } else if (kind === "size") {
        const [columns = 0, rows = 0] = rest.split("x").map(Number);
        await h.resize(columns, rows);
        steps.push({ size: [columns, rows], shows: await h.text() });
      } else await sent(what, () => h.press(what));
    }
    const was = await h.text();
    const size = /^size (\d+)x(\d+)$/.exec(press)?.slice(1).map(Number) as
      | [number, number]
      | undefined;
    const from = performance.now();
    if (size === undefined) await h.press(press);
    else await h.resize(...size);
    h.tui.renderNow();
    const ms = performance.now() - from;
    const shows = await h.text();
    const why = failure(was, shows, entry.answer.fails);
    if (why !== undefined) throw new Error(`the press was refused: ${why}`);
    if (entry.run.group !== "type" && typed(was, shows, press))
      throw new Error("the key was typed into a field, and did nothing else");
    const notice = h.notice();
    if (notice !== undefined && couldNot(notice))
      throw new Error(`the press did nothing: ${notice}`);
    const writes = Object.keys(gained(log, seq)).some((op) => op !== "read" && op !== "lint");
    return {
      ...{ id: entry.id, start, steps, was, ms, writes },
      press: size === undefined ? { send: press, shows } : { size, shows },
      ...(notice === undefined ? {} : { notice }),
    };
  } finally {
    await h.quit().catch(() => undefined);
  }
}

let text = "";
for await (const d of process.stdin) text += String(d);
const order = JSON.parse(text) as { world: World; entries: Entry[]; log: string };
for (const entry of order.entries) {
  let out: unknown;
  try {
    out = await scout(entry, order.world, order.log);
  } catch (e) {
    out = { id: entry.id, error: (e as Error).message.slice(0, 400) };
  }
  process.stdout.write(`${JSON.stringify(out)}\n`);
}
process.exit(0);
