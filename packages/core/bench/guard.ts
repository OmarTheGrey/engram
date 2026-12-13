// The guard latency harness (card GV2; ADR 0073, decision 14).
//
//   node packages/core/bench/guard.ts --config research/configs/perf-budget.json --out <samples.jsonl>
//     [--sizes 1000,10000] [--backends sqlite] [--runs 5] [--samples 2000] [--rates 20,40]
//     [--probe-calls 200] [--warmup-calls 50] [--allow-loaded] [--pg-url postgres://...] [--append]
//
// It reads the config's guard block and the workload file it names (checking
// the file's sha256), and for each backend and size:
//
// 1. Seeds a template log with the workload's population through the bulk
//    loader (seed-loader.ts: the events Plane.write would append, in batches,
//    the hash chain kept), on a log opened as the opener opens one (migrated,
//    the chain and the log's digest key kept), and verifies its chain.
// 2. Probes the work of one guard alone: guards one at a time through the
//    served route, each stage's time recorded (the share of each stage).
// 3. Sweeps the arrival rate as the workload file states (from 20 guards a
//    second, doubling while p99 holds, halving while it does not), and runs
//    each rate `runs` times, each run on a fresh copy of the template: the
//    quiet-machine check, a warm-up, then `samples` guards (and the writes the
//    mix adds) sent open-loop (open-loop.ts) to `engram serve`'s app on
//    loopback.
//
// The app is the server package's own (createApp under listen(), the waiver
// --insecure-loopback, the decision export on with an in-process sink), over
// a workspace built as the opener builds one (workspaceOf with the attesting
// handle, the chain, the digest key and the performance.now timer), on a store
// without search, so the fetch stage is the plane's own match. Each guard's
// five stage times come from the export's span of its read event
// (engram.guard.<stage>_ms), never from the served response, which carries
// none (card GV1's fix pass); its statements and rows read from a counting
// handle under the log's own, attributed to the call through an
// AsyncLocalStorage; its work alone from the plane call's own duration. The
// main thread's garbage-collection pauses come from a PerformanceObserver on
// `gc`. Every record goes to the samples file as it is made (to a .partial
// file renamed at the end), and research/scripts/perf_budget.py computes the
// table from it (AGENTS.md rule 9). Timings are not byte-stable, so the
// samples are the measurement.
import { AsyncLocalStorage } from "node:async_hooks";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { cpus, platform, release, tmpdir, totalmem } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { PerformanceObserver, constants as perf } from "node:perf_hooks";
import { parseArgs, promisify } from "node:util";
import { createFakeAdapter } from "@engram/adapters";
import { attestingDb } from "../../server/src/attest.ts";
import { type DecisionSink, startExport } from "../../server/src/export.ts";
import { listen } from "../../server/src/listen.ts";
import { keepLogChain, keepLogDigestKey, workspaceOf } from "../../server/src/workspace.ts";
import type { Actor } from "../src/actor.ts";
import type { Adapter } from "../src/adapter.ts";
import type { Db, Statement } from "../src/db/db.ts";
import { migrate } from "../src/db/migrate.ts";
import { openPostgres } from "../src/db/postgres.ts";
import { openSqlite } from "../src/db/sqlite.ts";
import { verifyChain } from "../src/log/verify.ts";
import { GUARD_STAGES, type GuardStage } from "../src/plane/guard.ts";
import type { Plane, PlaneDeps } from "../src/plane.ts";
import { loadPreset } from "../src/policy/load.ts";
import type { MemoryItem } from "../src/schema.ts";
import { startEmbeddedPostgres } from "../test/db/embedded-postgres.ts";
import {
  cpuBusyShare,
  OpenLoopClient,
  type OpenResult,
  type Planned,
  percentile,
  poissonSchedule,
  type Sample,
} from "./open-loop.ts";
import { seedItems } from "./seed-loader.ts";
import {
  draw,
  GUARD_EVENT_RANGE,
  GUARD_SEED_EVENT_RANGE,
  GUARD_WRITE_RANGE,
  type GuardWorkload,
  generator,
  guardAsker,
  guardContent,
  guardPopulation,
  guardWorkloadOf,
  guardWriter,
  item,
  itemId,
  orgScope,
  topicWord,
} from "./workload.ts";

export type Backend = "sqlite" | "postgres";

/** The config's guard block (research/configs/perf-budget.json). */
export interface GuardBlock {
  workload: { path: string; sha256: string };
  samples: string;
  level: { p99_ms: number; p50_ms: number; items: number; guards_per_second: number };
  protocol: {
    backends: Backend[];
    runs: number;
    samples_per_run: number;
    min_samples: number;
    min_runs: number;
    seed_batch: number;
    warmup: { calls: number; seconds: number };
    probe: { calls: number; seconds: number };
    overload: { oldest_ms: number; outstanding: number };
    bootstrap: { resamples: number; seed: number; level: number };
  };
  quiet: {
    cpu_busy_max: number;
    sample_seconds: number;
    other_node_max: number;
    during_cpu_busy_max: number;
    wait_seconds: number;
    recheck_seconds: number;
  };
}

/** What a measurement may narrow, each recorded in the header; the script judges by the config. */
export interface Overrides {
  sizes?: number[];
  backends?: Backend[];
  runs?: number;
  samples?: number;
  rates?: number[];
  probeCalls?: number;
  warmupCalls?: number;
  allowLoaded?: boolean;
}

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
  return { block, workload: guardWorkloadOf(JSON.parse(bytes.toString("utf8"))) };
}

// The quiet-machine protocol.

export interface ProcessRow {
  pid: number;
  ppid: number;
  name: string;
}

/** Node processes in the table that are neither `self` nor one of its ancestors. */
export function otherNodeProcesses(table: readonly ProcessRow[], self: number): number {
  const byPid = new Map(table.map((r) => [r.pid, r]));
  const mine = new Set<number>();
  for (let p: number | undefined = self; p !== undefined && !mine.has(p); p = byPid.get(p)?.ppid)
    mine.add(p);
  return table.filter((r) => /^node(\.exe)?$/i.test(r.name) && !mine.has(r.pid)).length;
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
            { maxBuffer: 1 << 24 },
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

/** CPU busy share over `seconds`, and the other node processes at the end. */
async function sampleQuiet(seconds: number): Promise<{ cpu_busy: number; other_node: number }> {
  const before = cpus();
  await sleep(seconds * 1000);
  const cpu_busy = cpuBusyShare(before, cpus());
  const other_node = otherNodeProcesses(await processTable(), process.pid);
  return { cpu_busy, other_node };
}

export interface QuietBefore {
  cpu_busy: number;
  other_node: number;
  waited_s: number;
  ok: boolean;
}

/** Waits for a quiet machine up to the protocol's limit; never refuses, says what it found. */
async function waitQuiet(q: GuardBlock["quiet"], allowLoaded: boolean, say: (s: string) => void) {
  const started = Date.now();
  for (;;) {
    const s = await sampleQuiet(q.sample_seconds);
    const ok = s.cpu_busy <= q.cpu_busy_max && s.other_node <= q.other_node_max;
    const waited_s = (Date.now() - started) / 1000;
    if (ok || allowLoaded || waited_s >= q.wait_seconds)
      return { ...s, waited_s, ok } as QuietBefore;
    say(
      `not quiet (CPU busy ${(100 * s.cpu_busy).toFixed(1)} percent, ${s.other_node} other node processes); waiting`,
    );
    await sleep(q.recheck_seconds * 1000);
  }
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
    transaction: (fn) => inner.transaction(fn),
    close: () => inner.close(),
  };
}

interface CallRecord extends CallCounts {
  service: number;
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
  close(): Promise<void>;
}

/** Serves the workspace over `db` and `adapter` on loopback, instrumented as the module comment says. */
async function serve(
  raw: Db,
  adapter: Adapter,
  workload: GuardWorkload,
  firstId: number,
  /** Whether the client stopped the run as overloaded: then every call not yet begun is refused. */
  stopped: () => boolean,
): Promise<Served> {
  const { db, deps } = openedLog(raw);
  let ids = firstId;
  const ws = workspaceOf({
    ...deps,
    adapter,
    policy: loadPreset(workload.policy),
    newId: () => itemId(GUARD_EVENT_RANGE, ++ids),
    timer: () => performance.now(),
  });
  const calls = new Map<string, CallRecord>();
  const timed = async <T>(fn: () => Promise<T>, idOf: (r: T) => string): Promise<T> => {
    if (stopped()) throw new Error("the harness stopped this run as overloaded");
    const counts: CallCounts = { statements: 0, rows: 0 };
    const t0 = performance.now();
    const r = await calling.run(counts, fn);
    calls.set(idOf(r), { ...counts, service: performance.now() - t0 });
    return r;
  };
  const plane = new Proxy(ws.plane, {
    get(target, prop, receiver) {
      if (prop === "guard")
        return (actor: Actor, q: Parameters<Plane["guard"]>[1]) =>
          timed(
            () => target.guard(actor, q),
            (r) => r.decision_id,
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
  const decisions = startExport(db, [sink], (e) => errors.push(String(e)));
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
  return {
    url: listening.url,
    calls,
    stages,
    errors,
    close: async () => {
      await listening.close();
      await decisions.close();
      db.close();
    },
  };
}

// The backends: a template per size, a fresh copy per run.

interface Template {
  open(): Promise<{ raw: Db; drop(): Promise<void> }>;
  records: MemoryItem[];
  /** The last event id the template's log used. */
  lastId: number;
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

async function seedInto(
  raw: Db,
  workload: GuardWorkload,
  size: number,
  batch: number,
  say: (s: string) => void,
) {
  migrate(raw);
  const db = raw;
  keepLogChain(db);
  keepLogDigestKey(db);
  const adapter = createFakeAdapter({ search: false });
  let ids = 0;
  const population = guardPopulation(workload, size);
  const t0 = performance.now();
  const report = await seedItems({ db, adapter, policy: loadPreset(workload.policy) }, population, {
    at: workload.at,
    newId: () => itemId(GUARD_SEED_EVENT_RANGE, ++ids),
    batch,
    progress: (n) => {
      if (n % 20_000 === 0) say(`seeded ${n} of ${size}`);
    },
  });
  const ms = performance.now() - t0;
  const v0 = performance.now();
  const chain = verifyChain(db);
  const verifyMs = performance.now() - v0;
  const scopes = Array.from({ length: workload.organisation.team_scopes }, (_, s) => orgScope(s));
  const records = (await Promise.all(scopes.map((s) => adapter.list(s)))).flat();
  return {
    records,
    lastId: ids,
    seed: {
      items: report.items,
      events: report.events,
      batches: report.batches,
      batch,
      ms,
      chain: {
        verdict: chain.verdict,
        intact: chain.first_break === null,
        events: chain.counts.events,
        ms: verifyMs,
      },
    },
  };
}

async function sqliteHost(): Promise<BackendHost> {
  const dir = await mkdtemp(join(tmpdir(), "engram-gv2-"));
  const probe = openSqlite(join(dir, "probe.db"));
  const info = {
    sqlite_version: String(probe.prepare("SELECT sqlite_version() AS v").get()?.v),
    journal_mode: String(probe.prepare("PRAGMA journal_mode").get()?.journal_mode),
    synchronous: Number(probe.prepare("PRAGMA synchronous").get()?.synchronous),
    synchronous_names: "0 off, 1 normal, 2 full, 3 extra",
  };
  probe.close();
  let runs = 0;
  return {
    name: "sqlite",
    info,
    async template(workload, size, batch, say) {
      const path = join(dir, `seed-${size}.db`);
      const raw = openSqlite(path);
      let seeded: Awaited<ReturnType<typeof seedInto>>;
      try {
        seeded = await seedInto(raw, workload, size, batch, say);
      } finally {
        // Closing checkpoints the WAL into the file, so a copy of the file is the whole log.
        raw.close();
      }
      return {
        ...seeded,
        async open() {
          const copy = join(dir, `run-${++runs}.db`);
          copyFileSync(path, copy);
          return {
            raw: openSqlite(copy),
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

async function postgresHost(given: string | undefined): Promise<BackendHost> {
  const server = given === undefined ? await startEmbeddedPostgres() : undefined;
  const url = given ?? (server?.url as string);
  // CREATE DATABASE ... TEMPLATE and DROP DATABASE wait for a checkpoint,
  // which on a server shared with a test suite can pass the Db's default
  // 30-second statement timeout (POSTGRES_TIMEOUT_MS); the admin handle
  // allows five minutes.
  const admin = openPostgres(url, { timeoutMs: 300_000 });
  const show = (name: string) => String(admin.prepare(`SHOW ${name}`).get()?.[name]);
  const info = {
    server_version: show("server_version"),
    synchronous_commit: show("synchronous_commit"),
    fsync: show("fsync"),
    wal_sync_method: show("wal_sync_method"),
    full_page_writes: show("full_page_writes"),
    embedded: given === undefined,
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
      const raw = openPostgres(withDatabase(url, name));
      let seeded: Awaited<ReturnType<typeof seedInto>>;
      try {
        seeded = await seedInto(raw, workload, size, batch, say);
      } finally {
        raw.close();
      }
      return {
        ...seeded,
        async open() {
          const copy = `${tag}_run_${++runs}`;
          admin.exec(`CREATE DATABASE ${copy} TEMPLATE ${name}`);
          return {
            raw: openPostgres(withDatabase(url, copy)),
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

function guardBody(workload: GuardWorkload, next: () => number): string {
  const asker = guardAsker(workload, draw(next, workload.askers.count));
  return JSON.stringify({
    actor: asker,
    question: topicWord(draw(next, workload.questions.topics)),
    k: workload.questions.k,
  });
}

function writeBody(workload: GuardWorkload, n: number, next: () => number): string {
  const { team_scopes, writers_per_scope } = workload.organisation;
  const s = draw(next, team_scopes);
  const writer = guardWriter(s, draw(next, writers_per_scope));
  const topic = draw(next, workload.questions.topics);
  const base = item(
    itemId(GUARD_WRITE_RANGE, n + 1),
    orgScope(s),
    writer.id,
    guardContent(next, topic, 1_000_000 + n),
  );
  return JSON.stringify({
    actor: writer,
    item: {
      ...base,
      confidence: workload.organisation.confidence,
      valid_from: workload.valid_from,
      provenance: { ...base.provenance, ref: "bench/gv2", actor: writer.id },
    },
  });
}

interface Session {
  served: Served;
  client: OpenLoopClient;
  done(): Promise<void>;
}

async function session(template: Template, workload: GuardWorkload): Promise<Session> {
  const copy = await template.open();
  const adapter = createFakeAdapter({ search: false });
  for (const record of template.records) await adapter.write(record);
  const client = new OpenLoopClient();
  const served = await serve(copy.raw, adapter, workload, template.lastId, () => client.stopped());
  return {
    served,
    client,
    async done() {
      await client.close();
      await served.close();
      await copy.drop();
    },
  };
}

/** The stage times, counts and work of each answered guard, in the order given. */
function joined(served: Served, samples: readonly Sample[]) {
  const col = (f: (s: Sample) => number | null) => samples.map(f);
  const call = (s: Sample) => (s.id === null ? undefined : served.calls.get(s.id));
  const stage = (s: Sample, g: GuardStage) => {
    const t = s.id === null ? undefined : served.stages.get(s.id)?.[g];
    return t === undefined ? null : r3(t);
  };
  return {
    service_ms: col((s) => {
      const c = call(s);
      return c === undefined ? null : r3(c.service);
    }),
    ...Object.fromEntries(GUARD_STAGES.map((g) => [`${g}_ms`, col((s) => stage(s, g))])),
    rows: col((s) => call(s)?.rows ?? null),
    statements: col((s) => call(s)?.statements ?? null),
    returned: col((s) => s.returned),
    status: col((s) => s.status),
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

/** Runs the harness; yields each record as it is made. */
export async function* runGuardBench(options: BenchOptions): AsyncGenerator<GuardRecord> {
  const say = options.say ?? (() => {});
  const { block, workload } = loadGuard(options.configPath);
  const o = options.overrides ?? {};
  const p = block.protocol;
  const sizes = o.sizes ?? workload.items;
  const backends = o.backends ?? p.backends;
  const runs = o.runs ?? p.runs;
  const perRun = o.samples ?? p.samples_per_run;
  const allowLoaded = o.allowLoaded === true;
  watchGc();
  const hosts: BackendHost[] = [];
  try {
    for (const b of backends)
      hosts.push(b === "sqlite" ? await sqliteHost() : await postgresHost(options.pgUrl));
    const overrides = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
    yield {
      record: "guard-header",
      workload_sha256: block.workload.sha256,
      protocol: block.protocol,
      quiet: block.quiet,
      overrides,
      node: process.version,
      machine: machine(),
      backends: Object.fromEntries(hosts.map((h) => [h.name, h.info])),
    };
    for (const host of hosts) {
      for (const size of sizes) {
        say(`${host.name} ${size}: seeding`);
        const template = await host.template(workload, size, p.seed_batch, say);
        try {
          yield { record: "guard-seed", backend: host.name, size, ...template.seed };
          say(`${host.name} ${size}: seeded in ${Math.round(Number(template.seed.ms))} ms`);
          const probe = yield* probeWork(
            host.name,
            size,
            template,
            workload,
            block,
            o,
            allowLoaded,
            say,
          );
          const capacity = probe;
          const tried: { rate: number; holds: boolean }[] = [];
          const queue = o.rates === undefined ? undefined : [...o.rates];
          for (;;) {
            let rate: number | null;
            if (queue !== undefined) rate = queue.shift() ?? null;
            else {
              const step = nextRate(workload.arrivals, tried, capacity);
              for (const skipped of step.skipped)
                yield {
                  record: "guard-skip",
                  backend: host.name,
                  size,
                  rate: skipped,
                  why: `above the measured capacity of ${capacity?.toFixed(2)} guards a second (one over the median work per guard)`,
                };
              rate = step.rate;
            }
            if (rate === null) break;
            const latencies: number[] = [];
            let overloaded = false;
            for (let r = 0; r < runs && !overloaded; r++) {
              const record = await oneRun(
                host.name,
                size,
                rate,
                r,
                template,
                workload,
                block,
                perRun,
                allowLoaded,
                o,
                say,
              );
              overloaded = record.status === "overloaded";
              const g = record.guards as {
                intended_ms: number[];
                arrived_ms: number[];
                status: number[];
              };
              g.status.forEach((s, i) => {
                if (s === 200)
                  latencies.push((g.arrived_ms[i] as number) - (g.intended_ms[i] as number));
              });
              yield record;
            }
            const p99 = latencies.length > 0 ? percentile(latencies, 99) : Number.POSITIVE_INFINITY;
            const holds = !overloaded && p99 <= block.level.p99_ms;
            say(
              `${host.name} ${size} at ${rate}/s: p99 ${p99.toFixed(1)} ms, ${holds ? "holds" : "does not hold"}${overloaded ? " (overloaded)" : ""}`,
            );
            tried.push({ rate, holds });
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

/** The probe: guards one at a time on a fresh copy; yields its record and returns the capacity. */
async function* probeWork(
  backend: Backend,
  size: number,
  template: Template,
  workload: GuardWorkload,
  block: GuardBlock,
  o: Overrides,
  allowLoaded: boolean,
  say: (s: string) => void,
): AsyncGenerator<GuardRecord, number | null> {
  const s = await session(template, workload);
  try {
    const quiet = await waitQuiet(block.quiet, allowLoaded, say);
    const next = generator([workload.seed, 3, size]);
    const calls = o.probeCalls ?? block.protocol.probe.calls;
    const warm = Array.from(
      { length: Math.min(calls, o.warmupCalls ?? block.protocol.warmup.calls) },
      () => ({
        path: "/guard",
        body: guardBody(workload, next),
      }),
    );
    await s.client.sequential(s.served.url, warm, block.protocol.warmup.seconds * 1000);
    const requests = Array.from({ length: calls }, () => ({
      path: "/guard",
      body: guardBody(workload, next),
    }));
    const samples = (
      await s.client.sequential(s.served.url, requests, block.protocol.probe.seconds * 1000)
    ).filter((x) => x.status === 200);
    const cols = joined(s.served, samples);
    const service = (cols.service_ms as (number | null)[]).filter((x): x is number => x !== null);
    const median = service.length > 0 ? percentile(service, 50) : null;
    const { status: _s, returned: _r, ...kept } = cols;
    yield {
      record: "guard-probe",
      backend,
      size,
      calls: samples.length,
      quiet,
      route_ms: samples.map((x) => r3(x.arrived - x.sent)),
      ...kept,
      errors: s.served.errors.slice(0, 5),
    };
    say(
      `${backend} ${size}: probe, ${samples.length} guards, median work ${median?.toFixed(2)} ms`,
    );
    return median === null || median <= 0 ? null : 1000 / median;
  } finally {
    await s.done();
  }
}

async function oneRun(
  backend: Backend,
  size: number,
  rate: number,
  index: number,
  template: Template,
  workload: GuardWorkload,
  block: GuardBlock,
  perRun: number,
  allowLoaded: boolean,
  o: Overrides,
  say: (s: string) => void,
): Promise<GuardRecord> {
  const s = await session(template, workload);
  try {
    const before = await waitQuiet(block.quiet, allowLoaded, say);
    const warmNext = generator([workload.seed, 4, size, rate * 1000, index]);
    const warm = Array.from({ length: o.warmupCalls ?? block.protocol.warmup.calls }, () => ({
      path: "/guard",
      body: guardBody(workload, warmNext),
    }));
    await s.client.sequential(s.served.url, warm, block.protocol.warmup.seconds * 1000);
    const share = workload.writes.share;
    const schedule: Planned[] = poissonSchedule(
      [workload.seed, 5, size, rate * 1000, index],
      rate / (1 - share),
      share,
      perRun,
      (kind, n, next) =>
        kind === "guard"
          ? { path: "/guard", body: guardBody(workload, next) }
          : { path: "/items", body: writeBody(workload, n, next) },
    );
    const span = (schedule.at(-1)?.t ?? 0) + 60_000;
    const gcFrom = gcSeen.length;
    const result: OpenResult = await s.client.open(
      s.served.url,
      schedule,
      block.protocol.overload,
      span,
    );
    const end = performance.timeOrigin + performance.now();
    const pauses = gcSeen
      .slice(gcFrom)
      .filter((g) => g.start >= result.origin && g.start <= end)
      .map((g) => [r3(g.start - result.origin), r3(g.duration), g.kind]);
    const after = otherNodeProcesses(await processTable(), process.pid);
    const meanCpu =
      result.cpu.length > 0 ? result.cpu.reduce((a, b) => a + b, 0) / result.cpu.length : 0;
    const quietOk =
      before.ok &&
      after <= block.quiet.other_node_max &&
      meanCpu <= block.quiet.during_cpu_busy_max;
    const byKind = (k: "guard" | "write") =>
      result.samples.filter((x) => x.kind === k).sort((a, b) => a.intended - b.intended);
    const rel = (xs: readonly Sample[], f: (x: Sample) => number) =>
      xs.map((x) => r3(f(x) - result.origin));
    const guards = byKind("guard");
    const writes = byKind("write");
    const durations = pauses.map((x) => x[1] as number);
    const record: GuardRecord = {
      record: "guard-run",
      backend,
      size,
      rate,
      run: index,
      status: result.overloaded ? "overloaded" : "complete",
      quiet: {
        ok: quietOk,
        before,
        during: {
          cpu_busy_mean: meanCpu,
          cpu_busy_max: Math.max(0, ...result.cpu),
          other_node_after: after,
        },
      },
      gc: {
        count: pauses.length,
        total_ms: r3(durations.reduce((a, b) => a + b, 0)),
        max_ms: Math.max(0, ...durations),
        pauses,
      },
      planned: result.planned,
      sent: result.sent,
      completed: result.samples.length,
      duration_ms: r3(end - result.origin),
      guards: {
        intended_ms: rel(guards, (x) => x.intended),
        sent_ms: rel(guards, (x) => x.sent),
        arrived_ms: rel(guards, (x) => x.arrived),
        ...joined(s.served, guards),
      },
      writes: {
        intended_ms: rel(writes, (x) => x.intended),
        sent_ms: rel(writes, (x) => x.sent),
        arrived_ms: rel(writes, (x) => x.arrived),
        service_ms: writes.map((x) => {
          const c = x.id === null ? undefined : s.served.calls.get(x.id);
          return c === undefined ? null : r3(c.service);
        }),
        allowed: writes.map((x) => x.returned),
        status: writes.map((x) => x.status),
      },
      errors: s.served.errors.slice(0, 5),
    };
    say(
      `${backend} ${size} at ${rate}/s run ${index}: ${guards.length} guards, ${writes.length} writes, ${record.status}, quiet ${quietOk}`,
    );
    return record;
  } finally {
    await s.done();
  }
}

/**
 * The header of a samples file to append to. Refuses a file that is not a
 * guard samples file, or that already holds a backend and size this
 * invocation would measure (a cell measured twice would pool two runs' worth
 * of one size under one key).
 */
export function appendable(text: string, sizes: readonly number[], backends: readonly Backend[]) {
  const lines = text
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as GuardRecord);
  const header = lines[0];
  if (header?.record !== "guard-header")
    throw new Error("--append: the file is no guard samples file");
  for (const r of lines)
    if (
      r.record === "guard-seed" &&
      backends.includes(r.backend as Backend) &&
      sizes.includes(Number(r.size))
    )
      throw new Error(
        `--append: the file already holds ${String(r.backend)} at ${String(r.size)} items`,
      );
  return header;
}

/** The part record that stands for an appended invocation's header, which must agree with the file's. */
export function partRecord(earlier: GuardRecord, header: GuardRecord): GuardRecord {
  for (const field of ["workload_sha256", "protocol", "quiet", "node", "machine"])
    if (JSON.stringify(earlier[field]) !== JSON.stringify(header[field]))
      throw new Error(`--append: this invocation's ${field} differs from the file's header`);
  return { record: "guard-part", overrides: header.overrides, backends: header.backends };
}

/** The command line (see the module comment). */
async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      out: { type: "string" },
      sizes: { type: "string" },
      backends: { type: "string" },
      runs: { type: "string" },
      samples: { type: "string" },
      rates: { type: "string" },
      "probe-calls": { type: "string" },
      "warmup-calls": { type: "string" },
      "allow-loaded": { type: "boolean" },
      "pg-url": { type: "string" },
      append: { type: "boolean" },
    },
  });
  if (!values.config || !values.out) {
    console.error(
      "usage: node packages/core/bench/guard.ts --config <file> --out <samples.jsonl> [--append] [overrides]",
    );
    process.exitCode = 2;
    return;
  }
  const list = (v: string | undefined) => (v === undefined ? undefined : v.split(",").map(Number));
  const int = (v: string | undefined) => (v === undefined ? undefined : Number(v));
  const overrides: Overrides = {
    ...(values.sizes === undefined ? {} : { sizes: list(values.sizes) }),
    ...(values.backends === undefined ? {} : { backends: values.backends.split(",") as Backend[] }),
    ...(values.runs === undefined ? {} : { runs: int(values.runs) }),
    ...(values.samples === undefined ? {} : { samples: int(values.samples) }),
    ...(values.rates === undefined ? {} : { rates: list(values.rates) }),
    ...(values["probe-calls"] === undefined ? {} : { probeCalls: int(values["probe-calls"]) }),
    ...(values["warmup-calls"] === undefined ? {} : { warmupCalls: int(values["warmup-calls"]) }),
    ...(values["allow-loaded"] ? { allowLoaded: true } : {}),
  };
  mkdirSync(dirname(resolve(values.out)), { recursive: true });
  const partial = `${values.out}.partial`;
  // --append continues a samples file another invocation wrote (a table
  // measured in parts, each under the time one command may take): its header
  // stays, this invocation's header must agree with it, and a part record
  // states what this invocation narrowed.
  const existing = values.append && existsSync(values.out) ? readFileSync(values.out, "utf8") : "";
  const { block, workload } = loadGuard(values.config);
  const earlier =
    existing === ""
      ? undefined
      : appendable(
          existing,
          overrides.sizes ?? workload.items,
          overrides.backends ?? block.protocol.backends,
        );
  writeFileSync(partial, existing, "utf8");
  let n = 0;
  const started = Date.now();
  for await (const record of runGuardBench({
    configPath: values.config,
    overrides,
    ...(values["pg-url"] === undefined ? {} : { pgUrl: values["pg-url"] }),
    say: (line) => console.error(`gv2: ${line}`),
  })) {
    const line =
      earlier !== undefined && record.record === "guard-header"
        ? partRecord(earlier, record)
        : record;
    appendFileSync(partial, `${JSON.stringify(line)}\n`, "utf8");
    n++;
  }
  renameSync(partial, values.out);
  console.error(
    `gv2: wrote ${n} records to ${values.out} in ${Math.round((Date.now() - started) / 1000)} s`,
  );
}

if (import.meta.main) await main();
