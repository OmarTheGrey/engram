// The terminal interface's entries on a real terminal (card GV59b): `engram
// tui` under a pseudoconsole (ConPTY on Windows, a Unix pty elsewhere) of 120
// by 36, the keys ./scout.ts found sent to it as a terminal sends them, and
// what comes back read as a terminal draws it. A press is timed from its
// writing to the last byte of the first drawing that follows it, and to the
// last byte before the screen is still.
//
// The pseudoconsole draws in frames of its own, so a time here has a floor a
// person sees too: the same press answered by a program that only echoes it
// is measured beside every entry, and nothing is taken off.
import { spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import xterm from "@xterm/headless";
import type { StoreKind } from "../budgets.ts";
import type { Entry } from "../entry.ts";
import { fill } from "../world.ts";
import { type Bench, type Cell, logOf, now, type Outcome, stored, type Taken } from "./bench.ts";
import { enough } from "./enough.ts";
import type { Tracked, Usage } from "./meter.ts";
import type { KeptWorld } from "./prepared.ts";
import { countsOf, environment, killTree, MAIN, probed, probeFolder } from "./processes.ts";
import { ofProcesses } from "./profile.ts";
import { failure } from "./refusals.ts";
import type { Scouted, Step } from "./scout.ts";

type IPty = {
  readonly pid: number;
  onData(cb: (d: string) => void): void;
  onExit(cb: (e: { exitCode: number }) => void): void;
  write(d: string): void;
  resize(columns: number, rows: number): void;
  kill(): void;
};
type PtyModule = {
  spawn(file: string, args: string[], o: Record<string, unknown>): IPty;
};
let loaded: Promise<PtyModule> | undefined;
const pty = () => {
  loaded ??= import("@lydell/node-pty").then(
    (m) => ((m as { default?: PtyModule }).default ?? m) as PtyModule,
  );
  return loaded;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A program under a terminal, each piece of what it draws with when it came. */
export interface Terminal {
  pid: number;
  /** When it was started. */
  from: number;
  send(data: string): void;
  resize(columns: number, rows: number): void;
  /** What was drawn after `since`: when each piece with something to see in it came. */
  drawn(since: number): readonly number[];
  screen(): Promise<string>;
  /** The same with every cell's colour and emphasis: a selection that moves changes no letter. */
  state(): Promise<string>;
  raw(): string;
  /** Its exit code, once it has ended. */
  code(): number | undefined;
  ended: Promise<number>;
  kill(): void;
}

/** A terminal's commands that draw nothing: control sequences but for colours, titles, and moves. */
const ESC = "\\u001b";
const MOVES = new RegExp(
  [
    `${ESC}\\[[0-9;?<>=]*[ -/]*[@-~]`,
    `${ESC}\\][^\\u0007${ESC}]*(?:\\u0007|${ESC}\\\\)`,
    `${ESC}[()][A-Z0-9]`,
    `${ESC}[=>78]`,
    "[\\r\\n]",
  ].join("|"),
  "g",
);

export async function openTerminal(
  w: KeptWorld,
  args: readonly string[],
  more: Readonly<Record<string, string>> = {},
): Promise<Terminal> {
  const p = (await pty()).spawn.bind(await pty());
  const xt = new xterm.Terminal({ cols: 120, rows: 36, allowProposedApi: true, scrollback: 500 });
  const from = now();
  const child = p(process.execPath, [...args], {
    ...{ name: "xterm-256color", cols: 120, rows: 36, cwd: w.world.dir },
    env: { ...environment(w.world, more), TERM: "xterm-256color" },
  });
  const pieces: number[] = [];
  let raw = "";
  let code: number | undefined;
  child.onData((d) => {
    // A cursor hidden or moved and a mode set are nothing to see.
    if (d.replace(MOVES, "") !== "") pieces.push(now());
    raw += d;
    xt.write(d);
  });
  const ended = new Promise<number>((done) =>
    child.onExit((e) => {
      code = e.exitCode;
      done(e.exitCode);
    }),
  );
  return {
    ...{ pid: child.pid, from, ended },
    send: (d) => child.write(d),
    resize: (columns, rows) => {
      xt.resize(columns, rows);
      child.resize(columns, rows);
    },
    drawn: (since) => pieces.filter((at) => at >= since),
    screen: async () => {
      await new Promise<void>((r) => xt.write("", r));
      const b = xt.buffer.active;
      return Array.from(
        { length: xt.rows },
        (_, i) => b.getLine(b.viewportY + i)?.translateToString(true) ?? "",
      ).join("\n");
    },
    state: async () => {
      await new Promise<void>((r) => xt.write("", r));
      const b = xt.buffer.active;
      const cell = b.getNullCell();
      let out = "";
      for (let y = 0; y < xt.rows; y++) {
        const line = b.getLine(b.viewportY + y);
        for (let x = 0; line !== undefined && x < xt.cols; x++) {
          line.getCell(x, cell);
          out += `${cell.getChars()}${cell.getFgColor()},${cell.getBgColor()},${cell.isBold()}${cell.isInverse()}${cell.isUnderline()}${cell.isDim()};`;
        }
      }
      return out;
    },
    raw: () => raw,
    code: () => code,
    kill: () => {
      if (code === undefined) killTree({ pid: child.pid, kill: () => child.kill() });
    },
  };
}

/** Ids, times and counts differ from one run to the next, and the marks of a terminal that has them all from one that has not: a screen's words do not. */
const plain = (text: string) =>
  text
    .split("\n")
    .map((l) =>
      l
        .replace(/[0-9a-f]{4,}(-[0-9a-f]{2,})*/g, "0")
        .replace(/\d+/g, "0")
        .replace(/[^A-Za-z0]+/g, " ")
        .trim(),
    )
    .filter((l) => l !== "");
/** Whether two screens are the same but for that. */
export function alike(a: string, b: string, share = 0.85): boolean {
  const [x, y] = [plain(a), plain(b)];
  const theirs = new Set(y);
  const same = x.filter((l) => theirs.has(l)).length;
  return same >= share * Math.max(x.length, y.length);
}

/** Waits until nothing has been drawn for `ms`. */
async function still(t: Terminal, ms: number): Promise<void> {
  for (;;) {
    const at = t.drawn(0).at(-1) ?? t.from;
    const wait = at + ms - now();
    if (wait <= 0) return;
    await sleep(wait);
  }
}

/** A session that met another's write as it opened the log: the first run's questions, or the store's own words. */
class Held extends Error {}
const HELD = /database is locked|Getting started/;

/** Waits until the screen is what the scout saw, and is still. Its lists may hold a few rows the scout's did not, and the other way. */
async function shows(t: Terminal, is: string, what: string, limitMs: number): Promise<void> {
  const until = now() + limitMs;
  while (!alike(await t.screen(), is, 0.6)) {
    if (t.code() !== undefined) throw new Error(`it ended before ${what}: ${t.raw().slice(-400)}`);
    const screen = await t.screen();
    if (HELD.test(screen) && !HELD.test(is)) throw new Held(`${what}: ${screen}`);
    if (now() > until) throw new Error(`the screen never came to ${what}:\n${screen}`);
    await sleep(15);
  }
  await still(t, 60);
}

async function take(t: Terminal, step: Step, what: string, limitMs: number): Promise<void> {
  if (step.size !== undefined) t.resize(...step.size);
  // A key at a time, as they are typed: sent together, a terminal may take them for a paste.
  else if (step.send !== undefined)
    for (const key of keysOf(step.send)) {
      t.send(key);
      await sleep(8);
    }
  await shows(t, step.shows, what, limitMs);
}
const keysOf = (send: string): string[] => (send.startsWith("\u001b") ? [send] : [...send]);

/** A tenth of the presses, typing, moving and scrolling, are repeated in one session: each changes the screen again. */
const REPEATED = new Set(["type", "down", "up", "wheel", "field-down", "field-up"]);

/** Entries whose press ends the interface. */
const ENDS = new Set(["quit", "quit-now"]);

/** Two pieces further apart than this are two drawings: the pseudoconsole sends a frame every 16 ms or so. */
const FRAME_MS = 25;

export interface Pressed {
  first_ms: number;
  settled_ms: number;
}

/**
 * When a program under a terminal ended. The pseudoconsole's own library says
 * so on Windows a second later, to let the last of the output through, so the
 * system is asked where it can be.
 */
async function gone(t: Terminal, tracked: Tracked): Promise<number> {
  for (const until = now() + 60_000; now() < until; await sleep(1)) {
    const is = await tracked.read();
    if (is === undefined) await t.ended;
    if (is === undefined || is.active === 0) return now();
  }
  throw new Error("it had not ended after 60 s");
}

/** One press: when its first drawing was whole, and when the last thing was drawn before the screen was still. */
async function press(
  t: Terminal,
  step: Step,
  group: string,
  changes: boolean,
  tracked?: Tracked,
  /** A failure's mark the entry says is right (Answer.fails). */
  fails?: string,
): Promise<Pressed> {
  const was = await t.state();
  const text = await t.screen();
  const from = now();
  if (step.size !== undefined) t.resize(...step.size);
  else t.send(step.send as string);
  const until = from + (changes || ENDS.has(group) ? 60_000 : 2_000);
  const over = () => t.code() !== undefined;
  while (t.drawn(from).length === 0 && now() < until && !over()) await sleep(1);
  if (t.drawn(from).length === 0 && !over())
    throw new Error(
      changes
        ? "nothing was drawn within 60 s"
        : "it draws the same screen again, and the pseudoconsole passes on only what changed: nothing reached the terminal",
    );
  await sleep(FRAME_MS + 5);
  // The first thing drawn and what follows it within a frame or so: one drawing.
  const drawing = () => {
    const all = t.drawn(from);
    const end = all.findIndex((at, i) => (all[i + 1] ?? Number.POSITIVE_INFINITY) - at > FRAME_MS);
    return all[end];
  };
  if (ENDS.has(group)) {
    const at = (tracked === undefined ? await t.ended.then(now) : await gone(t, tracked)) - from;
    return { first_ms: at, settled_ms: at };
  }
  if (changes)
    while (!alike(await t.screen(), step.shows, 0.6) && now() < until && !over()) await sleep(5);
  await still(t, 80);
  if (changes && (await t.state()) === was)
    throw new Error(`nothing on the screen changed:\n${await t.screen()}`);
  const why = failure(text, await t.screen(), fails, step.shows);
  if (why !== undefined) throw new Error(`the press was refused: ${why}`);
  const settled = t.drawn(from).at(-1) ?? now();
  return { first_ms: (drawing() ?? settled) - from, settled_ms: settled - from };
}

const ECHO = `process.stdin.setRawMode(true); let n = 0;
process.stdin.on("data", () => { process.stdout.write("\\x1b[H" + String(++n).padEnd(20)); });
process.stdout.write("ready");`;

/** What the terminal alone takes to answer a key: a program that does nothing but write a number. */
export async function floor(w: KeptWorld, n = 30): Promise<number[]> {
  const t = await openTerminal(w, ["-e", ECHO]);
  while (!t.raw().includes("ready")) await sleep(20);
  await still(t, 100);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = await press(t, { send: "a", shows: "" }, "", false);
    out.push(p.first_ms);
    await sleep(20);
  }
  t.kill();
  return out;
}

/** Runs the scout over some entries, in a process of its own. */
export async function scouted(
  w: KeptWorld,
  entries: readonly Entry[],
  store: StoreKind | null,
  heard: (s: Scouted) => void,
): Promise<void> {
  const child = spawn(process.execPath, [join(import.meta.dirname, "scout.ts")], {
    cwd: w.world.dir,
    env: environment(w.world, { NODE_NO_WARNINGS: "1" }),
    stdio: ["pipe", "pipe", "inherit"],
    windowsHide: true,
  });
  const place = { size: w.size, backend: w.backend, store };
  const there = entries.map((e) =>
    e.run.by === "keys" ? { ...e, run: { ...e.run, argv: stored(e.run.argv, place) } } : e,
  );
  child.stdin.end(JSON.stringify({ world: w.world, entries: there, log: logOf(w, "main") }));
  for await (const line of createInterface({ input: child.stdout }))
    if (line.startsWith("{")) heard(JSON.parse(line) as Scouted);
}

/** The presses of a few entries: every session of theirs brought to its screen together, then pressed one after another. */
export async function keys(
  bench: Bench,
  w: KeptWorld,
  cells: readonly Cell[],
  found: ReadonlyMap<string, Scouted>,
  echo: readonly number[],
): Promise<Map<Cell, Outcome>> {
  const out = new Map<Cell, Outcome>();
  const open: Terminal[] = [];
  /** One session of an entry, on its screen. */
  const come = async (cell: Cell, s: Scouted, tries = 0): ReturnType<typeof there> => {
    try {
      return await there(cell, s);
    } catch (e) {
      // Nothing is timed yet: it is started again, the others being open by now.
      if (!(e instanceof Held) || tries === 3) throw e;
      return come(cell, s, tries + 1);
    }
  };
  const there = async (cell: Cell, s: Scouted) => {
    const { argv } = cell.entry.run as Extract<Entry["run"], { by: "keys" }>;
    const t = await openTerminal(w, [MAIN, ...fill(stored(argv, cell), w.world.values)]);
    open.push(t);
    // The queue's screen reads the log for half a minute, and one with a store its files: each session after another's.
    const limit = 240_000;
    await shows(t, s.start, "its start", limit);
    for (const [i, step] of s.steps.entries()) await take(t, step, `step ${i + 1}`, limit);
    await shows(t, s.was, "its screen", limit);
    return { t, tracked: bench.meter.track(t.pid) };
  };
  const pressed = async (
    cell: Cell,
    s: Scouted,
    all: readonly Awaited<ReturnType<typeof come>>[],
  ) => {
    const { group } = cell.entry.run as Extract<Entry["run"], { by: "keys" }>;
    const changes = cell.entry.answer.changes === true;
    const each = REPEATED.has(group) ? Math.ceil(cell.want / sessionsOf(cell)) : 1;
    const presses: Pressed[] = [];
    const spent: Usage[] = [];
    for (const { t, tracked } of all) {
      const from = await tracked.read();
      let n = 0;
      for (; n < each && presses.length < cell.want; n++) {
        const before = await t.state();
        const step = n === 0 ? s.press : { ...s.press, shows: "" };
        const { fails } = cell.entry.answer;
        const p = await press(t, step, group, changes && n === 0, tracked, fails);
        // The end of a list, or of what can be scrolled: the rest would be presses that do nothing.
        if (n > 0 && (await t.state()) === before) break;
        presses.push(p);
        await still(t, 60);
      }
      const to = await tracked.read();
      if (from !== undefined && to !== undefined && n > 0)
        spent.push({ ...to, cpu_ms: (to.cpu_ms - from.cpu_ms) / n });
      t.kill();
      tracked.close();
    }
    return { presses, spent };
  };
  const said = (e: unknown) => (e as Error).message.replace(/\n+/g, " / ").slice(0, 600);
  const taken = (s: Scouted, of: Awaited<ReturnType<typeof pressed>>): Taken => ({
    until: "its first drawing, whole",
    samples_ms: of.presses.map((p) => p.first_ms),
    settled_ms: of.presses.map((p) => p.settled_ms),
    direct_ms: [...echo],
    ...(of.spent.length === 0
      ? {}
      : {
          cost: {
            cpu_ms: of.spent.reduce((a, u) => a + u.cpu_ms, 0) / of.spent.length,
            peak_bytes: Math.max(...of.spent.map((u) => u.peak_bytes)),
          },
        }),
    missing: {
      counts: "a key's own statements are its command's, whose entry has them",
      read_bytes: "the terminal's own bytes would be in it",
    },
    note: `direct_ms is the same terminal answered by a program that only echoes; with no terminal in it the press took ${s.ms.toFixed(1)} ms once`,
  });

  const known = cells.filter((cell) => {
    const s = found.get(cell.entry.id);
    if (s !== undefined && s.error === undefined) return true;
    out.set(cell, { why: `the scout could not come to it: ${s?.error ?? "not scouted"}` });
    return false;
  });
  const of = (cell: Cell) => found.get(cell.entry.id) as Scouted;
  try {
    if (w.used) await w.reset();
    // A first run writes its own log in the home, which the scout does not look at.
    // A server started on the way, or by the press, has the log's writer lease: a second session's does not start.
    const alone = (c: Cell) => {
      const { argv, before } = c.entry.run as Extract<Entry["run"], { by: "keys" }>;
      const serves = before.includes("focus button:start");
      return of(c).writes || serves || !argv.includes("--db");
    };
    const calm = known.filter((c) => !alone(c));
    const sessions = await Promise.all(
      calm.map((c) =>
        Promise.all(
          Array.from({ length: Math.min(sessionsOf(c), c.want) }, () => come(c, of(c))),
        ).catch((e) => said(e)),
      ),
    );
    for (const [i, cell] of calm.entries()) {
      const all = sessions[i];
      if (typeof all === "string" || all === undefined) out.set(cell, { why: String(all) });
      else
        try {
          out.set(cell, { taken: taken(of(cell), await pressed(cell, of(cell), all)) });
        } catch (e) {
          out.set(cell, { why: said(e) });
        }
    }
    // One that writes has the world to itself, as it was made, for each press.
    for (const cell of known.filter(alone))
      try {
        const all: Awaited<ReturnType<typeof pressed>> = { presses: [], spent: [] };
        for (let n = 0; n < Math.min(3, cell.want); n++) {
          await w.reset();
          const one = await pressed(cell, of(cell), [await come(cell, of(cell))]);
          await sleep(300);
          all.presses.push(...one.presses);
          all.spent.push(...one.spent);
        }
        w.used = true;
        out.set(cell, { taken: taken(of(cell), all) });
      } catch (e) {
        w.used = true;
        out.set(cell, { why: said(e) });
      }
  } finally {
    for (const t of open) t.kill();
    await Promise.all(open.map((t) => Promise.race([t.ended, sleep(3000)])));
  }
  return out;
}
/** Sessions of one entry, each pressed once, or a few times for what is repeated. */
const SESSIONS = 5;
/** Beside a store each session reads all its files first: two at a time. */
const sessionsOf = (c: Cell) => (c.store === "files" ? 2 : SESSIONS);

/** The text each lifecycle of the interface is started to. */
const DRAWN: readonly (readonly [RegExp, string])[] = [
  [/start-line/, "command:"],
  [/first-run/, "Welcome"],
  [/./, "Read and explain"],
];

/** The interface started, or stopped; and a server interrupted at its terminal, which on Windows nothing else can do. */
export async function terminalLife(
  bench: Bench,
  w: KeptWorld,
  cell: Cell,
  flight?: Entry,
): Promise<Outcome> {
  const { entry } = cell;
  if (entry.run.by !== "lifecycle") throw new Error(`${entry.id} is no lifecycle`);
  const { argv, phase } = entry.run;
  const tui = argv[0] === "tui";
  const says = tui ? (DRAWN.find(([id]) => id.test(entry.id)) as [RegExp, string])[1] : " on http";
  try {
    if (w.used) await w.reset();
    const up = /\$upstream/.test(JSON.stringify(argv)) ? (await bench.upstream()).url : "";
    const line = [MAIN, ...fill(stored(argv, cell), { ...w.world.values, upstream: up })];
    const once = async (more: Record<string, string> = {}) => {
      const t = await openTerminal(w, line, more);
      const tracked = bench.meter.track(t.pid);
      try {
        let at: number | undefined;
        while (at === undefined) {
          if ((await t.screen()).includes(says) || t.raw().includes(says)) at = t.drawn(0).at(-1);
          else if (t.code() !== undefined) throw new Error(`it ended: ${t.raw().slice(-400)}`);
          else if (now() - t.from > 120_000) throw new Error(`"${says}" was never drawn`);
          else await sleep(2);
        }
        if (phase === "start") {
          const usage = await tracked.read();
          return { ms: at - t.from, usage, from: t.from, pid: t.pid };
        }
        await still(t, 1500);
        const sent = flight === undefined ? [] : await inFlight(t, flight, entry, w);
        const from = now();
        t.send(tui ? "q" : "\u0003");
        const ms = (await gone(t, tracked)) - from;
        const code = await Promise.race([t.ended, sleep(60_000).then(() => -1)]);
        await Promise.all(sent);
        if (code !== 0) throw new Error(`exit ${code}: ${t.raw().slice(-400)}`);
        return { ms, usage: await tracked.read(), from: t.from, pid: t.pid };
      } finally {
        t.kill();
        tracked.close();
        await Promise.race([t.ended, sleep(5000)]);
      }
    };
    const first = cell.exact ? await once() : undefined;
    const all: Awaited<ReturnType<typeof once>>[] = [];
    const samples: number[] = [];
    for (const _ of enough(cell, samples)) {
      const one = await once();
      all.push(one);
      samples.push(one.ms);
    }
    const usage = all.flatMap((a) => (a.usage === undefined ? [] : [a.usage]));
    const mean = (k: keyof Usage) => usage.reduce((n, u) => n + u[k], 0) / usage.length;
    const taken: Taken = {
      until: phase === "start" ? `"${says}" on the screen` : "the process's end",
      samples_ms: samples,
      ...(first === undefined ? {} : { cold_ms: [first.ms] }),
      ...(usage.length === 0 || phase === "stop"
        ? {}
        : {
            cost: {
              ...{ cpu_ms: mean("cpu_ms"), processes: mean("processes") },
              ...{ read_bytes: mean("read_bytes"), written_bytes: mean("written_bytes") },
              peak_bytes: Math.max(...usage.map((u) => u.peak_bytes)),
              tree_peak_bytes: Math.max(...usage.map((u) => u.tree_peak_bytes)),
            },
          }),
      note: "under a pseudoconsole, whose own start is in it",
      ...(phase === "stop"
        ? { missing: { cost: "a process's cost is counted whole, its start in it" } }
        : {}),
    };
    if (cell.detail && phase === "start") {
      // Ended by a key, so that the probes write what they saw: its stop is in them.
      const quit = async (more: Record<string, string>) => {
        const t = await openTerminal(w, line, more);
        while (!(await t.screen()).includes(says))
          if (t.code() === undefined) await sleep(10);
          else throw new Error(`the counted run ended: ${t.raw().slice(-400)}`);
        await still(t, 200);
        t.send(entry.id.includes("start-line") ? "quit\r" : "\u0003");
        await sleep(300);
        t.send("\u0003");
        await Promise.race([t.ended, sleep(20_000)]);
        t.kill();
        return { from: t.from, pid: t.pid };
      };
      const counted = probeFolder(join(bench.scratch, "count"));
      await quit(probed({ dir: counted.dir, count: true, whole: true }));
      if (counted.counts().length > 0)
        taken.counts = countsOf(counted.counts(), cell.backend === "postgres");
      const folder = probeFolder(join(bench.scratch, "profile"));
      const p = await quit(probed({ dir: folder.dir, profile: true, whole: true }));
      if (folder.profiles().some((x) => x.pid === p.pid))
        taken.breakdown = ofProcesses(performance.timeOrigin + p.from, folder.profiles(), p.pid);
    }
    w.used = true;
    return { taken };
  } catch (e) {
    w.used = true;
    return { why: (e as Error).message.replace(/\s+/g, " ").slice(0, 600) };
  }
}

/** Sends a stop's requests and waits for one to be answered: the rest have reached the server by then. */
async function inFlight(t: Terminal, flight: Entry, entry: Entry, w: KeptWorld) {
  const { http } = await import("./wire.ts");
  const url = / on (http[^\s,;]+)/.exec(t.raw())?.[1];
  if (url === undefined || flight.run.by !== "request" || entry.run.by !== "lifecycle")
    throw new Error("no server to send to");
  const { run } = flight;
  const sent = Array.from({ length: entry.run.flight?.requests ?? 0 }, () => {
    const { method, path, body } = fill(run, w.world.values) as typeof run;
    return http(new URL(url).origin, {
      ...{ method, path },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }).catch(() => undefined);
  });
  await Promise.race(sent);
  return sent;
}
