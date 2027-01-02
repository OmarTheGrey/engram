// The guard latency harness (card GV2; ADR 0073, decision 14).
//
//   node packages/core/bench/guard.ts --config research/configs/perf-budget.json --out <samples.jsonl>
//     [--sizes 1000,10000] [--histories 0,10000] [--backends sqlite] [--runs 10] [--samples 1200]
//     [--rates 20,40] [--probe-calls 200] [--warmup-calls 50] [--allow-loaded]
//     [--pg-url postgres://...] [--append] [--durability full|normal] [--retrieval index|plane]
//   node packages/core/bench/guard.ts --config research/configs/perf-budget.json --parity --out <parity.jsonl>
//     [--sizes 1000] [--hidden 1000,100000] [--backends sqlite] [--probe-calls 200] [--allow-loaded]
//   node packages/core/bench/guard.ts --config research/configs/perf-budget.json --deadlines 5,10,20 --out <deadlines.jsonl>
//     [--retrieval index|plane] [--sizes 1000] [--backends sqlite] [--probe-calls 200] [--allow-loaded]
//
// It reads the config's guard block and the workload file it names (checking
// the file's sha256), and for each backend and size:
//
// 1. Seeds a template log with the workload's population through the bulk
//    loader (seed-loader.ts: the events Plane.write would append, in batches,
//    the hash chain kept), on a log opened as the opener opens one (migrated,
//    the chain and the log's digest key kept), and verifies its chain.
// 2. For each read history of the workload file (none, 10,000, 100,000 read
//    events), extends the template's history to it (seed-loader.ts seedReads:
//    the read events Plane.guard appends for the population's guards), then:
// 3. Probes the work of one call alone on a fresh copy: guards one at a time
//    (each stage's share), writes one at a time (what the history costs a
//    write), and pairs of guards with the decision export on and off (its own
//    cost, since the table's stage times need it on).
// 4. Sweeps the arrival rate as the workload file states (from 20 guards a
//    second, doubling while p99 holds, halving while it does not), and runs
//    each rate `runs` times, each run on a fresh copy of the template: the
//    quiet-machine check, a warm-up, then `samples` guards (and the writes the
//    mix adds) sent open-loop (open-loop.ts) to `engram serve`'s app on
//    loopback.
//
// The app is the server package's own (createApp under listen(), the waiver
// --insecure-loopback, the decision export on with an in-process sink), over
// a workspace built as the opener builds one (workspaceOf with the attesting
// handle, the chain, the digest key and the performance.now timer) with a
// store without search. The table's guards find their candidates by the
// plane's text index, the product's default since card GV67 (the lead's word of
// 2027-01-02, proposal P9); the plane's own match is an override, --retrieval
// plane, and a table on it calls itself no result. The header says which ran
// (`retrieval`), whatever the workload file's `store` sentence says of a store.
// The background adoption runs every 60 seconds on the main thread, as
// `engram serve` runs it. Each guard's five stage times come from the
// export's span of its read event (engram.guard.<stage>_ms), never from the
// served response, which carries none (card GV1's fix pass); its statements
// and rows read from a counting handle under the log's own, attributed to the
// call through an AsyncLocalStorage; its work alone from the plane call's own
// duration. The CPU of every other process is sampled each second (the
// quiet-machine protocol), and the main thread's garbage-collection pauses
// come from a PerformanceObserver on `gc`. Every record goes to the samples
// file as it is made (to a .partial file renamed at the end), and
// research/scripts/perf_budget.py computes the table from it (AGENTS.md rule
// 9). Timings are not byte-stable, so the samples are the measurement.
//
// With --parity (card GV8) it measures the parity cells instead: at the
// parity block's fixed reach, the same guards one at a time with each count
// of hidden items added (teams no asker is a member of), into their own
// samples file, which perf_budget.py judges against the block's band.
//
// With --deadlines (card GV7's cells, built by card GV53) it measures what a
// deadline costs instead: each asked guard once without a deadline and once
// with each one named, the order rotated, and per deadline the recall
// against the answer without one, how many a deadline cut, and how many
// answered later than the deadline and the statistics' tolerance. On the
// text index unless --retrieval plane, since only its fetch takes a limit.
import { AsyncLocalStorage } from "node:async_hooks";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { cpus, platform, release, tmpdir, totalmem } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { PerformanceObserver, constants as perf } from "node:perf_hooks";
import { parseArgs, promisify } from "node:util";
import { createFakeAdapter } from "@engram/adapters";
import { attestingDb } from "../../server/src/attest.ts";
import { type DecisionExport, type DecisionSink, startExport } from "../../server/src/export.ts";
import { DEADLINE_TOLERANCE_MS } from "../../server/src/guard-stats.ts";
import { listen } from "../../server/src/listen.ts";
import {
  type AdoptionClock,
  type BackgroundAdoption,
  keepLogChain,
  keepLogDigestKey,
  workspaceOf,
} from "../../server/src/workspace.ts";
import type { Actor } from "../src/actor.ts";
import type { Adapter } from "../src/adapter.ts";
import { type Db, forwardPrefetch, forwardSnapshot, type Statement } from "../src/db/db.ts";
import { checkDurability, type Durability } from "../src/db/durability.ts";
import { migrate } from "../src/db/migrate.ts";
import { openPostgres } from "../src/db/postgres.ts";
import { openSqlite } from "../src/db/sqlite.ts";
import { verifyChain } from "../src/log/verify.ts";
import {
  GUARD_DEADLINE_ID,
  GUARD_DEADLINE_MAX_MS,
  GUARD_STAGES,
  type GuardQuery,
  type GuardResult,
  type GuardStage,
} from "../src/plane/guard.ts";
import type { Plane, PlaneDeps } from "../src/plane.ts";
import { loadPreset } from "../src/policy/load.ts";
import type { MemoryItem, Policy } from "../src/schema.ts";
import { startEmbeddedPostgres } from "../test/db/embedded-postgres.ts";
import {
  type LoadSecond,
  OpenLoopClient,
  type OpenResult,
  type OverloadPolicy,
  type Planned,
  percentile,
  poissonSchedule,
  type Request,
  type Sample,
  type Transport,
} from "./open-loop.ts";
import { seedItems, seedReads } from "./seed-loader.ts";
import {
  type Asked,
  askedBy,
  askerChooser,
  draw,
  GUARD_EVENT_RANGE,
  GUARD_SEED_EVENT_RANGE,
  GUARD_WRITE_RANGE,
  type GuardWorkload,
  generator,
  guardAskers,
  guardContent,
  guardHidden,
  guardHistory,
  guardPopulation,
  guardWorkloadOf,
  guardWriter,
  item,
  itemId,
  orgScope,
  type SweepSample,
  topicWord,
} from "./workload.ts";

export type Backend = "sqlite" | "postgres";

/** The config's guard block (research/configs/perf-budget.json). */
export interface GuardBlock {
  workload: { path: string; sha256: string };
  samples: string;
  level: {
    p99_ms: number;
    p50_ms: number;
    items: number;
    history: number;
    guards_per_second: number;
  };
  protocol: {
    backends: Backend[];
    runs: number;
    samples_per_run: number;
    min_samples: number;
    min_runs: number;
    seed_batch: number;
    warmup: { calls: number; seconds: number };
    probe: { calls: number; writes: number; export_pairs: number; seconds: number };
    overload: OverloadPolicy;
    bootstrap: { resamples: number; seed: number; level: number };
    sweep: SweepSample;
    /** How long a request may go unanswered before it is abandoned. */
    request_timeout_ms: number;
  };
  /** Card GV8: the parity cells; absent from a config that measures none. */
  parity?: ParityBlock;
}

/**
 * Card GV8: the parity cells (the guard block's `parity`). At a fixed reach
 * (the workload's population at `size` items and its askers), the guard's
 * route is probed one call at a time with each count of hidden items in
 * `hidden` added, items in teams no asker is a member of (workload.ts
 * guardHidden); research/scripts/perf_budget.py judges each backend's medians
 * against the first count's within `band`.
 */
export interface ParityBlock {
  card: string;
  samples: string;
  size: number;
  hidden: number[];
  calls: number;
  warmup_calls: number;
  band: number;
}

export interface Overrides {
  sizes?: number[];
  histories?: number[];
  backends?: Backend[];
  runs?: number;
  samples?: number;
  rates?: number[];
  probeCalls?: number;
  warmupCalls?: number;
  allowLoaded?: boolean;
  /**
   * Card GV6: the durability mode each run's log is opened under
   * (db/durability.ts); absent, full, each backend's default. Recorded in the
   * header's overrides and the backend's info, so card GV6's script
   * (research/scripts/durability.py) reads which mode a samples file holds.
   */
  durability?: Durability;
  /** Card GV8: the hidden counts a parity run measures, for a smoke run. */
  hidden?: number[];
  /** Card GV7's cells (card GV53): the deadlines, in milliseconds, a deadline run measures. */
  deadlines?: number[];
  /**
   * How the guards find their candidates. Absent, by the text index, the
   * table's own cells (the probe and the load) and a deadline run's alike; a
   * variant's, unless its deps say, by the plane's match (retrievalRun). The
   * plane's match given for the table is an override like any other, so the
   * header names it and perf_budget.py calls the table narrowed and not a result.
   */
  retrieval?: DeadlineRetrieval;
  /**
   * Card PC17: every run of a cell is made, an overloaded or errored one not
   * ending it, so an overload is seen on as many runs as a figure is.
   */
  everyRun?: boolean;
  /** Card PC17: how long a parity cell's calls may take in all, in place of the protocol's probe limit. */
  probeSeconds?: number;
  /**
   * Card PC17: another guard served in place of the workload's (an ablation's
   * arm), given in process by packages/bench/scripts/ablations.ts; no flag of
   * this harness names one. The header records its name.
   */
  variant?: GuardVariant;
}

/** The plane's text index (card GV5), whose fetch a deadline limits, or its own match, which reads the reach whole. */
export type DeadlineRetrieval = "index" | "plane";

/**
 * Card PC17: what an ablation's arm changes of the served guard, each part
 * absent for the workload's own (packages/core/test/ablation/arms.ts makes
 * them). The seeding, the arrivals, the clocks and the counting stay the
 * harness's, so two variants are measured alike.
 */
export interface GuardVariant {
  name: string;
  /** The policy the served plane decides with; the log is seeded under the workload's preset either way. */
  policy?: Policy;
  /** The plane's options: how a guard retrieves and how it commits. */
  deps?: Partial<Pick<PlaneDeps, "retrieval" | "commit">>;
  /** Wraps the backend's handle, beneath the counting and the attesting. */
  handle?: (raw: Db) => Db;
  /** Given the handle the plane is built on, before it is. */
  prepare?: (db: Db) => void;
  /** Asked in place of Plane.guard. */
  guard?: (deps: PlaneDeps, actor: Actor, query: GuardQuery) => Promise<GuardResult>;
  /** The deadline each request states. */
  deadline_ms?: number;
}

/** The overrides as a header records them: those given, a variant by its name. */
const recorded = (o: Overrides): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries({ ...o, variant: o.variant?.name }).filter(([, v]) => v !== undefined),
  );

/** The table's overrides as its header records them: the index, its default, is none even when it is named. */
const tableRecorded = (o: Overrides): Record<string, unknown> => {
  const { retrieval, ...rest } = o;
  return recorded(
    retrieval === undefined || (retrieval === "index" && o.variant === undefined)
      ? rest
      : { ...rest, retrieval },
  );
};

/**
 * How the table's guards find their candidates (the lead's word of 2027-01-02,
 * proposal P9): by the text index, as the product does. A variant (card PC17)
 * is an arm of its own, which says so in its deps or is asked as it always was,
 * by the plane's match.
 */
const retrievalOf = (o: Overrides): DeadlineRetrieval =>
  o.retrieval ?? (o.variant === undefined ? "index" : "plane");

/** What a header says ran: a variant's own retrieval where its deps name one. */
const retrievalRun = (o: Overrides): string =>
  o.variant?.deps?.retrieval?.pipeline ?? retrievalOf(o);

export const REPO = resolve(import.meta.dirname, "../../..");

/** Reads the guard block and its workload file, refusing a workload whose sha256 is not the block's. */
export function loadGuard(configPath: string): { block: GuardBlock; workload: GuardWorkload } {
  const config = JSON.parse(readFileSync(configPath, "utf8")) as { guard?: GuardBlock };
  const block = config.guard;
  if (block === undefined) throw new Error(`${configPath} has no guard block`);
  const path = isAbsolute(block.workload.path)
    ? block.workload.path
    : join(REPO, block.workload.path);
  const bytes = readFileSync(path);
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== block.workload.sha256)
    throw new Error(
      `the workload file ${block.workload.path} has sha256 ${sha}, not the config's ${block.workload.sha256}`,
    );
  const workload = guardWorkloadOf(JSON.parse(bytes.toString("utf8")));
  const v = workload.verdict;
  const p = block.protocol;
  if (
    v?.runs !== p.runs ||
    v.guards_per_run !== p.samples_per_run ||
    JSON.stringify(v.sweep) !== JSON.stringify(p.sweep)
  )
    throw new Error("the workload file's sample sizes differ from the protocol's");
  return { block, workload };
}

// The quiet-machine protocol (the workload file's `quiet`): the CPU used by
// every process but the harness and its descendants, in cores, each second.

export interface ProcessRow {
  pid: number;
  ppid: number;
  name: string;
}

/** The descendants of `self` in the table (its Postgres, its sampler), not `self`. */
export function descendants(table: readonly ProcessRow[], self: number): number[] {
  const children = new Map<number, number[]>();
  for (const r of table) {
    if (r.pid === r.ppid) continue;
    children.set(r.ppid, [...(children.get(r.ppid) ?? []), r.pid]);
  }
  const out: number[] = [];
  const stack = [...(children.get(self) ?? [])];
  const seen = new Set<number>([self]);
  while (stack.length > 0) {
    const p = stack.pop() as number;
    if (seen.has(p)) continue;
    seen.add(p);
    out.push(p);
    stack.push(...(children.get(p) ?? []));
  }
  return out.sort((a, b) => a - b);
}

const run = promisify(execFile);

/** Every process with its parent: Win32_Process on Windows, ps elsewhere. Names only, never command lines. */
export async function processTable(): Promise<ProcessRow[]> {
  const text =
    platform() === "win32"
      ? (
          await run(
            "powershell.exe",
            [
              "-NoProfile",
              "-NonInteractive",
              "-Command",
              'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId),$($_.Name)" }',
            ],
            { maxBuffer: 1 << 24, windowsHide: true },
          )
        ).stdout
      : (await run("ps", ["-A", "-o", "pid=,ppid=,comm="], { maxBuffer: 1 << 24 })).stdout.replace(
          /^\s*(\d+)\s+(\d+)\s+/gm,
          "$1,$2,",
        );
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().split(","))
    .filter((parts) => parts.length >= 3 && /^\d+$/.test(parts[0] ?? ""))
    .map(([pid, ppid, ...name]) => ({
      pid: Number(pid),
      ppid: Number(ppid),
      name: (name.join(",").split(/[\\/]/).pop() ?? "").trim(),
    }));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What a window of sampled seconds says, in cores: others' CPU (mean, worst second) and the harness's own. */
export interface LoadFigures {
  seconds: number;
  other_mean: number;
  other_worst: number;
  harness_mean: number;
}

/**
 * The figures of the seconds in [from, to], from every process's own
 * processor time (open-loop.ts loadBetween): others are every process
 * outside the harness's tree.
 */
export function loadFigures(series: readonly LoadSecond[], from: number, to: number): LoadFigures {
  const window = series.filter((s) => s.t >= from && s.t <= to);
  const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
  const other = window.map((s) => s.others);
  return {
    seconds: window.length,
    other_mean: mean(other),
    other_worst: Math.max(0, ...other),
    harness_mean: mean(window.map((s) => s.harness)),
  };
}

/** A run's status from its open-loop result: overloaded, or complete. */
export function runStatus(result: Pick<OpenResult, "overloaded">): "complete" | "overloaded" {
  return result.overloaded ? "overloaded" : "complete";
}

/** Whether a window is quiet by the workload file's limits. */
export function quietBy(q: GuardWorkload["quiet"], f: LoadFigures): boolean {
  return (
    f.seconds > 0 &&
    f.other_mean <= q.other_cores_mean_max &&
    f.other_worst <= q.other_cores_worst_second_max
  );
}

const abs = () => performance.timeOrigin + performance.now();

/**
 * Waits for a quiet machine, the client sampling each second, up to the
 * protocol's limit; never refuses, says what it found. The sampling goes on
 * after it returns, through the run, until the caller stops it.
 */
async function waitQuiet(
  client: OpenLoopClient,
  q: GuardWorkload["quiet"],
  allowLoaded: boolean,
  say: (s: string) => void,
) {
  await client.loadStart();
  const started = Date.now();
  for (;;) {
    // The last `sample_seconds` seconds sampled (the first reading can take
    // seconds to come on Windows, so it waits for them, up to a minute).
    const from = (await client.loadRead()).length;
    let series = await client.loadRead();
    const deadline = Date.now() + 60_000;
    while (series.length < from + q.sample_seconds && Date.now() < deadline) {
      await sleep(500);
      series = await client.loadRead();
    }
    const window = series.slice(from);
    const figures = loadFigures(window, window[0]?.t ?? 0, window.at(-1)?.t ?? 0);
    const ok = quietBy(q, figures);
    const waited_s = (Date.now() - started) / 1000;
    if (ok || allowLoaded || waited_s >= q.wait_seconds) return { ...figures, waited_s, ok };
    say(
      `not quiet (others' CPU ${figures.other_mean.toFixed(2)} cores on average, ${figures.other_worst.toFixed(2)} at worst); waiting`,
    );
    await sleep(q.recheck_seconds * 1000);
  }
}

/**
 * The idle calibration (the measured run's first step): others' load, from
 * the same sampler, over `seconds` with nothing of the harness's running but
 * the sampler; the table is met only under limits confirmed from it
 * (research/configs/guard-quiet-limits.json). The caller stops the sampler.
 */
export async function calibrate(client: OpenLoopClient, seconds: number): Promise<LoadFigures> {
  await client.loadStart();
  const deadline = Date.now() + (seconds + 60) * 1000;
  let series = await client.loadRead();
  while (series.length < seconds && Date.now() < deadline) {
    await sleep(500);
    series = await client.loadRead();
  }
  const window = series.slice(-seconds);
  return loadFigures(window, window[0]?.t ?? 0, window.at(-1)?.t ?? 0);
}

// The sweep.
/**
 * The next rate of the sweep, given the cells run so far in order, or null
 * when the sweep is done: from `start`, up by `factor` while each cell holds
 * (to `max`), or down by `factor` while each does not (to `min`), a rate above
 * `capacity` skipped on the way down. Skipped rates are returned with it.
 */
export function nextRate(
  a: GuardWorkload["arrivals"],
  tried: readonly { rate: number; holds: boolean }[],
  capacity: number | null,
): { rate: number | null; skipped: number[] } {
  const first = tried[0];
  const last = tried.at(-1);
  if (first === undefined || last === undefined) return { rate: a.start, skipped: [] };
  if (first.holds) {
    if (!last.holds) return { rate: null, skipped: [] };
    const up = last.rate * a.factor;
    return { rate: up <= a.max ? up : null, skipped: [] };
  }
  if (last.holds) return { rate: null, skipped: [] };
  const skipped: number[] = [];
  let down = last.rate / a.factor;
  while (down >= a.min && capacity !== null && down > capacity) {
    skipped.push(down);
    down /= a.factor;
  }
  return { rate: down >= a.min ? down : null, skipped };
}

/** Guards a second the mix can serve, one call at a time: 0.9 over the mean work per call. */
export function mixCapacity(
  guardMs: number | null,
  writeMs: number | null,
  writeShare: number,
): number | null {
  if (guardMs === null || writeMs === null) return null;
  const perCall = (1 - writeShare) * guardMs + writeShare * writeMs;
  return perCall > 0 ? ((1 - writeShare) * 1000) / perCall : null;
}

// The served workspace.

interface CallCounts {
  statements: number;
  rows: number;
}

const calling = new AsyncLocalStorage<CallCounts>();

/** A handle that counts each statement and row for the plane call it runs in; outside one, nothing. */
function callCountingDb(inner: Db): Db {
  const count = (rows: number) => {
    const c = calling.getStore();
    if (c !== undefined) {
      c.statements++;
      c.rows += rows;
    }
  };
  return {
    dialect: inner.dialect,
    exec: (sql) => inner.exec(sql),
    prepare(sql): Statement {
      const s = inner.prepare(sql);
      return {
        run: (...p) => {
          count(0);
          return s.run(...p);
        },
        get: (...p) => {
          const row = s.get(...p);
          count(row === undefined ? 0 : 1);
          return row;
        },
        all: (...p) => {
          const rows = s.all(...p);
          count(rows.length);
          return rows;
        },
      };
    },
    transaction: (fn, options) => inner.transaction(fn, options),
    // Card PC17: a batch (card GV6) is decided on the backend's snapshot, as
    // engram serve's is; without it every batch was decided again under the lock.
    ...forwardSnapshot(inner),
    // Card GV59d1: and the reads a guard sends with the begin on Postgres, as
    // engram serve's handle does; without it every statement was a round trip
    // of its own, 28 a guard where a served one takes 3.
    ...forwardPrefetch(inner),
    close: () => inner.close(),
  };
}

interface CallRecord extends CallCounts {
  service: number;
  /** Card PC17: whether a guard ran every stage in full (card GV7); absent on a write. */
  complete?: boolean;
}

/** A log opened as the opener opens one, on a raw handle already migrated. */
function openedLog(raw: Db): { db: Db; deps: Pick<PlaneDeps, "db" | "digest"> } {
  const db = attestingDb(callCountingDb(raw));
  keepLogChain(db);
  const digest = keepLogDigestKey(db);
  return { db, deps: { db, digest } };
}

interface Served {
  url: string;
  calls: Map<string, CallRecord>;
  stages: Map<string, Record<GuardStage, number>>;
  errors: string[];
  /** The last guard's answer, for the deadline cells, whose calls go one at a time. */
  last(): Answer;
  /** Each background adoption pass: when it began and ended (absolute ms), and the events it appended. */
  passes: { start: number; end: number }[];
  firstPass: { ms: number; events: number };
  /** Turns the decision export on or off between calls (the paired probe). */
  exporting(on: boolean): void;
  close(): Promise<void>;
}

/** The store's owner's own records, which the first background pass adopts. */
function storeRecords(workload: GuardWorkload): MemoryItem[] {
  const owner = `person:${workload.store.owner}`;
  const next = generator([workload.seed, 9]);
  return Array.from({ length: workload.store.records }, (_, n) => {
    const it = item(
      itemId(0x40, n + 1),
      owner,
      owner,
      guardContent(next, topicWord(workload, n % workload.questions.topics.length), 2_000_000 + n),
    );
    return { ...it, valid_from: workload.valid_from } as MemoryItem;
  });
}

/** A guard's answer as the deadline cells read it; undefined before the first, or when a call was not answered. */
type Answer = Pick<GuardResult, "items" | "cut"> | undefined;

/** Serves the workspace over `db` and `adapter` on loopback, instrumented as the module comment says. */
async function serve(
  raw: Db,
  adapter: Adapter,
  workload: GuardWorkload,
  firstId: number,
  /** Whether the client stopped the run as overloaded: then every call not yet begun is refused. */
  stopped: () => boolean,
  retrieval: DeadlineRetrieval,
  variant?: GuardVariant,
): Promise<Served> {
  const { db, deps } = openedLog(variant?.handle?.(raw) ?? raw);
  variant?.prepare?.(db);
  let ids = firstId;
  const passes: { start: number; end: number }[] = [];
  let adoption: BackgroundAdoption | undefined;
  // engram serve's clock (performance.now and an unref'd setInterval), each pass timed.
  const clock: AdoptionClock = {
    now: () => performance.now(),
    every: (ms, tick) => {
      const handle = setInterval(() => {
        const start = abs();
        tick();
        void adoption?.pending()?.then(() => passes.push({ start, end: abs() }));
      }, ms);
      handle.unref?.();
      return () => clearInterval(handle);
    },
  };
  const planeDeps: PlaneDeps = {
    ...deps,
    adapter,
    policy: variant?.policy ?? loadPreset(workload.policy),
    newId: () => itemId(GUARD_EVENT_RANGE, ++ids),
    timer: () => performance.now(),
    ...(retrieval === "index" ? { retrieval: { pipeline: "index" as const } } : {}),
    ...variant?.deps,
  };
  const ws = workspaceOf(planeDeps, {
    store: {
      name: "fake",
      root: "(memory)",
      adapter,
      owner: workload.store.owner,
      scope: `person:${workload.store.owner}`,
    },
    adoption: { clock, now: () => workload.at },
  });
  adoption = ws.adoption;
  const calls = new Map<string, CallRecord>();
  let last: Answer;
  const timed = async <T>(fn: () => Promise<T>, idOf: (r: T) => string): Promise<T> => {
    if (stopped()) throw new Error("the harness stopped this run as overloaded");
    const counts: CallCounts = { statements: 0, rows: 0 };
    const t0 = performance.now();
    const r = await calling.run(counts, fn);
    const { complete } = r as { complete?: boolean };
    calls.set(idOf(r), {
      ...counts,
      service: performance.now() - t0,
      ...(complete === undefined ? {} : { complete }),
    });
    return r;
  };
  const plane = new Proxy(ws.plane, {
    get(target, prop, receiver) {
      if (prop === "guard")
        return (actor: Actor, q: Parameters<Plane["guard"]>[1]) =>
          timed(
            () => variant?.guard?.(planeDeps, actor, q) ?? target.guard(actor, q),
            (r) => {
              last = r;
              return r.decision_id ?? "";
            },
          );
      if (prop === "write")
        return (actor: Actor, it: MemoryItem, at: string) =>
          timed(
            () => target.write(actor, it, at),
            (r) => r.event.id,
          );
      return Reflect.get(target, prop, receiver);
    },
  });
  const stages = new Map<string, Record<GuardStage, number>>();
  const sink: DecisionSink = {
    label: "gv2 harness",
    send(spans) {
      for (const s of spans) {
        const a = s.attributes;
        if (typeof a["engram.guard.resolve_ms"] !== "number") continue;
        stages.set(
          String(a["engram.event.id"]),
          Object.fromEntries(
            GUARD_STAGES.map((g) => [g, Number(a[`engram.guard.${g}_ms`])]),
          ) as Record<GuardStage, number>,
        );
      }
    },
    close: async () => undefined,
  };
  const errors: string[] = [];
  const onError = (e: unknown) => errors.push(String(e));
  // The export as the app sees it: on, or off as engram serve has it by
  // default. Turned on again, it starts at the log's head (a fresh export),
  // so no call pays for the events appended while it was off.
  let current = startExport(db, [sink], onError);
  let on = true;
  const decisions: DecisionExport = {
    get sinks() {
      return current.sinks;
    },
    flush: () => {
      if (on) current.flush();
    },
    // Card GV23's fix pass: the app flushes after the response, so the paired
    // probe's on-call pays the flush only as far as it delays the next answer.
    later: () => {
      if (on) current.later();
    },
    annotate: (id, attributes) => {
      if (on) current.annotate(id, attributes);
    },
    note: (span) => current.note(span),
    close: () => current.close(),
  };
  const listening = await listen(
    { ...ws, plane },
    {
      host: "127.0.0.1",
      port: 0,
      auth: { insecureLoopback: true },
      now: () => workload.at,
      decisions,
      ui: null,
      onError: (e) => {
        if (!stopped()) errors.push(e instanceof Error ? e.message : String(e));
      },
    },
  );
  // The first pass, as engram serve's opener starts it when the log opens.
  const before = Number(raw.prepare("SELECT count(*) AS n FROM events").get()?.n ?? 0);
  const t0 = abs();
  await adoption?.start();
  const firstMs = abs() - t0;
  const after = Number(raw.prepare("SELECT count(*) AS n FROM events").get()?.n ?? 0);
  const stats = adoption?.stats();
  if (stats !== undefined && stats.failures > 0)
    errors.push(`the first adoption pass failed: ${stats.last_error}`);
  return {
    url: listening.url,
    calls,
    stages,
    errors,
    last: () => last,
    passes,
    firstPass: { ms: firstMs, events: after - before },
    exporting: (value) => {
      if (value && !on) current = startExport(db, [sink], onError);
      on = value;
    },
    close: async () => {
      await adoption?.stop();
      await listening.close();
      await decisions.close();
      db.close();
    },
  };
}

// The backends: a template per size, its history extended in place, a fresh copy per run.

interface Template {
  open(): Promise<{ raw: Db; drop(): Promise<void> }>;
  /** Appends the history's next guards to the template itself. */
  extend(reads: readonly Asked[]): Promise<{ events: number; distinct: number; ms: number }>;
  /** Card GV8: writes count hidden items from item rom on (guardHidden) into the template itself. */
  hide(from: number, count: number): Promise<{ events: number; ms: number }>;
  verify(): { verdict: string; intact: boolean; events: number; ms: number };
  records: MemoryItem[];
  drop(): Promise<void>;
}

interface BackendHost {
  name: Backend;
  info: Record<string, unknown>;
  template(
    workload: GuardWorkload,
    size: number,
    batch: number,
    say: (s: string) => void,
  ): Promise<Template & { seed: Record<string, unknown> }>;
  close(): Promise<void>;
}

/** Seeding and history on one template, through `openRaw` (a fresh handle each time). */
async function templateOver(
  openRaw: () => Db,
  workload: GuardWorkload,
  size: number,
  batch: number,
  say: (s: string) => void,
) {
  const policy = loadPreset(workload.policy);
  const askers = guardAskers(workload);
  let ids = 0;
  const newId = () => itemId(GUARD_SEED_EVENT_RANGE, ++ids);
  const raw = openRaw();
  let records: MemoryItem[];
  let report: Awaited<ReturnType<typeof seedItems>>;
  const t0 = performance.now();
  try {
    migrate(raw);
    keepLogChain(raw);
    keepLogDigestKey(raw);
    const adapter = createFakeAdapter({ search: false });
    report = await seedItems({ db: raw, adapter, policy }, guardPopulation(workload, size), {
      at: workload.at,
      newId,
      batch,
      progress: (n) => {
        if (n % 20_000 === 0) say(`seeded ${n} of ${size}`);
      },
    });
    const scopes = Array.from({ length: workload.organisation.team_scopes }, (_, s) => orgScope(s));
    records = (await Promise.all(scopes.map((s) => adapter.list(s)))).flat();
  } finally {
    // Closing checkpoints a SQLite WAL into the file, so a copy of the file is the whole log.
    raw.close();
  }
  const ms = performance.now() - t0;
  return {
    records,
    seed: { items: report.items, events: report.events, batches: report.batches, batch, ms },
    async extend(reads: readonly Asked[]) {
      const db = openRaw();
      const t1 = performance.now();
      try {
        keepLogChain(db);
        keepLogDigestKey(db);
        const r = await seedReads(
          { db, adapter: createFakeAdapter({ search: false }), policy },
          reads.map((a) => ({
            actor: askers[a.asker] as Actor,
            question: topicWord(workload, a.topic),
            k: workload.questions.k,
          })),
          { at: workload.at, newId, batch },
        );
        return { events: r.events, distinct: r.distinct, ms: performance.now() - t1 };
      } finally {
        db.close();
      }
    },
    async hide(from: number, count: number) {
      const db = openRaw();
      const t1 = performance.now();
      try {
        keepLogChain(db);
        keepLogDigestKey(db);
        const r = await seedItems(
          { db, adapter: createFakeAdapter({ search: false }), policy },
          guardHidden(workload, from, count),
          { at: workload.at, newId, batch },
        );
        return { events: r.events, ms: performance.now() - t1 };
      } finally {
        db.close();
      }
    },
    verify() {
      const db = openRaw();
      try {
        const v0 = performance.now();
        const chain = verifyChain(db);
        return {
          verdict: chain.verdict,
          intact: chain.first_break === null,
          events: chain.counts.events,
          ms: performance.now() - v0,
        };
      } finally {
        db.close();
      }
    },
  };
}

async function sqliteHost(durability?: Durability): Promise<BackendHost> {
  const mode = durability === undefined ? {} : { durability };
  const dir = await mkdtemp(join(tmpdir(), "engram-gv2-"));
  const probe = openSqlite(join(dir, "probe.db"), mode);
  const info = {
    sqlite_version: String(probe.prepare("SELECT sqlite_version() AS v").get()?.v),
    journal_mode: String(probe.prepare("PRAGMA journal_mode").get()?.journal_mode),
    synchronous: Number(probe.prepare("PRAGMA synchronous").get()?.synchronous),
    synchronous_names: "0 off, 1 normal, 2 full, 3 extra",
    // Card GV6: the mode every run's log is opened under.
    durability: durability ?? "full",
  };
  probe.close();
  let runs = 0;
  return {
    name: "sqlite",
    info,
    async template(workload, size, batch, say) {
      const path = join(dir, `seed-${size}.db`);
      const t = await templateOver(() => openSqlite(path), workload, size, batch, say);
      return {
        ...t,
        async open() {
          const copy = join(dir, `run-${++runs}.db`);
          copyFileSync(path, copy);
          return {
            raw: openSqlite(copy, mode),
            drop: async () => {
              for (const f of [copy, `${copy}-wal`, `${copy}-shm`]) rmSync(f, { force: true });
            },
          };
        },
        drop: async () => {
          for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
        },
      };
    },
    close: async () => rmSync(dir, { recursive: true, force: true }),
  };
}

const withDatabase = (url: string, name: string) => {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.href;
};

async function postgresHost(
  given: string | undefined,
  durability?: Durability,
): Promise<BackendHost> {
  const mode = durability === undefined ? {} : { durability };
  const server = given === undefined ? await startEmbeddedPostgres() : undefined;
  const url = given ?? (server?.url as string);
  // DROP DATABASE waits for a checkpoint of the whole server, and then for
  // every process of the server to close the dropped database's files (a
  // ProcSignalBarrier), which the checkpointer does not do while it syncs files.
  // On a server with other writers that can pass the Db's default 30-second
  // statement timeout (POSTGRES_TIMEOUT_MS); the admin handle allows five
  // minutes, and the harness's tests ask a server of their own (card GV57).
  const admin = openPostgres(url, { timeoutMs: 300_000 });
  const show = (name: string) => String(admin.prepare(`SHOW ${name}`).get()?.[name]);
  const info = {
    server_version: show("server_version"),
    synchronous_commit: show("synchronous_commit"),
    fsync: show("fsync"),
    wal_sync_method: show("wal_sync_method"),
    full_page_writes: show("full_page_writes"),
    embedded: given === undefined,
    // Card GV6: the mode every run's log is opened under (the server's own setting above is the admin handle's).
    durability: durability ?? "full",
  };
  const tag = `gv2_${process.pid}`;
  let runs = 0;
  return {
    name: "postgres",
    info,
    async template(workload, size, batch, say) {
      const name = `${tag}_seed_${size}`;
      admin.exec(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      admin.exec(`CREATE DATABASE ${name}`);
      const t = await templateOver(
        () => openPostgres(withDatabase(url, name), { timeoutMs: 300_000 }),
        workload,
        size,
        batch,
        say,
      );
      return {
        ...t,
        async open() {
          const copy = `${tag}_run_${++runs}`;
          admin.exec(`CREATE DATABASE ${copy} TEMPLATE ${name}`);
          return {
            raw: openPostgres(withDatabase(url, copy), mode),
            drop: async () => admin.exec(`DROP DATABASE IF EXISTS ${copy} WITH (FORCE)`),
          };
        },
        drop: async () => admin.exec(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
      };
    },
    async close() {
      admin.close();
      await server?.stop();
    },
  };
}

// One served session on a fresh copy: the probe or a run.

const r3 = (x: number) => Math.round(x * 1000) / 1000;

function guardRequest(
  workload: GuardWorkload,
  askers: Actor[],
  asked: Asked,
  deadline?: number,
): Request {
  return {
    kind: "guard",
    path: "/guard",
    body: JSON.stringify({
      actor: askers[asked.asker],
      question: topicWord(workload, asked.topic),
      k: workload.questions.k,
      ...(deadline === undefined ? {} : { deadline_ms: deadline }),
    }),
  };
}

function writeRequest(workload: GuardWorkload, n: number, next: () => number): Request {
  const { team_scopes, writers_per_scope } = workload.organisation;
  const s = draw(next, team_scopes);
  const writer = guardWriter(s, draw(next, writers_per_scope));
  const topic = draw(next, workload.questions.topics.length);
  const base = item(
    itemId(GUARD_WRITE_RANGE, n + 1),
    orgScope(s),
    writer.id,
    guardContent(next, topicWord(workload, topic), 1_000_000 + n),
  );
  return {
    kind: "write",
    path: "/items",
    body: JSON.stringify({
      actor: writer,
      item: {
        ...base,
        confidence: workload.organisation.confidence,
        valid_from: workload.valid_from,
        provenance: { ...base.provenance, ref: "bench/gv2", actor: writer.id },
      },
    }),
  };
}

interface Session {
  served: Served;
  client: OpenLoopClient;
  transport: Transport;
  done(): Promise<void>;
}

async function session(
  template: Template,
  workload: GuardWorkload,
  lastId: number,
  timeoutMs: number,
  retrieval: DeadlineRetrieval = "plane",
  variant?: GuardVariant,
): Promise<Session> {
  const copy = await template.open();
  const adapter = createFakeAdapter({ search: false });
  for (const record of template.records) await adapter.write(record);
  for (const record of storeRecords(workload)) await adapter.write(record);
  const client = new OpenLoopClient(timeoutMs);
  const served = await serve(
    copy.raw,
    adapter,
    workload,
    lastId,
    () => client.stopped(),
    retrieval,
    variant,
  );
  return {
    served,
    client,
    transport: { kind: "http", url: served.url, prefix: "/api/v1" },
    async done() {
      await client.loadStop();
      await client.close();
      await served.close();
      await copy.drop();
    },
  };
}

/** Per request: the stage times, counts and work of each answered call, in the order given. */
function joined(served: Served, samples: readonly Sample[], origin: number) {
  const col = (f: (s: Sample) => number | string | null) => samples.map(f);
  const call = (s: Sample) => (s.id === null ? undefined : served.calls.get(s.id));
  const stage = (s: Sample, g: GuardStage) => {
    const t = s.id === null ? undefined : served.stages.get(s.id)?.[g];
    return t === undefined ? null : r3(t);
  };
  const rel = (t: number | null) => (t === null ? null : r3(t - origin));
  return {
    intended_ms: col((s) => rel(s.intended)),
    sent_ms: col((s) => rel(s.sent)),
    arrived_ms: col((s) => rel(s.arrived)),
    status: col((s) => s.status),
    outcome: col((s) => s.outcome),
    service_ms: col((s) => {
      const c = call(s);
      return c === undefined ? null : r3(c.service);
    }),
    ...Object.fromEntries(GUARD_STAGES.map((g) => [`${g}_ms`, col((s) => stage(s, g))])),
    rows: col((s) => call(s)?.rows ?? null),
    statements: col((s) => call(s)?.statements ?? null),
    returned: col((s) => s.returned),
  };
}

const gcKinds: Record<number, string> = {
  [perf.NODE_PERFORMANCE_GC_MAJOR]: "major",
  [perf.NODE_PERFORMANCE_GC_MINOR]: "minor",
  [perf.NODE_PERFORMANCE_GC_INCREMENTAL]: "incremental",
  [perf.NODE_PERFORMANCE_GC_WEAKCB]: "weakcb",
};

const gcSeen: { start: number; duration: number; kind: string }[] = [];
let gcObserver: PerformanceObserver | undefined;
function watchGc() {
  if (gcObserver !== undefined) return;
  gcObserver = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      const kind = (e as unknown as { detail?: { kind?: number } }).detail?.kind ?? -1;
      gcSeen.push({
        start: performance.timeOrigin + e.startTime,
        duration: e.duration,
        kind: gcKinds[kind] ?? String(kind),
      });
    }
  });
  gcObserver.observe({ entryTypes: ["gc"] });
}

// The harness.

export type GuardRecord = Record<string, unknown> & { record: string };

export interface BenchOptions {
  configPath: string;
  /** What a file being continued already holds (--append). */
  done?: MeasuredSoFar;
  overrides?: Overrides;
  pgUrl?: string;
  say?: (line: string) => void;
}

/** The machine as the header records it. */
function machine() {
  const cores = cpus();
  return {
    cpu: cores[0]?.model.trim() ?? "unknown",
    cores: cores.length,
    memory_bytes: totalmem(),
    os: `${platform()} ${release()}`,
    arch: process.arch,
  };
}

/** The first few errors of a set of samples and of the server, for the record. */
const firstErrors = (samples: readonly Sample[], served: Served) =>
  [
    ...samples.filter((s) => s.outcome === "errored").map((s) => s.error ?? `status ${s.status}`),
    ...served.errors,
  ].slice(0, 5);

/** A cell's key: backend, size, history and rate. */
export const cellKey = (backend: string, size: number, history: number, rate: number) =>
  `${backend}/${size}/${history}/${rate}`;

/**
 * The sample a rate takes (the coordinator's decision of 2026-12-14): the
 * judged sample at the service level's rate (ten runs of 1,200 guards), a
 * sweep sample at every other rate, which only locates capacity (the
 * protocol's sweep: three runs of 25 seconds of guards, at least 120 a run). An override of the
 * run or guard count narrows it, and the table then says it is a smoke.
 */
export function runShape(
  rate: number,
  block: GuardBlock,
  _workload: GuardWorkload,
  o: Overrides,
): { role: "judged" | "sweep"; runs: number; guards: number } {
  const p = block.protocol;
  if (rate === block.level.guards_per_second)
    return { role: "judged", runs: o.runs ?? p.runs, guards: o.samples ?? p.samples_per_run };
  const s = p.sweep;
  return {
    role: "sweep",
    runs: o.runs ?? s.runs,
    guards: Math.max(s.min_guards_per_run, Math.round(rate * s.seconds)),
  };
}

/**
 * A run's own cost beyond its arrivals, before its warm-up: the copy, the
 * adapter's fill, the server, the background adoption's first pass. The
 * estimate adds the quiet sample and the warm-up, which takes its cap at
 * 100,000 items (fifty guards of about three quarters of a second).
 */
export const RUN_OVERHEAD_S = 8;

/** A guess of one guard's work by size, from the smoke run (about 0.0075 ms an item), for the estimate only. */
const guessGuardSeconds = (size: number) => (0.0075 * size) / 1000;

/** The seconds a run takes beyond its arrivals at `size`: the overhead, the quiet sample, the warm-up. */
export function runOverhead(
  workload: GuardWorkload,
  block: GuardBlock,
  size: number,
  o: Overrides,
): number {
  const w = block.protocol.warmup;
  const warm = Math.min(w.seconds, (o.warmupCalls ?? w.calls) * guessGuardSeconds(size));
  return RUN_OVERHEAD_S + (size >= 100_000 ? 10 : 0) + workload.quiet.sample_seconds + warm;
}

/**
 * The cells a table would measure and an estimate of each one's time, before
 * any runs: the judged cell at the service level's rate at every backend,
 * size and history, and the sweep's steps above it (the longest path, up to
 * the highest rate; a sweep that goes down instead takes at most as many
 * steps, and a cell that overloads ends early, so this is an upper bound for
 * the cells). `setup_seconds` is the probes and the seeding, a coarse guess
 * by size.
 */
export function estimate(
  workload: GuardWorkload,
  block: GuardBlock,
  o: Overrides,
  done: ReadonlySet<string> = new Set(),
) {
  const sizes = o.sizes ?? workload.items;
  const histories = o.histories ?? workload.history;
  const backends = o.backends ?? block.protocol.backends;
  const a = workload.arrivals;
  const sweepRates: number[] = [];
  for (let r = a.start * a.factor; r <= a.max; r *= a.factor) sweepRates.push(r);
  const rates = o.rates ?? [a.start, ...sweepRates];
  const cells: {
    backend: Backend;
    size: number;
    history: number;
    rate: number;
    role: "judged" | "sweep";
    seconds: number;
  }[] = [];
  let setup = done.size === 0 ? workload.quiet.calibration_seconds : 0;
  const pr = block.protocol.probe;
  for (const backend of backends)
    for (const size of sizes) {
      setup += size >= 100_000 ? 240 : size >= 10_000 ? 60 : 20;
      for (const history of histories) {
        // The probe: its guards, writes and export pairs one at a time, each capped.
        const guard = guessGuardSeconds(size);
        const probe =
          Math.min(pr.seconds, pr.calls * guard) +
          Math.min(pr.seconds, pr.writes * (guard + history / 50_000)) +
          2 * pr.export_pairs * guard;
        setup += 30 + probe + history / 1000;
        for (const rate of rates) {
          if (done.has(cellKey(backend, size, history, rate))) continue;
          const shape = runShape(rate, block, workload, o);
          const share = workload.writes.share;
          const arrivals = shape.guards / rate / (1 - share) + 0.5;
          cells.push({
            backend,
            size,
            history,
            rate,
            role: shape.role,
            seconds: shape.runs * (arrivals + runOverhead(workload, block, size, o)),
          });
        }
      }
    }
  const judged = cells.filter((c) => c.role === "judged").reduce((s, c) => s + c.seconds, 0);
  const all = cells.reduce((s, c) => s + c.seconds, 0);
  return { cells, setup_seconds: setup, judged_seconds: judged, total_seconds: all + setup };
}

const treeHashes = new Map<string, string>();

/**
 * The sha256 of every file under `dirs` (of the stated kinds), by path and
 * contents in path order; computed once a process, since a table's code does
 * not change while it runs.
 */
function treeHash(dirs: readonly string[], kinds = /\.(ts|js|json|yaml|yml)$/): string {
  const key = dirs.join("|");
  const known = treeHashes.get(key);
  if (known !== undefined) return known;
  const h = createHash("sha256");
  const files: string[] = [];
  for (const dir of dirs) {
    const full = join(REPO, dir);
    if (!existsSync(full)) continue;
    // A path that is a file is hashed itself; a folder, every file under it.
    if (statSync(full).isFile()) {
      files.push(dir);
      continue;
    }
    for (const f of readdirSync(full, { recursive: true }) as string[])
      if (kinds.test(f)) files.push(`${dir}/${f.replaceAll("\\", "/")}`);
  }
  for (const f of files.sort()) {
    h.update(`${f}\u0000`);
    h.update(readFileSync(join(REPO, f)));
    h.update("\u0000");
  }
  const digest = h.digest("hex");
  treeHashes.set(key, digest);
  return digest;
}

/** The plane under test: core, the server and the adapters (the fake store), whose code a guard runs. */
const PLANE = ["packages/core/src", "packages/server/src", "packages/adapters/src"];

/** The commit the repository is at, recorded for the reader and never compared. */
function headCommit(): string {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

/** What configures a backend beyond the plane's own code: the embedded Postgres's flags. */
const BACKEND_CONFIG = ["packages/core/test/db/embedded-postgres.ts"];

/**
 * What every part of one table must share, each recorded apart so that a
 * later card can say what changed and what a baseline still shares: the
 * workload file; the harness's own measurement code (packages/core/bench);
 * the plane under test (the hash of its own paths); what configures a
 * backend (the embedded Postgres helper); the policy presets
 * (packages/core/policies); the lockfile (every dependency's version); Node;
 * SQLite's version and settings (journal mode, synchronous); Postgres's
 * version and settings (synchronous_commit, fsync, wal_sync_method,
 * full_page_writes), null until a part runs it; the machine. The commit the
 * repository is at (`head_commit`) is recorded and never compared: a commit
 * of anything else between parts changes nothing measured.
 */
export interface Identity {
  workload_sha256: string;
  harness_sha256: string;
  plane_sha256: string;
  backend_config_sha256: string;
  presets_sha256: string;
  lockfile_sha256: string;
  head_commit: string;
  node: string;
  sqlite: string | null;
  sqlite_settings: Record<string, unknown> | null;
  postgres: string | null;
  postgres_settings: Record<string, unknown> | null;
  machine: Record<string, unknown>;
}

/** The fields compared only once a part has run that backend: null until then, binding after. */
const ENGINE_FIELDS = ["sqlite", "sqlite_settings", "postgres", "postgres_settings"];
/** Recorded, never compared. */
const NOT_COMPARED = ["head_commit"];

/** The identity of a table measured now (see Identity); the engines from the backends' info. */
export function identityNow(
  block: GuardBlock,
  backends: Record<string, Record<string, unknown>> = {},
): Identity {
  const sqlite = backends.sqlite;
  const pg = backends.postgres;
  return {
    workload_sha256: block.workload.sha256,
    harness_sha256: treeHash(["packages/core/bench"]),
    plane_sha256: treeHash(PLANE),
    backend_config_sha256: treeHash(BACKEND_CONFIG),
    presets_sha256: treeHash(["packages/core/policies"]),
    lockfile_sha256: createHash("sha256")
      .update(readFileSync(join(REPO, "pnpm-lock.yaml")))
      .digest("hex"),
    head_commit: headCommit(),
    node: process.version,
    sqlite: sqlite === undefined ? null : String(sqlite.sqlite_version),
    sqlite_settings:
      sqlite === undefined
        ? null
        : { journal_mode: sqlite.journal_mode, synchronous: sqlite.synchronous },
    postgres: pg === undefined ? null : String(pg.server_version),
    postgres_settings:
      pg === undefined
        ? null
        : {
            synchronous_commit: pg.synchronous_commit,
            fsync: pg.fsync,
            wal_sync_method: pg.wal_sync_method,
            full_page_writes: pg.full_page_writes,
          },
    machine: machine(),
  };
}

/** The fields of two identities that differ, by name. */
export function identityDiff(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  return fields.filter((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]));
}

/**
 * Folds a table's identities in order (its header, then each part): a field
 * compared everywhere must be equal; an engine's field null so far binds to
 * the first value a part shows, and must then be equal; `head_commit` is not
 * compared. Returns the bound identity, or throws naming the fields that differ.
 */
export function boundIdentity(
  identities: readonly Record<string, unknown>[],
): Record<string, unknown> {
  let bound: Record<string, unknown> = { ...(identities[0] ?? {}) };
  for (const next of identities.slice(1)) {
    const differ = identityDiff(bound, next).filter(
      (f) =>
        !NOT_COMPARED.includes(f) &&
        !(ENGINE_FIELDS.includes(f) && (bound[f] === null || next[f] === null)),
    );
    if (differ.length > 0)
      throw new Error(
        `${differ.join(", ")} differs from an earlier part of the table; a table's parts share every recorded identity`,
      );
    bound = Object.fromEntries(
      Object.keys({ ...bound, ...next }).map((f) => [f, bound[f] ?? next[f] ?? null]),
    );
  }
  return bound;
}
/** What a samples file already holds: its header, the cells it measured, its probes and seeds. */
export interface MeasuredSoFar {
  header: GuardRecord;
  /** The part records, in order: each binds what it first shows (boundIdentity). */
  parts: GuardRecord[];
  /** Whether the idle calibration is already recorded. */
  calibrated: boolean;
  cells: Set<string>;
  runs: GuardRecord[];
  probes: Map<string, GuardRecord>;
  seeds: Set<string>;
  skips: Set<string>;
}

const keyOf = (r: GuardRecord) =>
  `${String(r.backend)}/${String(r.size)}/${String(r.history)}/${String(r.rate)}`;

/**
 * A samples file as a resume may continue it: a cell's run lines stand only
 * when its end record follows them (a stop inside a cell leaves runs without
 * one: dropped, so the cell is measured again), and a last line cut short by
 * a stop is dropped. Returns the text to keep, the lines dropped and whether
 * the last line was torn.
 */
export function repairSamples(text: string): { text: string; dropped: number; torn: boolean } {
  const raw = text.split("\n");
  // A file ends with a newline; whatever follows the last one is a torn line.
  const torn = (raw.pop() ?? "") !== "";
  const kept: string[] = [];
  let pending: { key: string; line: string }[] = [];
  let dropped = 0;
  for (const line of raw) {
    if (line === "") continue;
    const record = JSON.parse(line) as GuardRecord;
    if (record.record === "guard-run") {
      pending.push({ key: keyOf(record), line });
      continue;
    }
    if (record.record === "guard-cell-end") {
      const key = keyOf(record);
      for (const p of pending) if (p.key === key) kept.push(p.line);
      dropped += pending.filter((p) => p.key !== key).length;
      pending = [];
    } else if (pending.length > 0) {
      dropped += pending.length;
      pending = [];
    }
    kept.push(line);
  }
  dropped += pending.length;
  return { text: kept.length === 0 ? "" : `${kept.join("\n")}\n`, dropped, torn };
}

export function measuredSoFar(text: string): MeasuredSoFar {
  const lines = repairSamples(text)
    .text.split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as GuardRecord);
  const header = lines[0];
  if (header?.record !== "guard-header")
    throw new Error("--append: the file is no guard samples file");
  const at = (r: GuardRecord) => `${String(r.backend)}/${String(r.size)}/${String(r.history)}`;
  return {
    header,
    parts: lines.filter((r) => r.record === "guard-part"),
    calibrated: lines.some((r) => r.record === "guard-calibration"),
    runs: lines.filter((r) => r.record === "guard-run"),
    cells: new Set(lines.filter((r) => r.record === "guard-cell-end").map(keyOf)),
    probes: new Map(lines.filter((r) => r.record === "guard-probe").map((r) => [at(r), r])),
    seeds: new Set(lines.filter((r) => r.record === "guard-seed").map(at)),
    skips: new Set(lines.filter((r) => r.record === "guard-skip").map(keyOf)),
  };
}

/** Whether a cell's runs held: none overloaded, every request completed, the pooled p99 under the level. */
export function cellHolds(
  runs: readonly GuardRecord[],
  p99Limit: number,
): { holds: boolean; p99: number; failed: boolean } {
  const latencies: number[] = [];
  let failed = false;
  for (const record of runs) {
    const g = record.guards as {
      intended_ms: number[];
      arrived_ms: (number | null)[];
      outcome: string[];
    };
    g.outcome.forEach((outcome, i) => {
      if (outcome === "completed")
        latencies.push((g.arrived_ms[i] as number) - (g.intended_ms[i] as number));
    });
    const w = record.writes as { outcome: string[] };
    failed ||=
      record.status === "overloaded" ||
      g.outcome.some((x) => x !== "completed") ||
      w.outcome.some((x) => x !== "completed");
  }
  const p99 = latencies.length > 0 ? percentile(latencies, 99) : Number.POSITIVE_INFINITY;
  return { holds: !failed && p99 <= p99Limit, p99, failed };
}

/**
 * Runs the harness; yields each record when it is complete: a cell's runs
 * together when the cell ends, so a run stopped in the middle of a cell
 * leaves no part of it. With `done` (a file being continued), the cells,
 * probes, seeds and skips it already holds are not measured or written again,
 * and the sweep resumes from the cells it holds.
 */
export async function* runGuardBench(options: BenchOptions): AsyncGenerator<GuardRecord> {
  const say = options.say ?? (() => {});
  const { block, workload } = loadGuard(options.configPath);
  const o = options.overrides ?? {};
  const p = block.protocol;
  const done = options.done;
  const sizes = o.sizes ?? workload.items;
  const histories = [...(o.histories ?? workload.history)].sort((a, b) => a - b);
  const backends = o.backends ?? p.backends;
  const allowLoaded = o.allowLoaded === true;
  const history = guardHistory(workload, Math.max(0, ...histories));
  const plan = estimate(workload, block, o, done?.cells);
  say(`the plan: ${plan.cells.length} cells to measure, at most (an overloaded cell ends early):`);
  for (const c of plan.cells)
    say(
      `  ${c.backend} ${c.size} items, ${c.history} read events, ${c.rate}/s (${c.role}): about ${Math.round(c.seconds / 60)} min`,
    );
  say(
    `  probes and seeding: about ${Math.round(plan.setup_seconds / 60)} min; judged cells about ${Math.round(plan.judged_seconds / 60)} min; in all at most about ${Math.round(plan.total_seconds / 60)} min`,
  );
  watchGc();
  const hosts: BackendHost[] = [];
  try {
    for (const b of backends)
      hosts.push(
        b === "sqlite"
          ? await sqliteHost(o.durability)
          : await postgresHost(options.pgUrl, o.durability),
      );
    const overrides = tableRecorded(o);
    const identity = identityNow(block, Object.fromEntries(hosts.map((h) => [h.name, h.info])));
    yield {
      record: "guard-header",
      identity,
      workload_sha256: block.workload.sha256,
      protocol: block.protocol,
      quiet: workload.quiet,
      retrieval: retrievalRun(o),
      overrides,
      node: process.version,
      machine: machine(),
      backends: Object.fromEntries(hosts.map((h) => [h.name, h.info])),
    };
    // The first step: the idle calibration, once a table.
    if (done?.calibrated !== true) {
      const client = new OpenLoopClient();
      try {
        say(`the idle calibration: ${workload.quiet.calibration_seconds} seconds of others' load`);
        const figures = await calibrate(client, workload.quiet.calibration_seconds);
        yield { record: "guard-calibration", ...figures };
      } finally {
        await client.loadStop();
        await client.close();
      }
    }
    for (const host of hosts) {
      for (const size of sizes) {
        const left = histories.filter((h) => remains(host.name, size, h, workload, block, o, done));
        if (left.length === 0) {
          say(`${host.name} ${size}: every cell already measured`);
          continue;
        }
        say(`${host.name} ${size}: seeding`);
        const template = await host.template(workload, size, p.seed_batch, say);
        try {
          let seeded = 0;
          let lastId = 0;
          for (const h of histories) {
            if (Math.max(...left) < h) break;
            const added = h > seeded ? await template.extend(history.slice(seeded, h)) : null;
            seeded = h;
            lastId = Number(template.seed.events) + h;
            const at = `${host.name}/${size}/${h}`;
            if (!done?.seeds.has(at))
              yield {
                record: "guard-seed",
                backend: host.name,
                size,
                history: h,
                ...(h === histories[0] ? template.seed : { items: size }),
                history_added: added,
                chain: template.verify(),
              };
            if (!left.includes(h)) continue;
            say(`${host.name} ${size} with ${h} read events: seeded`);
            yield* cellsAt(
              host.name,
              size,
              h,
              template,
              lastId,
              workload,
              block,
              o,
              allowLoaded,
              say,
              done,
              identity,
            );
          }
        } finally {
          await template.drop();
        }
      }
    }
  } finally {
    for (const h of hosts) await h.close();
  }
}

/**
 * Card GV8: the parity cells (ParityBlock). Per backend, one template at the
 * parity size, its hidden items added in place in ascending counts, and at
 * each count a fresh copy probed: warm-up guards, then `calls` guards one at
 * a time, the same asked sequence at every count, each with its route time,
 * its plane work and its statements and rows from the counting handle. The
 * counts must be equal at every hidden count (the property,
 * test/property/timing-parity.test.ts, proves it exactly); the times are
 * what the band judges. A multi-hour run at the registered sizes: the lead's
 * word of 2026-12-21 puts it in the backlog.
 */
export async function* runParityBench(options: BenchOptions): AsyncGenerator<GuardRecord> {
  const say = options.say ?? (() => {});
  const { block, workload } = loadGuard(options.configPath);
  const parity = block.parity;
  if (parity === undefined) throw new Error(`${options.configPath} has no guard.parity block`);
  const o = options.overrides ?? {};
  const backends = o.backends ?? block.protocol.backends;
  const sizes = o.sizes ?? [parity.size];
  const hidden = [...(o.hidden ?? parity.hidden)].sort((a, b) => a - b);
  const calls = o.probeCalls ?? parity.calls;
  const warm = o.warmupCalls ?? parity.warmup_calls;
  const allowLoaded = o.allowLoaded === true;
  watchGc();
  const hosts: BackendHost[] = [];
  try {
    for (const b of backends)
      hosts.push(b === "sqlite" ? await sqliteHost() : await postgresHost(options.pgUrl));
    yield {
      record: "guard-parity-header",
      card: parity.card,
      workload_sha256: block.workload.sha256,
      parity,
      overrides: recorded(o),
      node: process.version,
      machine: machine(),
      backends: Object.fromEntries(hosts.map((h) => [h.name, h.info])),
    };
    for (const host of hosts)
      for (const size of sizes) {
        say(`${host.name} ${size}: seeding the parity template`);
        const template = await host.template(workload, size, block.protocol.seed_batch, say);
        try {
          let seeded = 0;
          let hiddenEvents = 0;
          for (const h of hidden) {
            if (h > seeded) {
              const added = await template.hide(seeded, h - seeded);
              hiddenEvents += added.events;
              seeded = h;
            }
            const lastId = Number(template.seed.events) + hiddenEvents;
            yield* parityCell(host.name, size, h, template, lastId, workload, block, {
              calls,
              warm,
              allowLoaded,
              say,
              ...(o.variant === undefined ? {} : { variant: o.variant }),
              ...(o.probeSeconds === undefined ? {} : { seconds: o.probeSeconds }),
            });
          }
        } finally {
          await template.drop();
        }
      }
  } finally {
    for (const h of hosts) await h.close();
  }
}

/** One parity cell: a fresh copy of the template at one hidden count, probed one guard at a time. */
async function* parityCell(
  backend: Backend,
  size: number,
  hidden: number,
  template: Template,
  lastId: number,
  workload: GuardWorkload,
  block: GuardBlock,
  run: {
    calls: number;
    warm: number;
    allowLoaded: boolean;
    say: (s: string) => void;
    variant?: GuardVariant;
    seconds?: number;
  },
): AsyncGenerator<GuardRecord> {
  const s = await session(
    template,
    workload,
    lastId,
    block.protocol.request_timeout_ms,
    "plane",
    run.variant,
  );
  try {
    const quiet = await waitQuiet(s.client, workload.quiet, run.allowLoaded, run.say);
    const askers = guardAskers(workload);
    const choose = askerChooser(workload);
    // One asked sequence at every hidden count, so each cell's guards are the same calls.
    const next = generator([workload.seed, 13, size]);
    await s.client.sequential(
      s.transport,
      askedBy(workload, choose, next, run.warm).map((a) =>
        guardRequest(workload, askers, a, run.variant?.deadline_ms),
      ),
      block.protocol.warmup.seconds * 1000,
    );
    const from = abs();
    const guards = await s.client.sequential(
      s.transport,
      askedBy(workload, choose, next, run.calls).map((a) =>
        guardRequest(workload, askers, a, run.variant?.deadline_ms),
      ),
      (run.seconds ?? block.protocol.probe.seconds) * 1000,
    );
    const to = abs();
    const load = loadFigures(await s.client.loadStop(), from, to);
    const cols = joined(s.served, guards, from);
    yield {
      record: "guard-parity",
      backend,
      size,
      hidden,
      calls: guards.length,
      quiet: { ok: quiet.ok && quietBy(workload.quiet, load), before: quiet, during: load },
      route_ms: guards.map((x) =>
        x.arrived === null || x.sent === null ? null : r3(x.arrived - x.sent),
      ),
      guards: cols,
      errors: firstErrors(guards, s.served),
    };
    const served = cols.service_ms.filter((x): x is number => typeof x === "number");
    run.say(
      `${backend} ${size} with ${hidden} hidden: ${guards.length} guards, median work ${served.length > 0 ? percentile(served, 50).toFixed(2) : "none"} ms`,
    );
  } finally {
    await s.done();
  }
}

/** One guard under a deadline, beside the same call without one. */
export interface DeadlineCall {
  /** From sent to answered; null when it was not answered. */
  route_ms: number | null;
  /** Whether the deadline cut it (the guard's `cut` under GUARD_DEADLINE_ID). */
  cut: boolean;
  /** The items the call without a deadline returned. */
  reference: number;
  /** How many of those the guard under the deadline returned too. */
  kept: number;
}

/**
 * A deadline cell's figures. `recall` is the mean, over the answered calls
 * whose reference holds an item (`judged`), of the share of the reference's
 * items the guard under the deadline returned. `late` counts the calls
 * answered later than the deadline and the tolerance, and `miss_rate` is its
 * share of the answered ones, as POST /guard/stats counts them (card GV7)
 * but on the client's clock. A rate over no call is null, never zero.
 */
export function deadlineFigures(
  calls: readonly DeadlineCall[],
  deadline: number,
  tolerance: number,
) {
  const answered = calls.filter((c) => c.route_ms !== null);
  const judged = answered.filter((c) => c.reference > 0);
  const late = answered.filter((c) => (c.route_ms as number) > deadline + tolerance).length;
  return {
    calls: calls.length,
    answered: answered.length,
    judged: judged.length,
    recall:
      judged.length === 0
        ? null
        : judged.reduce((sum, c) => sum + c.kept / c.reference, 0) / judged.length,
    cut: answered.filter((c) => c.cut).length,
    late,
    tolerance_ms: tolerance,
    miss_rate: answered.length === 0 ? null : late / answered.length,
  };
}

/** One request of a deadline cell: its sample, its time when it was answered, and its answer. */
export interface DeadlineAsk {
  sample: Sample;
  ms: number | null;
  answer: Answer;
}

/**
 * Each question's guards under a deadline paired with the same question's
 * answer without one (the key `undefined`), a cell per deadline. A question
 * whose call without a deadline was not answered pairs with nothing: it is
 * left out of every cell and counted in `unpaired`, so each cell's calls and
 * the unpaired ones add up to the questions asked.
 */
export function pairDeadlines(
  asked: readonly ReadonlyMap<number | undefined, DeadlineAsk>[],
  deadlines: readonly number[],
) {
  const cells = deadlines.map((deadline) => ({
    deadline,
    rows: [] as { sample: Sample; answer: Answer; call: DeadlineCall }[],
  }));
  let unpaired = 0;
  for (const got of asked) {
    const reference = got.get(undefined)?.answer?.items.map((it) => it.id);
    if (reference === undefined) {
      unpaired++;
      continue;
    }
    for (const cell of cells) {
      const { sample, ms, answer } = got.get(cell.deadline) as DeadlineAsk;
      const returned = new Set(answer?.items.map((it) => it.id));
      cell.rows.push({
        sample,
        answer,
        call: {
          route_ms: ms,
          cut: answer?.cut?.rule === GUARD_DEADLINE_ID,
          reference: reference.length,
          kept: reference.filter((id) => returned.has(id)).length,
        },
      });
    }
  }
  return { cells, unpaired };
}

/** The deadlines of a run, ascending and once each, or an error naming what is wrong. */
function deadlinesOf(given: readonly number[] | undefined): number[] {
  const bad = (given ?? []).find((d) => !(d >= 0 && d <= GUARD_DEADLINE_MAX_MS));
  if (given === undefined || given.length === 0 || bad !== undefined)
    throw new Error(
      `the deadlines must be one or more times in milliseconds from 0 to ${GUARD_DEADLINE_MAX_MS}${bad === undefined ? "" : `, not ${bad}`}`,
    );
  return [...new Set(given)].sort((a, b) => a - b);
}

/**
 * Card GV7's deadline cells (built by card GV53). Per backend and size, one
 * fresh copy of a template: each asked guard is sent once without a deadline
 * and once with each deadline, one at a time, which goes first rotating so
 * no arm always meets a cold or a warm cache. Every arm runs the same
 * retrieval; the reference is the same call's answer without a deadline, on
 * the same log (a guard appends a read event, which no arm's match or rank
 * reads). No verdict: card PC16's curve judges, and the milliseconds are a
 * measurement only on a quiet machine, which each cell states.
 */
export async function* runDeadlineBench(options: BenchOptions): AsyncGenerator<GuardRecord> {
  const say = options.say ?? (() => {});
  const { block, workload } = loadGuard(options.configPath);
  const o = options.overrides ?? {};
  const deadlines = deadlinesOf(o.deadlines);
  const retrieval = o.retrieval ?? "index";
  const calls = o.probeCalls ?? block.protocol.probe.calls;
  const warm = Math.min(calls, o.warmupCalls ?? block.protocol.warmup.calls);
  watchGc();
  const hosts: BackendHost[] = [];
  try {
    for (const b of o.backends ?? block.protocol.backends)
      hosts.push(
        b === "sqlite"
          ? await sqliteHost(o.durability)
          : await postgresHost(options.pgUrl, o.durability),
      );
    const backends = Object.fromEntries(hosts.map((h) => [h.name, h.info]));
    yield {
      record: "guard-deadline-header",
      card: "GV7",
      identity: identityNow(block, backends),
      workload_sha256: block.workload.sha256,
      deadlines,
      retrieval,
      calls,
      warmup_calls: warm,
      overrides: Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)),
      node: process.version,
      machine: machine(),
      backends,
    };
    for (const host of hosts)
      for (const size of o.sizes ?? workload.items) {
        say(`${host.name} ${size}: seeding the deadline template`);
        const template = await host.template(workload, size, block.protocol.seed_batch, say);
        try {
          yield* deadlineCells(host.name, size, template, workload, block, {
            deadlines,
            retrieval,
            calls,
            warm,
            allowLoaded: o.allowLoaded === true,
            say,
          });
        } finally {
          await template.drop();
        }
      }
  } finally {
    for (const h of hosts) await h.close();
  }
}

/** One backend and size: every deadline's cell, from one paired sequence on one copy. */
async function* deadlineCells(
  backend: Backend,
  size: number,
  template: Template & { seed: Record<string, unknown> },
  workload: GuardWorkload,
  block: GuardBlock,
  run: {
    deadlines: readonly number[];
    retrieval: DeadlineRetrieval;
    calls: number;
    warm: number;
    allowLoaded: boolean;
    say: (s: string) => void;
  },
): AsyncGenerator<GuardRecord> {
  const timeout = block.protocol.request_timeout_ms;
  const lastId = Number(template.seed.events);
  const s = await session(template, workload, lastId, timeout, run.retrieval);
  try {
    const quiet = await waitQuiet(s.client, workload.quiet, run.allowLoaded, run.say);
    const askers = guardAskers(workload);
    const choose = askerChooser(workload);
    const next = generator([workload.seed, 14, size]);
    await s.client.sequential(
      s.transport,
      askedBy(workload, choose, next, run.warm).map((a) => guardRequest(workload, askers, a)),
      block.protocol.warmup.seconds * 1000,
    );
    // One call, alone: its sample, and its answer when it was answered (the last one served).
    const samples: Sample[] = [];
    const ask = async (asked: Asked, deadline: number | undefined): Promise<DeadlineAsk> => {
      const request = guardRequest(workload, askers, asked, deadline);
      const [sample] = await s.client.sequential(s.transport, [request], timeout);
      if (sample === undefined) throw new Error("the client returned no sample for a request");
      samples.push(sample);
      const ms =
        sample.outcome !== "completed" || sample.arrived === null || sample.sent === null
          ? null
          : r3(sample.arrived - sample.sent);
      return { sample, ms, answer: ms === null ? undefined : s.served.last() };
    };
    // The arms: no deadline (undefined), then each deadline.
    const arms: (number | undefined)[] = [undefined, ...run.deadlines];
    const answered: Map<number | undefined, DeadlineAsk>[] = [];
    const from = abs();
    for (const [i, asked] of askedBy(workload, choose, next, run.calls).entries()) {
      const got = new Map<number | undefined, DeadlineAsk>();
      for (let j = 0; j < arms.length; j++) {
        const arm = arms[(i + j) % arms.length];
        got.set(arm, await ask(asked, arm));
      }
      answered.push(got);
    }
    const load = loadFigures(await s.client.loadStop(), from, abs());
    const { cells, unpaired } = pairDeadlines(answered, run.deadlines);
    for (const { deadline, rows } of cells) {
      const calls = rows.map((r) => r.call);
      const figures = deadlineFigures(calls, deadline, DEADLINE_TOLERANCE_MS);
      yield {
        record: "guard-deadline",
        backend,
        size,
        deadline_ms: deadline,
        calls: rows.length,
        // The questions asked whose call without a deadline was not answered, in no figure below.
        unpaired,
        quiet: { ok: quiet.ok && quietBy(workload.quiet, load), before: quiet, during: load },
        guards: {
          route_ms: calls.map((c) => c.route_ms),
          outcome: rows.map((r) => r.sample.outcome),
          rule: rows.map((r) => r.answer?.cut?.rule ?? null),
          stage: rows.map((r) => r.answer?.cut?.stage ?? null),
          fetched: rows.map((r) => r.answer?.cut?.fetched ?? null),
          ranked: rows.map((r) => r.answer?.cut?.ranked ?? null),
          returned: rows.map((r) => r.answer?.items.length ?? null),
          reference: calls.map((c) => c.reference),
          kept: calls.map((c) => c.kept),
        },
        figures,
        errors: firstErrors(samples, s.served),
      };
      run.say(
        `${backend} ${size} at ${deadline} ms: recall ${figures.recall?.toFixed(3) ?? "none"}, ${figures.cut} cut and ${figures.late} late of ${figures.answered}${unpaired === 0 ? "" : `, ${unpaired} questions unpaired`}`,
      );
    }
  } finally {
    await s.done();
  }
}

function triedSoFar(
  backend: Backend,
  size: number,
  history: number,
  block: GuardBlock,
  done: MeasuredSoFar | undefined,
) {
  const byRate = new Map<number, GuardRecord[]>();
  for (const r of done?.runs ?? [])
    if (r.backend === backend && r.size === size && r.history === history)
      byRate.set(Number(r.rate), [...(byRate.get(Number(r.rate)) ?? []), r]);
  return [...byRate].map(([rate, runs]) => ({
    rate,
    holds: cellHolds(runs, block.level.p99_ms).holds,
  }));
}

/** Whether any cell at a backend, size and history is still to measure. */
function remains(
  backend: Backend,
  size: number,
  history: number,
  workload: GuardWorkload,
  block: GuardBlock,
  o: Overrides,
  done: MeasuredSoFar | undefined,
): boolean {
  const at = `${backend}/${size}/${history}`;
  const probe = done?.probes.get(at);
  if (probe === undefined) return true;
  if (o.rates !== undefined) return o.rates.some((r) => !done?.cells.has(`${at}/${r}`));
  const capacity = (probe.capacity as number | null) ?? null;
  return (
    nextRate(workload.arrivals, triedSoFar(backend, size, history, block, done), capacity).rate !==
    null
  );
}

/** The probe, then the sweep, at one backend, size and history. */
async function* cellsAt(
  backend: Backend,
  size: number,
  history: number,
  template: Template,
  lastId: number,
  workload: GuardWorkload,
  block: GuardBlock,
  o: Overrides,
  allowLoaded: boolean,
  say: (s: string) => void,
  done: MeasuredSoFar | undefined,
  identity: Identity,
): AsyncGenerator<GuardRecord> {
  const at = `${backend}/${size}/${history}`;
  const held = done?.probes.get(at);
  const probe =
    held !== undefined
      ? ((held.capacity as number | null) ?? null)
      : yield* probeWork(
          backend,
          size,
          history,
          template,
          lastId,
          workload,
          block,
          o,
          allowLoaded,
          say,
        );
  const tried = triedSoFar(backend, size, history, block, done);
  const queue =
    o.rates === undefined ? undefined : o.rates.filter((r) => !done?.cells.has(`${at}/${r}`));
  for (;;) {
    let rate: number | null;
    if (queue !== undefined) rate = queue.shift() ?? null;
    else {
      const step = nextRate(workload.arrivals, tried, probe);
      for (const skipped of step.skipped)
        if (!done?.skips.has(`${at}/${skipped}`))
          yield {
            record: "guard-skip",
            backend,
            size,
            history,
            rate: skipped,
            why: `above the probe's capacity of ${probe?.toFixed(2)} guards a second (0.9 over the mix's median work per call)`,
          };
      rate = step.rate;
    }
    if (rate === null) break;
    const shape = runShape(rate, block, workload, o);
    const records: GuardRecord[] = [];
    for (let r = 0; r < shape.runs; r++) {
      const record = await oneRun(
        backend,
        size,
        history,
        rate,
        r,
        template,
        lastId,
        workload,
        block,
        shape,
        allowLoaded,
        o,
        say,
      );
      records.push(record);
      if (o.everyRun !== true && cellHolds([record], Number.POSITIVE_INFINITY).failed) break;
    }
    // The cell's runs are written together, when it ends.
    for (const record of records) yield record;
    // The end of the cell: written with its runs in one synced append, with
    // what the table's parts must share (a resume drops runs with no end).
    yield {
      record: "guard-cell-end",
      backend,
      size,
      history,
      rate,
      role: shape.role,
      runs: records.length,
      identity,
    };
    const verdict = cellHolds(records, block.level.p99_ms);
    say(
      `${backend} ${size} h${history} at ${rate}/s (${shape.role}): p99 ${verdict.p99.toFixed(1)} ms over ${records.length} runs, ${verdict.holds ? "holds" : "does not hold"}${verdict.failed ? " (overloaded or errored)" : ""}`,
    );
    tried.push({ rate, holds: verdict.holds });
  }
}

/** The probe: one call at a time on a fresh copy; yields its record and returns the mix's capacity. */
async function* probeWork(
  backend: Backend,
  size: number,
  history: number,
  template: Template,
  lastId: number,
  workload: GuardWorkload,
  block: GuardBlock,
  o: Overrides,
  allowLoaded: boolean,
  say: (s: string) => void,
): AsyncGenerator<GuardRecord, number | null> {
  const s = await session(
    template,
    workload,
    lastId,
    block.protocol.request_timeout_ms,
    retrievalOf(o),
    o.variant,
  );
  try {
    const quiet = await waitQuiet(s.client, workload.quiet, allowLoaded, say);
    const askers = guardAskers(workload);
    const choose = askerChooser(workload);
    const next = generator([workload.seed, 3, size, history]);
    const pr = block.protocol.probe;
    const calls = o.probeCalls ?? pr.calls;
    const warm = askedBy(
      workload,
      choose,
      next,
      Math.min(calls, o.warmupCalls ?? block.protocol.warmup.calls),
    );
    await s.client.sequential(
      s.transport,
      warm.map((a) => guardRequest(workload, askers, a, o.variant?.deadline_ms)),
      block.protocol.warmup.seconds * 1000,
    );
    const from = abs();
    const guards = await s.client.sequential(
      s.transport,
      askedBy(workload, choose, next, calls).map((a) =>
        guardRequest(workload, askers, a, o.variant?.deadline_ms),
      ),
      pr.seconds * 1000,
    );
    const writeNext = generator([workload.seed, 10, size, history]);
    const writes = await s.client.sequential(
      s.transport,
      Array.from(
        { length: o.probeCalls === undefined ? pr.writes : Math.min(pr.writes, calls) },
        (_, n) => writeRequest(workload, 900_000 + n, writeNext),
      ),
      pr.seconds * 1000,
    );
    // Pairs of guards, the export on for one and off for the other, the order alternating.
    const pairs = o.probeCalls === undefined ? pr.export_pairs : Math.min(pr.export_pairs, calls);
    const on: number[] = [];
    const off: number[] = [];
    for (const [i, a] of askedBy(workload, choose, next, pairs).entries()) {
      for (const exportOn of i % 2 === 0 ? [true, false] : [false, true]) {
        s.served.exporting(exportOn);
        const [x] = await s.client.sequential(
          s.transport,
          [guardRequest(workload, askers, a, o.variant?.deadline_ms)],
          60_000,
        );
        if (x !== undefined && x.outcome === "completed" && x.arrived !== null && x.sent !== null)
          (exportOn ? on : off).push(r3(x.arrived - x.sent));
      }
    }
    s.served.exporting(true);
    const to = abs();
    const load = loadFigures(await s.client.loadStop(), from, to);
    const cols = joined(s.served, guards, from);
    const median = (xs: (number | string | null)[]) => {
      const kept = xs.filter((x): x is number => typeof x === "number");
      return kept.length > 0 ? percentile(kept, 50) : null;
    };
    const writeCols = joined(s.served, writes, from);
    const capacity = mixCapacity(
      median(cols.service_ms),
      median(writeCols.service_ms),
      workload.writes.share,
    );
    yield {
      record: "guard-probe",
      backend,
      size,
      history,
      calls: guards.length,
      quiet: { ok: quiet.ok && quietBy(workload.quiet, load), before: quiet, during: load },
      route_ms: guards.map((x) =>
        x.arrived === null || x.sent === null ? null : r3(x.arrived - x.sent),
      ),
      guards: cols,
      writes: {
        service_ms: writeCols.service_ms,
        outcome: writeCols.outcome,
        status: writeCols.status,
      },
      export: { on_ms: on, off_ms: off },
      adoption: {
        first_pass_ms: r3(s.served.firstPass.ms),
        first_pass_events: s.served.firstPass.events,
        passes: s.served.passes.map((x) => [r3(x.start - from), r3(x.end - x.start)]),
      },
      capacity,
      errors: firstErrors([...guards, ...writes], s.served),
    };
    say(
      `${backend} ${size} h${history}: probe, guard ${median(cols.service_ms)?.toFixed(2)} ms, write ${median(writeCols.service_ms)?.toFixed(2)} ms, capacity ${capacity?.toFixed(2)}/s`,
    );
    return capacity;
  } finally {
    await s.done();
  }
}

async function oneRun(
  backend: Backend,
  size: number,
  history: number,
  rate: number,
  index: number,
  template: Template,
  lastId: number,
  workload: GuardWorkload,
  block: GuardBlock,
  shape: { role: "judged" | "sweep"; guards: number },
  allowLoaded: boolean,
  o: Overrides,
  say: (s: string) => void,
): Promise<GuardRecord> {
  const s = await session(
    template,
    workload,
    lastId,
    block.protocol.request_timeout_ms,
    retrievalOf(o),
    o.variant,
  );
  try {
    const before = await waitQuiet(s.client, workload.quiet, allowLoaded, say);
    const askers = guardAskers(workload);
    const choose = askerChooser(workload);
    const warmNext = generator([workload.seed, 4, size, history, rate * 1000, index]);
    await s.client.sequential(
      s.transport,
      askedBy(workload, choose, warmNext, o.warmupCalls ?? block.protocol.warmup.calls).map((a) =>
        guardRequest(workload, askers, a, o.variant?.deadline_ms),
      ),
      block.protocol.warmup.seconds * 1000,
    );
    const share = workload.writes.share;
    const asked: Asked[] = [];
    const schedule: Planned[] = poissonSchedule(
      [workload.seed, 5, size, history, rate * 1000, index],
      rate / (1 - share),
      share,
      shape.guards,
      (kind, n, next) => {
        if (kind === "write") return writeRequest(workload, n, next);
        const [a] = askedBy(workload, choose, next, 1);
        asked.push(a as Asked);
        return guardRequest(workload, askers, a as Asked, o.variant?.deadline_ms);
      },
    );
    const span = (schedule.at(-1)?.t ?? 0) + 60_000;
    const gcFrom = gcSeen.length;
    const result: OpenResult = await s.client.open(
      s.transport,
      schedule,
      block.protocol.overload,
      span,
    );
    const end = abs();
    const series = await s.client.loadStop();
    const during = loadFigures(series, result.origin, end);
    const pauses = gcSeen
      .slice(gcFrom)
      .filter((g) => g.start >= result.origin && g.start <= end)
      .map((g) => [r3(g.start - result.origin), r3(g.duration), g.kind]);
    const quietOk = before.ok && quietBy(workload.quiet, during);
    const guards = result.samples.filter((x) => x.kind === "guard");
    const writes = result.samples.filter((x) => x.kind === "write");
    const durations = pauses.map((x) => x[1] as number);
    const wcols = joined(s.served, writes, result.origin);
    const record: GuardRecord = {
      record: "guard-run",
      backend,
      size,
      history,
      rate,
      run: index,
      role: shape.role,
      status: runStatus(result),
      quiet: { ok: quietOk, before, during },
      gc: {
        count: pauses.length,
        total_ms: r3(durations.reduce((a, b) => a + b, 0)),
        max_ms: Math.max(0, ...durations),
        pauses,
      },
      planned: result.planned,
      sent: result.sent,
      shed: result.shed,
      duration_ms: r3(end - result.origin),
      distinct: {
        askers: new Set(asked.map((a) => a.asker)).size,
        questions: new Set(asked.map((a) => `${a.asker}/${a.topic}`)).size,
      },
      adoption: {
        passes: s.served.passes
          .filter((x) => x.end >= result.origin && x.start <= end)
          .map((x) => [r3(x.start - result.origin), r3(x.end - x.start)]),
      },
      guards: {
        ...joined(s.served, guards, result.origin),
        // Card PC17: under a deadline, which answers it cut; one missed at the
        // log's lock recorded nothing, so it has no id and no stage times.
        ...(o.variant?.deadline_ms === undefined
          ? {}
          : {
              complete: guards.map((g) =>
                g.outcome !== "completed"
                  ? null
                  : g.id !== null && s.served.calls.get(g.id)?.complete === true,
              ),
            }),
      },
      writes: {
        intended_ms: wcols.intended_ms,
        sent_ms: wcols.sent_ms,
        arrived_ms: wcols.arrived_ms,
        service_ms: wcols.service_ms,
        status: wcols.status,
        outcome: wcols.outcome,
        allowed: wcols.returned,
      },
      errors: firstErrors(result.samples, s.served),
    };
    say(
      `${backend} ${size} h${history} at ${rate}/s run ${index}: ${guards.length} guards, ${writes.length} writes, ${record.status}, quiet ${quietOk}`,
    );
    return record;
  } finally {
    await s.done();
  }
}

/**
 * Runs the harness into `out`, each record appended as it is complete (a
 * cell's runs when the cell ends), so a stopped run leaves a file that
 * `append` continues. Without `append` the file is begun afresh. With it, the
 * file's header must name the same workload and code hash as now (cells
 * measured under another are never mixed), the cells, probes, seeds and skips
 * it holds are skipped, and a part record stands for this invocation's
 * header. Returns the records written.
 */
export async function writeSamples(options: {
  configPath: string;
  out: string;
  append: boolean;
  overrides?: Overrides;
  pgUrl?: string;
  say?: (line: string) => void;
}): Promise<number> {
  const { block } = loadGuard(options.configPath);
  const say = options.say ?? (() => {});
  mkdirSync(dirname(resolve(options.out)), { recursive: true });
  let done: MeasuredSoFar | undefined;
  if (options.append && existsSync(options.out)) {
    const text = readFileSync(options.out, "utf8");
    const repaired = repairSamples(text);
    if (repaired.text !== text) {
      // A stop inside a cell, or a torn last line: the file is cut back to its
      // last whole cell, written to a new file and moved over the old one.
      say(
        [
          repaired.dropped > 0
            ? `${repaired.dropped} run lines of a cell cut short dropped; that cell is measured again`
            : "",
          repaired.torn ? "a torn last line dropped" : "",
        ]
          .filter((s) => s !== "")
          .join("; "),
      );
      writeFileSync(`${options.out}.repair`, repaired.text, "utf8");
      renameSync(`${options.out}.repair`, options.out);
    }
    done = measuredSoFar(repaired.text);
    // What can be checked before a backend starts; the engines are checked by the part record.
    try {
      boundIdentity([
        ...[done.header, ...done.parts].map((r) => (r.identity ?? {}) as Record<string, unknown>),
        identityNow(block) as unknown as Record<string, unknown>,
      ]);
    } catch (e) {
      throw new Error(
        `--append: the file's cells were measured under another identity: ${(e as Error).message}`,
      );
    }
  } else writeFileSync(options.out, "", "utf8");
  let n = 0;
  let cell: string[] = [];
  for await (const record of runGuardBench({
    configPath: options.configPath,
    ...(options.overrides === undefined ? {} : { overrides: options.overrides }),
    ...(options.pgUrl === undefined ? {} : { pgUrl: options.pgUrl }),
    ...(options.say === undefined ? {} : { say: options.say }),
    ...(done === undefined ? {} : { done }),
  })) {
    const line =
      done !== undefined && record.record === "guard-header"
        ? partRecord([done.header, ...done.parts], record)
        : record;
    cell.push(JSON.stringify(line));
    n++;
    // A cell's runs wait for its end record, then go in one synced append.
    if (record.record === "guard-run") continue;
    syncedAppend(options.out, `${cell.join("\n")}\n`);
    cell = [];
  }
  return n;
}

/** Appends `text` in one write and syncs it to disk before returning. */
function syncedAppend(path: string, text: string): void {
  const fd = openSync(path, "a");
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** The part record that stands for an appended invocation's header: its identity must fold with every earlier part's. */
export function partRecord(earlier: readonly GuardRecord[], header: GuardRecord): GuardRecord {
  const first = earlier[0];
  try {
    boundIdentity([...earlier, header].map((r) => (r.identity ?? {}) as Record<string, unknown>));
  } catch (e) {
    throw new Error(`--append: this invocation's ${(e as Error).message}`);
  }
  // Cells found by two searches are two tables.
  const differ = ["protocol", "quiet", "retrieval"].filter(
    (f) => JSON.stringify(first?.[f]) !== JSON.stringify(header[f]),
  );
  if (differ.length > 0)
    throw new Error(
      `--append: this invocation's ${differ.join(", ")} differs from the file's header`,
    );
  return {
    record: "guard-part",
    identity: header.identity,
    protocol: header.protocol,
    quiet: header.quiet,
    overrides: header.overrides,
    backends: header.backends,
  };
}
/** --retrieval as given: the text index, or the plane's own match. */
function retrievalGiven(value: string): DeadlineRetrieval {
  if (value !== "index" && value !== "plane")
    throw new Error(`--retrieval must be index or plane, not ${value}`);
  return value;
}

/** The command line (see the module comment). */
async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      out: { type: "string" },
      sizes: { type: "string" },
      histories: { type: "string" },
      backends: { type: "string" },
      runs: { type: "string" },
      samples: { type: "string" },
      rates: { type: "string" },
      "probe-calls": { type: "string" },
      "warmup-calls": { type: "string" },
      "allow-loaded": { type: "boolean" },
      "pg-url": { type: "string" },
      append: { type: "boolean" },
      calibrate: { type: "boolean" },
      durability: { type: "string" },
      parity: { type: "boolean" },
      hidden: { type: "string" },
      deadlines: { type: "string" },
      retrieval: { type: "string" },
    },
  });
  if (!values.config || !values.out) {
    console.error(
      "usage: node packages/core/bench/guard.ts --config <file> --out <samples.jsonl> [--append] [overrides]",
    );
    process.exitCode = 2;
    return;
  }
  if (values.calibrate) {
    // The idle calibration alone: others' load over the workload's stated time.
    const { workload } = loadGuard(values.config);
    const client = new OpenLoopClient();
    try {
      const figures = await calibrate(client, workload.quiet.calibration_seconds);
      const record = { record: "guard-calibration", ...figures, limits: workload.quiet };
      mkdirSync(dirname(resolve(values.out)), { recursive: true });
      writeFileSync(values.out, `${JSON.stringify(record, null, 2)}\n`, "utf8");
      console.error(
        `gv2: others' load over ${figures.seconds} s: ${figures.other_mean.toFixed(2)} cores on average, ${figures.other_worst.toFixed(2)} at worst; written to ${values.out}`,
      );
    } finally {
      await client.loadStop();
      await client.close();
    }
    return;
  }
  const list = (v: string | undefined) => (v === undefined ? undefined : v.split(",").map(Number));
  const int = (v: string | undefined) => (v === undefined ? undefined : Number(v));
  const overrides: Overrides = {
    ...(values.sizes === undefined ? {} : { sizes: list(values.sizes) }),
    ...(values.histories === undefined ? {} : { histories: list(values.histories) }),
    ...(values.backends === undefined ? {} : { backends: values.backends.split(",") as Backend[] }),
    ...(values.runs === undefined ? {} : { runs: int(values.runs) }),
    ...(values.samples === undefined ? {} : { samples: int(values.samples) }),
    ...(values.rates === undefined ? {} : { rates: list(values.rates) }),
    ...(values["probe-calls"] === undefined ? {} : { probeCalls: int(values["probe-calls"]) }),
    ...(values["warmup-calls"] === undefined ? {} : { warmupCalls: int(values["warmup-calls"]) }),
    ...(values["allow-loaded"] ? { allowLoaded: true } : {}),
    ...(values.durability === undefined ? {} : { durability: checkDurability(values.durability) }),
    ...(values.hidden === undefined ? {} : { hidden: list(values.hidden) }),
    ...(values.deadlines === undefined ? {} : { deadlines: list(values.deadlines) }),
    ...(values.retrieval === undefined ? {} : { retrieval: retrievalGiven(values.retrieval) }),
  };
  if (values.parity && values.deadlines !== undefined)
    throw new Error("--parity and --deadlines measure different cells: give one of them");
  if (values.retrieval !== undefined && values.parity)
    throw new Error(
      "--retrieval chooses how the table's cells and the deadline cells fetch: not with --parity",
    );
  const started = Date.now();
  if (values.parity || values.deadlines !== undefined) {
    // Card GV8's parity cells or card GV7's deadline cells alone, to their own samples file.
    const card = values.parity ? "gv8" : "gv7";
    const bench = values.parity ? runParityBench : runDeadlineBench;
    mkdirSync(dirname(resolve(values.out)), { recursive: true });
    const partial = `${values.out}.partial`;
    writeFileSync(partial, "", "utf8");
    let records = 0;
    for await (const record of bench({
      configPath: values.config,
      overrides,
      ...(values["pg-url"] === undefined ? {} : { pgUrl: values["pg-url"] }),
      say: (line) => console.error(`${card}: ${line}`),
    })) {
      syncedAppend(partial, `${JSON.stringify(record)}\n`);
      records++;
    }
    renameSync(partial, values.out);
    console.error(
      `${card}: wrote ${records} records to ${values.out} in ${Math.round((Date.now() - started) / 1000)} s`,
    );
    return;
  }
  const n = await writeSamples({
    configPath: values.config,
    out: values.out,
    append: values.append === true,
    overrides,
    ...(values["pg-url"] === undefined ? {} : { pgUrl: values["pg-url"] }),
    say: (line) => console.error(`gv2: ${line}`),
  });
  console.error(
    `gv2: wrote ${n} records to ${values.out} in ${Math.round((Date.now() - started) / 1000)} s`,
  );
}
if (import.meta.main) await main();
