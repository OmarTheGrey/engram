// What times an entry (card GV59b), by the surface it is on: a command in a
// process of its own, a route of a running server, a tool of a running MCP
// session, a call in a process, a server's start and stop. The terminal's
// keys are ./terminal.ts and the console's pages ./console.ts.
//
// Rules every driver keeps:
//
// - An answer ../judge.ts finds wrong ends the cell: it is refused, with why,
//   and has no time.
// - The runs that are timed carry no counter. What they cost is read from
//   outside (./meter.ts); what is counted and profiled is another run.
// - Nothing else of the harness runs while a sample is taken, and one server
//   at a time is up.
// - The world is as it was made before an entry that uses something up, and
//   after one: put back in the same place between its samples.
import { type ChildProcess, spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { BUDGETS } from "../budgets.ts";
import type { Entry, Json, Log, Server } from "../entry.ts";
import { asData, type Got, wrong } from "../judge.ts";
import type { Upstream } from "../upstream.ts";
import { fill, type Values } from "../world.ts";
import type { CallOrder, CallResult } from "./call-host.ts";
import { gained, last, visited } from "./log.ts";
import type { Meter, Tracked, Usage } from "./meter.ts";
import type { KeptWorld } from "./prepared.ts";
import {
  type Control,
  countsOf,
  type Ended,
  ended,
  environment,
  killTree,
  launch,
  probed,
  probeFolder,
} from "./processes.ts";
import { breakdown, ofProcesses, type Profile } from "./profile.ts";
import type { Breakdown, Cost, Counts, Place } from "./samples.ts";
import { percentile } from "./stats.ts";
import { greet, HELLO, http, overHttp, type Session } from "./wire.ts";

/** One entry at one place, and how many samples it is given: `want`, or what `seconds` allow, `least` at any rate. */
export interface Cell extends Place {
  key: string;
  entry: Entry;
  want: number;
  least: number;
  seconds: number;
  /** Whether it is counted and profiled too, after it is timed. */
  detail: boolean;
  /** Whether it is given every sample it wants, however sure its verdict is by then. */
  exact?: boolean;
}

/** What the drivers share. */
export interface Bench {
  meter: Meter;
  control: Control;
  /** A folder for what probes write. */
  scratch: string;
  upstream(): Promise<Upstream>;
  say(s: string): void;
}

/** What a driver measured of one cell. */
export interface Taken {
  until: string;
  samples_ms: number[];
  cold_ms?: number[];
  first_ms?: number[];
  settled_ms?: number[];
  direct_ms?: number[];
  cost?: Cost;
  counts?: Counts;
  breakdown?: Breakdown;
  missing?: Record<string, string>;
  note?: string;
}
/**
 * What became of a cell. `look` counts and profiles it: runs that are never a
 * time, so the harness does those of several cells beside each other, after
 * they are all timed.
 */
export type Outcome = { taken: Taken; look?: () => Promise<void> } | { why: string };

export const now = () => performance.now();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DANA_LOG = { main: "db", plain: "plainDb", shred: "shredDb", erased: "erasedDb" } as const;
export const logOf = (w: KeptWorld, log: Log) => String(w.world.values[DANA_LOG[log]]);

/** Whether each sample wants the world as it was made. */
export const uses = (e: Entry) => e.fresh || e.before.length > 0;

/** A command line in a workspace with no store: `--root` and its folder left out. */
export const stored = (argv: readonly string[], place: Place): string[] => {
  const out = [...argv];
  const at = out.indexOf("--root");
  if (place.store === "none" && at >= 0) out.splice(at, 2);
  return out;
};

/** A sample this slow is taken three times and no more: a minute of one entry is another ten entries. */
const SLOW_MS = 5000;
/** Samples after which a median far past its limit has decided the row, whatever more would say. */
const CERTAIN = 5;

/**
 * The more samples until enough, `taken` being those there are: `want` of
 * them, or the time is up and `least` are there. Fewer when they are slow, or
 * when half of five lie past one and a half times the limit, which no more
 * samples would bring under it; a cell that is `exact` gets them all.
 */
export function* enough(
  cell: Pick<Cell, "want" | "least" | "seconds" | "entry" | "exact">,
  taken: readonly number[],
): Generator<number> {
  const until = now() + cell.seconds * 1000;
  const limits = BUDGETS[cell.entry.class].limits as Record<string, number>;
  const limit = limits.p95_ms ?? limits.p50_ms;
  for (let i = 0; i < cell.want && (i < cell.least || now() < until); i++) {
    const middle = taken.length < 3 ? 0 : percentile(taken, 0.5);
    if (middle > SLOW_MS) return;
    if (!cell.exact && limit !== undefined && taken.length >= CERTAIN && middle > 1.5 * limit)
      return;
    yield i;
  }
}
const slow = (samples: readonly number[]) =>
  samples.length > 0 && percentile(samples, 0.5) > SLOW_MS;

/** Whether an entry's further runs can be beside others': it leaves the world as it is, and asks no server. */
const apart = (cell: Cell) =>
  !uses(cell.entry) && cell.entry.server === null && cell.backend !== "postgres";
let looks = 0;

/** Whether a breakdown is owed: a cell over a tenth of its budget, or one with no limit that a person would see. */
export function owed(cell: Cell, samples: readonly number[]): boolean {
  if (!cell.detail || samples.length === 0) return false;
  const limits = BUDGETS[cell.entry.class].limits as Record<string, number>;
  const limit = limits.p95_ms ?? limits.p50_ms ?? 500;
  return percentile(samples, 0.5) > limit / 10;
}

const said = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 400);
class Wrong extends Error {}
const refusal = (e: unknown) => (e instanceof Error ? said(e.message) : String(e));

/** Whether an answer is a deny, wherever its route or its call puts the decision. */
function denied(answer: unknown): boolean {
  const { decision, event, isError } = (answer ?? {}) as Record<string, unknown>;
  return (
    decision === "deny" ||
    (event as { decision?: unknown } | undefined)?.decision === "deny" ||
    isError === true
  );
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/** What samples cost each, from what the meter read of each. */
function costOf(all: readonly (Usage | undefined)[], sent: readonly number[]): Cost {
  const of = all.filter((u): u is Usage => u !== undefined);
  const bytes = sent.length === 0 ? {} : { sent_bytes: Math.round(mean(sent)) };
  if (of.length === 0) return bytes;
  const each = (k: keyof Usage) => mean(of.map((u) => u[k]));
  return {
    cpu_ms: Math.round(each("cpu_ms") * 100) / 100,
    peak_bytes: Math.max(...of.map((u) => u.peak_bytes)),
    tree_peak_bytes: Math.max(...of.map((u) => u.tree_peak_bytes)),
    ...{
      read_bytes: Math.round(each("read_bytes")),
      written_bytes: Math.round(each("written_bytes")),
    },
    processes: Math.round(each("processes") * 100) / 100,
    ...bytes,
  };
}

/** Between two readings of one process: what `n` calls cost it each. */
function between(
  a: Usage | undefined,
  b: Usage | undefined,
  n: number,
  sent: readonly number[],
): Cost {
  if (a === undefined || b === undefined) return costOf([], sent);
  const each = (k: "cpu_ms" | "read_bytes" | "written_bytes" | "processes") => (b[k] - a[k]) / n;
  return {
    cpu_ms: Math.round(each("cpu_ms") * 100) / 100,
    ...{ peak_bytes: b.peak_bytes, tree_peak_bytes: b.tree_peak_bytes },
    ...{
      read_bytes: Math.round(each("read_bytes")),
      written_bytes: Math.round(each("written_bytes")),
    },
    processes: Math.round(each("processes") * 100) / 100,
    ...costOf([], sent),
  };
}

const NO_VISITS =
  "node:sqlite gives no count of the rows a statement reads; `scans` counts the statements whose plan walks a table or an index";
const NO_WARM_VISITS =
  "Postgres adds a session's reads to its count when the session ends or is long idle, so a running server's cannot be told apart";
const missingOf = (bench: Bench, cell: Cell, more: Record<string, string> = {}) => ({
  ...(bench.meter.missing === undefined ? {} : { cost: bench.meter.missing }),
  ...(cell.backend === "sqlite" ? { rows_visited: NO_VISITS } : {}),
  ...more,
});

/** The servers a cell needs and the harness has up: one at a time. */
class Up {
  private held:
    | { key: string; url: string; pid: number; child: ChildProcess; tracked: Tracked; out: string }
    | undefined;
  private readonly bench: Bench;
  constructor(bench: Bench) {
    this.bench = bench;
  }

  /** The address of a running `server`, started when it is not the one that is up. */
  async server(
    w: KeptWorld,
    server: Server,
    cell: Cell,
    own: Values,
    detail: boolean,
    main?: string,
  ) {
    const argv = main === undefined ? stored(server.argv, cell) : [...server.argv];
    const key = JSON.stringify([w.world.dir, argv, detail, main]);
    if (this.held?.key === key) return this.held;
    await this.stop();
    const env = probed({
      pipe: this.bench.control.path,
      ...(detail ? { count: true, profile: true } : {}),
    });
    const child = launch(w.world, fill(argv, own), env, main);
    child.stdin?.on("error", () => undefined);
    const tracked = this.bench.meter.track(child.pid as number);
    let out = "";
    const url = await new Promise<string>((done, fail) => {
      const hear = (d: Buffer) => {
        out += d.toString("utf8");
        const line = out.split("\n").find((l) => / on http\S+/.test(l));
        if (line !== undefined && new RegExp(server.ready).test(out))
          done(/ on (http[^\s,;]+)/.exec(line)?.[1] ?? "");
      };
      child.stdout?.on("data", hear);
      child.stderr?.on("data", hear);
      child.once("exit", (code) => fail(new Error(`the server ended with ${code}: ${said(out)}`)));
      setTimeout(
        () => fail(new Error(`the server was not ready after 120 s: ${said(out)}`)),
        120_000,
      ).unref();
    });
    this.held = { key, url, pid: child.pid as number, child, tracked, out };
    await still(tracked);
    return this.held;
  }

  /** Stops the server that is up, as an interrupt would, and waits for its end. */
  async stop(): Promise<void> {
    const held = this.held;
    this.held = undefined;
    if (held === undefined) return;
    if (held.child.exitCode === null) {
      const gone = new Promise<void>((done) => held.child.once("exit", () => done()));
      await Promise.race([this.bench.control.ask(held.pid, "stop"), sleep(2000)]).catch(
        () => undefined,
      );
      const timer = setTimeout(() => killTree(held.child), 20_000);
      await gone;
      clearTimeout(timer);
    }
    held.tracked.close();
  }
}

/** Waits until a process has stopped working on what its start left it to do (a server's first adoption pass). */
async function still(tracked: Tracked): Promise<void> {
  let was = await tracked.read();
  if (was === undefined) {
    await sleep(2000);
    return;
  }
  for (let quiet = 0, i = 0; quiet < 3 && i < 600; i++) {
    await sleep(100);
    const is = await tracked.read();
    if (is === undefined) return;
    quiet = is.cpu_ms - was.cpu_ms < 5 ? quiet + 1 : 0;
    was = is;
  }
}

/** A host a warm entry is asked of: a server, a session, or both. */
interface Host {
  pids: readonly number[];
  tracked: readonly Tracked[];
  ask(entry: Entry): Promise<Asked[]>;
  close(): Promise<void>;
}
interface Asked {
  ms: number;
  first_ms?: number;
  bytes: number;
  got: Got;
  refused: boolean;
  status?: number;
}

/** The world's values with the addresses an entry names. */
async function valuesOf(
  bench: Bench,
  w: KeptWorld,
  entry: Entry,
  server?: string,
): Promise<Values> {
  const own: Record<string, Json> = { ...(w.world.values as Record<string, Json>) };
  if (/\$upstream/.test(JSON.stringify([entry.run, entry.server])))
    own.upstream = (await bench.upstream()).url;
  if (server !== undefined) own.server = server;
  return own;
}

/** Opens what a request or an MCP call is asked of. */
async function hostOf(
  bench: Bench,
  up: Up,
  w: KeptWorld,
  cell: Cell,
  detail: boolean,
): Promise<Host> {
  const { entry } = cell;
  let own = await valuesOf(bench, w, entry);
  const server =
    entry.server === null ? undefined : await up.server(w, entry.server, cell, own, detail);
  if (server === undefined) await up.stop();
  else own = { ...own, server: server.url };
  const pids = server === undefined ? [] : [server.pid];
  const tracked = server === undefined ? [] : [server.tracked];
  const origin = server === undefined ? "" : new URL(server.url).origin;

  let session: Session | undefined;
  let child: ChildProcess | undefined;
  if (entry.run.by === "mcp" && entry.run.transport === "http")
    session = await overHttp((server as { url: string }).url);
  else if (entry.run.by === "mcp") {
    const env = probed({
      pipe: bench.control.path,
      ...(detail ? { count: true, profile: true } : {}),
    });
    child = launch(w.world, fill(stored(entry.run.argv, cell), own), {
      ...env,
      ...fill(entry.env, own),
    });
    const own_ = bench.meter.track(child.pid as number);
    session = await greet(child);
    pids.push(child.pid as number);
    tracked.push(own_);
    await still(own_);
  }

  const request = async (e: Entry): Promise<Asked[]> => {
    if (e.run.by !== "request") throw new Error(`${e.id} is no request`);
    const one = async (): Promise<Asked> => {
      // Filled for each, so that an item sent twice has two ids.
      const { method, path, body, headers } = fill(e.run, own) as typeof e.run & { by: "request" };
      const a = await http(origin, {
        ...{ method, path },
        ...(headers === undefined ? {} : { headers: { ...headers } }),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = asData(a.text);
      return {
        ...{ ms: a.ms, first_ms: a.first_ms, bytes: a.bytes, status: a.status },
        ...{ got: { text: a.text, data }, refused: denied(data) },
      };
    };
    return Promise.all(Array.from({ length: e.run.together ?? 1 }, one));
  };
  const mcp = async (e: Entry): Promise<Asked[]> => {
    if (e.run.by !== "mcp" || session === undefined) throw new Error(`${e.id} is no MCP request`);
    const { method, params, first = [] } = fill(e.run, own);
    const to = session;
    const tool = async (name: string, args: Json) => {
      type Said = {
        content?: { text?: string }[];
        isError?: boolean;
        structuredContent?: Record<string, Json>;
      };
      const call = (a: Json) => to.ask("tools/call", { name, arguments: a });
      let a = await call(args);
      let { ms, bytes } = a;
      let r = a.result as Said;
      if (r.structuredContent?.outcome === "plan") {
        const confirm = r.structuredContent.confirm as Json;
        a = await call({ ...(args as Record<string, Json>), confirm });
        ms += a.ms;
        bytes += a.bytes;
        r = a.result as Said;
      }
      const text = (r.content ?? []).map((c) => c.text ?? "").join("\n");
      const data = r.structuredContent;
      return { ms, bytes, got: { text, data }, refused: r.isError === true || denied(data) };
    };
    for (const f of first) await tool(f.name, f.arguments);
    if (method === "tools/call") {
      const p = params as { name: string; arguments: Json };
      return [await tool(p.name, p.arguments)];
    }
    const a = await to.ask(method, method === "initialize" ? HELLO : (params as Json | undefined));
    const r = a.result as Record<string, Json>;
    const data =
      method === "initialize"
        ? {
            ...(r.serverInfo as Record<string, Json>),
            ...{ instructions: r.instructions ?? null, capabilities: r.capabilities ?? null },
          }
        : r;
    return [
      { ms: a.ms, bytes: a.bytes, got: { text: JSON.stringify(data), data }, refused: false },
    ];
  };
  return {
    ...{ pids, tracked },
    ask: (e) => (e.run.by === "request" ? request(e) : mcp(e)),
    close: async () => {
      if (child === undefined) return;
      const gone = new Promise<void>((done) => child?.once("exit", () => done()));
      child.stdin?.end();
      const timer = setTimeout(() => killTree(child as ChildProcess), 20_000);
      if (child.exitCode === null) await gone;
      clearTimeout(timer);
      tracked.at(-1)?.close();
    },
  };
}

/** Throws unless every answer is what the entry says is right; `appended` when the events were looked at. */
function judge(entry: Entry, all: readonly Asked[], appended?: Record<string, number>): void {
  for (const a of all) {
    if (entry.run.by === "request" && a.status !== (entry.run.status ?? 200))
      throw new Wrong(`status ${a.status}: ${said(a.got.text)}`);
    if (a.refused !== entry.refused)
      throw new Wrong(
        `${a.refused ? "it was refused" : "it was not refused"}: ${said(a.got.text)}`,
      );
    // The events are the last answer's to judge, once for all of them.
    const blind = { ...entry, answer: { ...entry.answer, appends: {} } };
    const why = wrong(appended === undefined ? blind : entry, {
      ...a.got,
      ...(appended === undefined ? {} : { appended }),
    });
    if (why !== undefined) throw new Wrong(`${why}: ${said(a.got.text)}`);
  }
}

/** Ten guards a second is what a server admits of one actor by default, and every surface asks as one. */
const PACE_MS = 105;
let guarded = 0;
/** Waits until `n` more guards are admitted, so that a guard timed is one that was decided. */
async function paced(entry: Entry, n: number): Promise<void> {
  if (entry.class !== "guard" && entry.class !== "gateway") return;
  const wait = guarded - now();
  if (wait > 0) await sleep(wait);
  guarded = now() + PACE_MS * n;
}

/** Runs what an entry says to run first, each a command of its own. */
async function before(w: KeptWorld, entry: Entry, place: Place): Promise<void> {
  for (const argv of entry.before) {
    const from = now();
    const r = await ended(launch(w.world, fill(stored(argv, place), w.world.values)), from);
    if (r.code !== 0) throw new Error(`before it, engram ${argv.join(" ")}: ${said(r.err)}`);
  }
}

/** Asks one entry once and judges it, its events looked at. */
async function askOnce(w: KeptWorld, host: Host, entry: Entry): Promise<Asked[]> {
  const log = logOf(w, entry.log);
  const looks = entry.answer.appends !== undefined;
  const was = looks ? last(log) : 0;
  await paced(entry, entry.run.by === "request" ? (entry.run.together ?? 1) : 1);
  const all = await host.ask(entry);
  judge(entry, all, looks ? gained(log, was) : undefined);
  return all;
}

/** Counts one call and profiles a few, on a host started with counters. */
async function detailOf(bench: Bench, w: KeptWorld, host: Host, cell: Cell, taken: Taken) {
  const { entry } = cell;
  const each = <T>(op: Parameters<Control["ask"]>[1]) =>
    Promise.all(host.pids.map((pid) => bench.control.ask(pid, op) as Promise<T>));
  // One run is counted and profiled together when a second would cost a world or a minute.
  const single = uses(entry) || slow(taken.samples_ms);
  if (!single) await askOnce(w, host, entry);
  await each("reset");
  if (single) await each("profile");
  let ms = mean((await host.ask(entry)).map((a) => a.ms));
  taken.counts = countsOf(await each("report"), cell.backend === "postgres");
  if (single) {
    taken.breakdown = warmBreakdown(await each<Profile>("profiled"), ms, 1);
    return;
  }
  if (!owed(cell, taken.samples_ms)) return;
  await each("profile");
  const until = now() + 400;
  let n = 0;
  ms = 0;
  do {
    await paced(entry, 1);
    ms += Math.max(...(await host.ask(entry)).map((a) => a.ms));
    n++;
  } while (now() < until && n < 200);
  taken.breakdown = warmBreakdown(await each<Profile>("profiled"), ms, n);
}

/** One call's part of the profiles of the processes that answered `n` of them in `ms`: what no process worked is waiting. */
function warmBreakdown(profiles: readonly Profile[], ms: number, n: number): Breakdown {
  const causes: Record<string, number> = {};
  const all = profiles.map((p) => breakdown(p));
  let busy = 0;
  for (const b of all)
    for (const [k, v] of Object.entries(b.causes)) {
      if (k === "waiting") continue;
      causes[k] = (causes[k] ?? 0) + v / n;
      busy += v;
    }
  causes.waiting = Math.max(0, ms - busy) / n;
  const part = (of: "top" | "under", most: number) =>
    all
      .flatMap((b) => b[of])
      .sort((a, b) => b.ms - a.ms)
      .slice(0, most)
      .map((t) => ({ at: t.at, ms: t.ms / n }));
  return { wall_ms: ms / n, causes, top: part("top", 6), under: part("under", 8) };
}

/** The drivers over one harness's servers. */
export function drivers(bench: Bench) {
  const up = new Up(bench);

  /** The world as it was made, no server on it. */
  const fresh = async (w: KeptWorld) => {
    await up.stop();
    await w.reset();
  };
  const ready = async (w: KeptWorld) => {
    if (w.used) await fresh(w);
  };
  /** After an entry: the world wants putting back when its log gained more than reads since `seq`. */
  const leave = (w: KeptWorld, entry: Entry, seq: number) => {
    const ops = Object.keys(gained(logOf(w, entry.log), seq));
    if (uses(entry) || ops.some((op) => op !== "read")) w.used = true;
  };

  /** Routes and tools of one host that use nothing up: all timed on it, then all counted on another. */
  async function warm(w: KeptWorld, cells: readonly Cell[]): Promise<Map<Cell, Outcome>> {
    const out = new Map<Cell, Outcome>();
    await ready(w);
    let host = await hostOf(bench, up, w, cells[0] as Cell, false);
    try {
      for (const cell of cells) {
        const { entry } = cell;
        const log = logOf(w, entry.log);
        try {
          const looks = entry.answer.appends !== undefined;
          const read = () => Promise.all(host.tracked.map((t) => t.read()));
          let was = looks ? last(log) : 0;
          let readings = await read();
          const first = await askOnce(w, host, entry);
          const cold = first.map((a) => a.ms);
          const samples: Asked[] = [];
          if (slow(cold)) samples.push(...first);
          else {
            for (let i = 0; i < 2 && (cold[0] as number) < 1000; i++) await askOnce(w, host, entry);
            was = looks ? last(log) : 0;
            readings = await read();
          }
          const direct = await directly(bench, entry, w);
          const times: number[] = samples.map((a) => a.ms);
          for (const _ of enough(cell, times)) {
            await paced(entry, entry.run.by === "request" ? (entry.run.together ?? 1) : 1);
            const got = await host.ask(entry);
            judge(entry, got);
            // The answers themselves are not kept: a long one, a hundred times, is memory.
            samples.push(...got.map((a) => ({ ...a, got: { text: "" } })));
            times.push(...got.map((a) => a.ms));
          }
          const after = await Promise.all(host.tracked.map((t) => t.read()));
          const appended = looks ? gained(log, was) : {};
          for (const [op, least] of Object.entries(entry.answer.appends ?? {})) {
            const owes =
              least *
              (samples.length / (entry.run.by === "request" ? (entry.run.together ?? 1) : 1));
            if ((appended[op] ?? 0) < owes)
              throw new Wrong(
                `the log gained ${appended[op] ?? 0} ${op} for ${samples.length} calls`,
              );
          }
          const sent = samples.map((a) => a.bytes);
          const costs = host.tracked.map((_t, i) =>
            between(readings[i], after[i], samples.length, sent),
          );
          const total = (k: "cpu_ms" | "read_bytes" | "written_bytes") =>
            costs.some((c) => c[k] === undefined)
              ? {}
              : { [k]: costs.reduce((n, c) => n + (c[k] as number), 0) };
          const cost: Cost = {
            ...costs.at(-1),
            ...total("cpu_ms"),
            ...total("read_bytes"),
            ...total("written_bytes"),
          };
          out.set(cell, {
            taken: {
              until: "the last byte of the answer",
              samples_ms: samples.map((a) => a.ms),
              ...(slow(cold) ? {} : { cold_ms: cold }),
              ...(samples[0]?.first_ms === undefined
                ? {}
                : { first_ms: samples.map((a) => a.first_ms as number) }),
              ...(direct === undefined ? {} : { direct_ms: direct }),
              cost,
              missing: missingOf(
                bench,
                cell,
                cell.backend === "postgres" ? { rows_visited: NO_WARM_VISITS } : {},
              ),
            },
          });
        } catch (e) {
          out.set(cell, { why: refusal(e) });
          if (!(e instanceof Wrong)) {
            // The host may be gone with it: the next is asked of another.
            await host.close().catch(() => undefined);
            await up.stop();
            host = await hostOf(bench, up, w, cell, false);
          }
        }
      }
    } finally {
      await host.close().catch(() => undefined);
    }
    const wanted = cells.filter((c) => c.detail && "taken" in (out.get(c) ?? {}));
    if (wanted.length > 0) {
      const counting = await hostOf(bench, up, w, wanted[0] as Cell, true);
      try {
        for (const cell of wanted) {
          const { taken } = out.get(cell) as { taken: Taken };
          await detailOf(bench, w, counting, cell, taken).catch((e) => {
            taken.missing = { ...taken.missing, counts: `the counted run failed: ${refusal(e)}` };
          });
        }
      } finally {
        await counting.close().catch(() => undefined);
      }
    }
    await up.stop();
    // A write that is no read leaves the world other than it was, for the next.
    w.used = true;
    return out;
  }

  /**
   * Routes and tools of one host that each use something up: every sample of
   * all of them on the world as it was made, one after another on the same
   * host, warmed by guards and the health route first. One that another
   * spoils is measured again with the world to itself.
   */
  async function spent(w: KeptWorld, cells: readonly Cell[]): Promise<Map<Cell, Outcome>> {
    const out = new Map<Cell, Outcome>();
    const taken = new Map<Cell, { asked: Asked[]; usage: Cost[] }>();
    const alone: Cell[] = [];
    // What rewrites the log or takes from it comes last, so that the others meet the world as it was made.
    const heavy = (c: Cell) =>
      (c.entry.class === "whole" ? 1 : 0) +
      (/erase|seal|rollup|rebuild|rotate/.test(c.entry.id) ? 2 : 0);
    let left = [...cells].sort((a, b) => heavy(a) - heavy(b));
    const pass = async (
      all: readonly Cell[],
      detail: boolean,
      each: (c: Cell, h: Host) => Promise<void>,
    ) => {
      await fresh(w);
      for (const c of all) await before(w, c.entry, c);
      const host = await hostOf(bench, up, w, all[0] as Cell, detail);
      try {
        await warmed(host, all[0] as Cell);
        for (const c of all) await each(c, host);
      } finally {
        await host.close().catch(() => undefined);
        await up.stop();
      }
    };
    const sample = async (c: Cell, host: Host) => {
      const was = await Promise.all(host.tracked.map((t) => t.read()));
      const asked = await askOnce(w, host, c.entry);
      const is = await Promise.all(host.tracked.map((t) => t.read()));
      const of = taken.get(c) ?? { asked: [], usage: [] };
      of.asked.push(...asked.map((a) => ({ ...a, got: { text: "" } })));
      of.usage.push(
        between(
          was[0],
          is[0],
          1,
          asked.map((a) => a.bytes),
        ),
      );
      taken.set(c, of);
    };
    const want = cells[0]?.want ?? 1;
    for (let i = 0; i < want && left.length > 0; i++)
      await pass(left, false, async (c, host) => {
        try {
          await sample(c, host);
        } catch (e) {
          left = left.filter((x) => x !== c);
          taken.delete(c);
          if (cells.length > 1) alone.push(c);
          else out.set(c, { why: refusal(e) });
        }
      }).catch((e) => {
        for (const c of left.filter((x) => !taken.has(x))) out.set(c, { why: refusal(e) });
        left = left.filter((x) => taken.has(x));
      });
    const finish = async (c: Cell) => {
      const { asked, usage } = taken.get(c) as { asked: Asked[]; usage: Cost[] };
      const average = (k: "cpu_ms" | "read_bytes" | "written_bytes") =>
        usage.some((u) => u[k] === undefined)
          ? {}
          : { [k]: mean(usage.map((u) => u[k] as number)) };
      const t: Taken = {
        until: "the last byte of the answer",
        samples_ms: asked.map((a) => a.ms),
        cost: {
          ...average("cpu_ms"),
          ...average("read_bytes"),
          ...average("written_bytes"),
          ...(usage[0]?.peak_bytes === undefined
            ? {}
            : { peak_bytes: Math.max(...usage.map((u) => u.peak_bytes ?? 0)) }),
          sent_bytes: Math.round(mean(asked.map((a) => a.bytes))),
        },
        missing: missingOf(bench, c, cell_(c)),
        note: "each sample on the world as it was made, in a process warmed by other calls",
      };
      out.set(c, { taken: t });
      return t;
    };
    const cell_ = (c: Cell): Record<string, string> =>
      c.backend === "postgres" ? { rows_visited: NO_WARM_VISITS } : {};
    for (const c of left) await finish(c);
    const wanted = left.filter((c) => c.detail);
    if (wanted.length > 0)
      await pass(wanted, true, async (c, host) => {
        const { taken: t } = out.get(c) as { taken: Taken };
        await detailOf(bench, w, host, c, t).catch((e) => {
          t.missing = { ...t.missing, counts: `the counted run failed: ${refusal(e)}` };
        });
      }).catch((e) => bench.say(`the counted pass failed: ${refusal(e)}`));
    for (const c of alone) for (const [k, v] of await spent(w, [c])) out.set(k, v);
    w.used = true;
    return out;
  }

  /** Other calls first, so that a process asked once is a warm one: what every surface does before anything else. */
  async function warmed(host: Host, cell: Cell): Promise<void> {
    const { run } = cell.entry;
    for (let i = 0; i < 3; i++)
      await host
        .ask({
          ...cell.entry,
          run:
            run.by === "request"
              ? { by: "request", method: "GET", path: "/api/v1/health" }
              : {
                  ...(run as Extract<Entry["run"], { by: "mcp" }>),
                  method: "tools/list",
                  params: {},
                  first: [],
                },
        })
        .catch(() => undefined);
  }

  /** Each sample is a server's first request since it started. */
  async function firsts(w: KeptWorld, cell: Cell): Promise<Outcome> {
    await ready(w);
    const samples: number[] = [];
    try {
      for (const _ of enough(cell, samples)) {
        await up.stop();
        const host = await hostOf(bench, up, w, cell, false);
        samples.push(...(await askOnce(w, host, cell.entry)).map((a) => a.ms));
        await host.close();
      }
      await up.stop();
      return { taken: { until: "the last byte of the answer", samples_ms: samples } };
    } catch (e) {
      return { why: refusal(e) };
    }
  }

  /** A command, or a hook's call, from its launch to its end. */
  async function command(w: KeptWorld, cell: Cell): Promise<Outcome> {
    const { entry } = cell;
    if (entry.run.by !== "process") throw new Error(`${entry.id} is no command`);
    const { run } = entry;
    const log = logOf(w, entry.log);
    try {
      await ready(w);
      const seq = last(log);
      const once = async (more: Record<string, string> = {}, judged = true, beside = false) => {
        if (uses(entry) && w.used) await fresh(w);
        await before(w, entry, cell);
        let own = await valuesOf(bench, w, entry);
        if (entry.server !== null) {
          const { url } = await up.server(w, entry.server, cell, own, false);
          own = { ...own, server: url };
        } else if (!beside) await up.stop();
        const { argv, stdin } = fill({ ...run, argv: stored(run.argv, cell) }, own);
        const looks = judged && entry.answer.appends !== undefined;
        const was = looks ? last(log) : 0;
        const text =
          stdin === undefined
            ? undefined
            : typeof stdin === "string"
              ? stdin
              : JSON.stringify(stdin);
        const from = now();
        const child = launch(w.world, argv, { ...fill(entry.env, own), ...more });
        const tracked = bench.meter.track(child.pid as number);
        const r: Ended = await ended(child, from, text);
        const usage = await tracked.read();
        tracked.close();
        if (uses(entry)) w.used = true;
        if (judged) {
          if (r.code !== (run.exit ?? 0)) throw new Wrong(`exit ${r.code}: ${said(r.err + r.out)}`);
          const got = { text: `${r.out}${r.err}`, data: asData(r.out) };
          const why = wrong(entry, { ...got, ...(looks ? { appended: gained(log, was) } : {}) });
          if (why !== undefined) throw new Wrong(`${why}: ${said(got.text)}`);
        }
        return { r, usage, from, pid: child.pid as number };
      };
      // The first run of a program's files after others were read is the disk's time: it is not counted, and said.
      const first = uses(entry) ? undefined : await once();
      const all: Awaited<ReturnType<typeof once>>[] = [];
      const samples: number[] = [];
      const add = (one: Awaited<ReturnType<typeof once>>) => {
        all.push(one);
        samples.push(one.r.ms);
      };
      const long = first !== undefined && slow([first.r.ms]);
      if (long) add(first);
      for (const _ of enough(cell, samples)) add(await once());
      const taken: Taken = {
        until: "the process's end, its output closed",
        samples_ms: samples,
        ...(first === undefined || long ? {} : { cold_ms: [first.r.ms] }),
        first_ms: all.map((a) => a.r.first_ms ?? a.r.ms),
        cost: costOf(
          all.map((a) => a.usage),
          all.map((a) => Buffer.byteLength(a.r.out) + Buffer.byteLength(a.r.err)),
        ),
        missing: missingOf(bench, cell),
        note:
          first === undefined || long
            ? "every sample is a fresh process, on the world as it was made"
            : "every sample is a fresh process; cold_ms is the run before them, whose files the system may not have had in memory",
      };
      leave(w, entry, seq);
      const look = async () => {
        const pg = cell.backend === "postgres";
        const beside = apart(cell);
        const read = pg ? visited(log) : 0;
        // One run is counted and profiled together when a second would cost a world or a minute.
        const together = slow(samples) || uses(entry);
        const id = ++looks;
        const counted = probeFolder(join(bench.scratch, `count-${id}`));
        const p = await once(
          probed({ dir: counted.dir, count: true, whole: true, profile: together && !pg }),
          false,
          beside,
        );
        taken.counts = countsOf(counted.counts(), pg);
        if (pg) taken.counts.rows_visited = visited(log) - read;
        else if (together)
          taken.breakdown = ofProcesses(performance.timeOrigin + p.from, counted.profiles(), p.pid);
        else if (owed(cell, samples)) {
          const folder = probeFolder(join(bench.scratch, `profile-${id}`));
          const q = await once(
            probed({ dir: folder.dir, profile: true, whole: true }),
            false,
            beside,
          );
          taken.breakdown = ofProcesses(performance.timeOrigin + q.from, folder.profiles(), q.pid);
          folder.remove();
        }
        counted.remove();
      };
      if (!cell.detail) return { taken };
      if (apart(cell)) return { taken, look };
      await look();
      return { taken };
    } catch (e) {
      w.used = true;
      return { why: refusal(e) };
    }
  }

  /** A call in a process: one process a cell, or a sample for one that uses something up. */
  async function call(w: KeptWorld, cell: Cell): Promise<Outcome> {
    const { entry } = cell;
    const records = entry.surface === "store" ? recordsOf(entry, cell) : 1;
    try {
      await ready(w);
      await up.stop();
      const seq = last(logOf(w, entry.log));
      const once = async (detail: boolean) => {
        if (uses(entry) && w.used) await fresh(w);
        await before(w, entry, cell);
        const { world } = w;
        const order: CallOrder = {
          ...{ entry, log: logOf(w, entry.log), records, detail },
          world: { ...world, values: await valuesOf(bench, w, entry) },
          ...{ want: cell.want, least: cell.least, seconds: detail ? 0 : cell.seconds },
        };
        if (detail) order.want = 0;
        if (cell.store === "none") order.world = { ...order.world, store: "none" };
        const child = spawn(process.execPath, [join(import.meta.dirname, "call-host.ts")], {
          cwd: world.dir,
          env: environment(world, {
            NODE_NO_WARNINGS: "1",
            ...(detail ? probed({ count: true, profile: true }) : {}),
          }),
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true,
        });
        const tracked = bench.meter.track(child.pid as number);
        let err = "";
        child.stderr.on("data", (d: Buffer) => {
          err += d.toString("utf8");
        });
        child.stdin.on("error", () => undefined);
        child.stdin.write(`${JSON.stringify(order)}\n`);
        let from: Usage | undefined;
        let to: Usage | undefined;
        let result: CallResult | undefined;
        for await (const line of createInterface({ input: child.stdout })) {
          const m = asData(line) as (Partial<CallResult> & { ready?: true }) | undefined;
          if (m?.ready === true) {
            from = await tracked.read();
            child.stdin.write("go\n");
          } else if (m !== undefined && ("error" in m || "samples_ms" in m)) {
            to = await tracked.read();
            result = m as CallResult;
          }
        }
        tracked.close();
        if (uses(entry)) w.used = true;
        if (result === undefined) throw new Error(`the process ended with no answer: ${said(err)}`);
        if (result.error !== undefined) throw new Wrong(result.error);
        return { result, from, to };
      };
      const taken: Taken = { until: "the call's answer", samples_ms: [] };
      if (uses(entry)) {
        for (const _ of enough(cell, taken.samples_ms))
          taken.samples_ms.push((await once(false)).result.cold_ms);
        taken.note = "each sample is a fresh process's first call, on the world as it was made";
        taken.missing = missingOf(bench, cell, {
          counts: "it can be asked once a world, and its process is timed whole",
        });
      } else {
        const { result, from, to } = await once(false);
        taken.samples_ms = result.samples_ms;
        taken.cold_ms = [result.cold_ms];
        const n = Math.max(1, result.samples_ms.length);
        const { cpu_ms: _c, ...cost } = between(from, to, n, []);
        taken.cost = {
          ...cost,
          cpu_ms: Math.round(result.cpu_ms * 100) / 100,
          peak_bytes: result.peak_bytes,
        };
        taken.missing = missingOf(bench, cell, {
          sent_bytes: "a call in a process sends nothing",
          ...(cell.backend === "postgres" ? { rows_visited: NO_WARM_VISITS } : {}),
        });
      }
      const look = async () => {
        const { result } = await once(true);
        if (result.counts !== undefined)
          taken.counts = countsOf([result.counts], cell.backend === "postgres");
        const p = result.profile as Profile | undefined;
        if (p !== undefined && owed(cell, taken.samples_ms)) {
          const n = result.profiled ?? 1;
          const b = breakdown(p);
          const each = (xs: readonly { at: string; ms: number }[]) =>
            xs.map((x) => ({ at: x.at, ms: x.ms / n }));
          taken.breakdown = {
            wall_ms: b.wall_ms / n,
            causes: Object.fromEntries(Object.entries(b.causes).map(([k, v]) => [k, v / n])),
            ...{ top: each(b.top), under: each(b.under) },
          };
        }
      };
      leave(w, entry, seq);
      if (records !== 1 && cell.size !== null)
        taken.note = [taken.note, `its store holds ${records} records`].filter(Boolean).join("; ");
      if (!cell.detail || uses(entry)) return { taken };
      if (apart(cell)) return { taken, look };
      await look();
      return { taken };
    } catch (e) {
      w.used = true;
      return { why: refusal(e) };
    }
  }

  /** From a server's launch to its first right answer to its probe. */
  async function start(w: KeptWorld, cell: Cell, probe: Entry): Promise<Outcome> {
    const { entry } = cell;
    if (entry.run.by !== "lifecycle") throw new Error(`${entry.id} is no lifecycle`);
    const { run } = entry;
    try {
      await ready(w);
      await up.stop();
      const once = async (more: Record<string, string> = {}, end: "kill" | "stop" = "kill") => {
        const own = await valuesOf(bench, w, { ...entry, run: { ...probe.run } as never });
        const upstream = /\$upstream/.test(JSON.stringify(run.argv))
          ? { ...own, upstream: (await bench.upstream()).url }
          : own;
        const argv = fill(stored(run.argv, cell), upstream);
        const from = now();
        const child = launch(w.world, argv, more);
        const tracked = bench.meter.track(child.pid as number);
        let listening: number | undefined;
        try {
          let asked: Asked[];
          if (probe.run.by === "mcp" && probe.run.transport === "stdio") {
            const session = await greet(child);
            listening = now() - from;
            const host = asking(session, "", upstream);
            asked = await host(probe);
          } else {
            const url = await new Promise<string>((done, fail) => {
              let out = "";
              const hear = (d: Buffer) => {
                out += d.toString("utf8");
                const found = / on (http[^\s,;]+)/.exec(out)?.[1];
                if (found !== undefined && out.includes("\n")) done(found);
              };
              child.stdout?.on("data", hear);
              child.stderr?.on("data", hear);
              child.once("exit", (code) => fail(new Error(`it ended with ${code}: ${said(out)}`)));
            });
            listening = now() - from;
            const session = probe.run.by === "mcp" ? await overHttp(url) : undefined;
            asked = await asking(session, new URL(url).origin, { ...upstream, server: url })(probe);
          }
          const ms = now() - from;
          const usage = await tracked.read();
          judge(probe, asked);
          return { ms, listening, usage, from, pid: child.pid as number };
        } finally {
          const gone = new Promise<void>((done) => child.once("exit", () => done()));
          if (end === "stop")
            await bench.control.ask(child.pid as number, "stop").catch(() => undefined);
          else killTree(child);
          if (child.exitCode === null) await Promise.race([gone, sleep(20_000)]);
          tracked.close();
        }
      };
      const first = await once();
      const all: Awaited<ReturnType<typeof once>>[] = [];
      const samples: number[] = [];
      const long = slow([first.ms]);
      if (long) {
        all.push(first);
        samples.push(first.ms);
      }
      for (const _ of enough(cell, samples)) {
        const one = await once();
        all.push(one);
        samples.push(one.ms);
      }
      const taken: Taken = {
        until: `the first right answer of ${probe.id}`,
        samples_ms: samples,
        ...(long ? {} : { cold_ms: [first.ms] }),
        first_ms: all.map((a) => a.listening),
        cost: costOf(
          all.map((a) => a.usage),
          [],
        ),
        missing: missingOf(bench, cell, { sent_bytes: "its first answer's size is that entry's" }),
        note: "first_ms is when it said it was ready, or had answered a session's hello",
      };
      if (cell.detail) {
        const counted = probeFolder(join(bench.scratch, "count"));
        const pipe = { pipe: bench.control.path };
        await once(probed({ dir: counted.dir, count: true, whole: true, ...pipe }), "stop");
        taken.counts = countsOf(counted.counts(), cell.backend === "postgres");
        const folder = probeFolder(join(bench.scratch, "profile"));
        const p = await once(
          probed({ dir: folder.dir, profile: true, whole: true, ...pipe }),
          "stop",
        );
        taken.breakdown = ofProcesses(performance.timeOrigin + p.from, folder.profiles(), p.pid);
        taken.note +=
          "; its counts and its breakdown go on to its stop, so its first adoption pass is in them";
      }
      w.used = true;
      return { taken };
    } catch (e) {
      w.used = true;
      return { why: refusal(e) };
    }
  }

  /** A session over a pipe told to end by its input's end, with calls it has not answered when the entry says so. */
  async function closed(w: KeptWorld, cell: Cell, flight?: Entry): Promise<Outcome> {
    const { entry } = cell;
    if (entry.run.by !== "lifecycle") throw new Error(`${entry.id} is no lifecycle`);
    const { run } = entry;
    try {
      await ready(w);
      await up.stop();
      const samples: number[] = [];
      for (const _ of enough(cell, samples)) {
        const child = launch(w.world, fill(stored(run.argv, cell), w.world.values));
        const gone = new Promise<number>((done) => child.once("exit", (code) => done(code ?? -1)));
        const session = await greet(child);
        await session.ask("tools/list", {});
        // The first pass over the store is done: what is timed is the end alone.
        const tracked = bench.meter.track(child.pid as number);
        await still(tracked);
        tracked.close();
        if (flight?.run.by === "mcp") {
          const params = fill(flight.run.params as Json, w.world.values);
          const sent = Array.from({ length: run.flight?.requests ?? 0 }, () =>
            session.send("tools/call", params).catch(() => undefined),
          );
          await Promise.race(sent);
        }
        const from = now();
        child.stdin?.end();
        const code = await gone;
        samples.push(now() - from);
        if (code !== 0) throw new Wrong(`exit ${code}`);
      }
      w.used = true;
      return {
        taken: {
          ...{ until: "the process's end", samples_ms: samples },
          missing: { cost: "a process's cost is counted whole, its start in it" },
        },
      };
    } catch (e) {
      w.used = true;
      return { why: refusal(e) };
    }
  }

  return { up, ready, fresh, warm, spent, firsts, command, call, start, closed };
}
export type Drivers = ReturnType<typeof drivers>;

/** Asks a probe of a server or a session just started. */
function asking(session: Session | undefined, origin: string, own: Values) {
  return async (e: Entry): Promise<Asked[]> => {
    if (e.run.by === "request") {
      const { method, path, body, headers } = fill(e.run, own) as typeof e.run & { by: "request" };
      const a = await http(origin, {
        ...{ method, path },
        ...(headers === undefined ? {} : { headers: { ...headers } }),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = asData(a.text);
      return [
        {
          ...{ ms: a.ms, bytes: a.bytes, status: a.status },
          ...{ got: { text: a.text, data }, refused: denied(data) },
        },
      ];
    }
    if (e.run.by !== "mcp" || session === undefined) throw new Error(`${e.id} is no probe`);
    const { params } = fill(e.run, own);
    const a = await session.ask("tools/call", params as Json);
    const r = a.result as {
      content?: { text?: string }[];
      isError?: boolean;
      structuredContent?: Json;
    };
    const text = (r.content ?? []).map((c) => c.text ?? "").join("\n");
    const data = r.structuredContent;
    return [
      {
        ...{ ms: a.ms, bytes: a.bytes },
        got: { text, data },
        refused: r.isError === true || denied(data),
      },
    ];
  };
}

/** The gateway's same request sent to its upstream directly, for what the gateway adds. */
async function directly(bench: Bench, entry: Entry, w: KeptWorld): Promise<number[] | undefined> {
  if (entry.run.by !== "request" || !/chat\/completions/.test(entry.run.path)) return undefined;
  const { url } = await bench.upstream();
  const body = JSON.stringify(fill(entry.run.body, w.world.values));
  const out: number[] = [];
  for (let i = 0; i < 22; i++) {
    const a = await http(new URL(url).origin, {
      method: "POST",
      path: "/v1/chat/completions",
      body,
    });
    if (i > 1) out.push(a.first_ms);
  }
  return out;
}

/** Stores whose every write is slow enough that a large one would take the hours of the run: measured small, and said. */
const SMALL = /^(letta|sealed letta|mcp-memory|mem0)\//;
/** How many records a store entry's store is given beside what the world's folder holds. */
export function recordsOf(entry: Entry, place: Place): number {
  const items =
    place.size === null ? 100 : { small: 100, middle: 10_000, large: 100_000 }[place.size];
  // The world's own folder holds its size's records already.
  if (/^files\//.test(entry.name)) return 1;
  if (/^sealed files\//.test(entry.name)) return 100;
  if (SMALL.test(entry.name)) return Math.min(items, 100);
  return items;
}
