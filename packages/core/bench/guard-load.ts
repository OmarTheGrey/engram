// The load and soak harness (card GV22; ADR 0072 decisions 4, 5 and 6, ADR
// 0073 decisions 9 and 15).
//
//   node packages/core/bench/guard-load.ts --config research/configs/guard-load.json --out <samples.jsonl>
//     [--smoke] [--allow-loaded] [--rates 40,80] [--seconds 600] [--size 100000] [--history 100000]
//
// For the config's population (card GV2's workload file, checked by its
// sha256) it seeds a template SQLite log through card GV2's bulk loader
// (seed-loader.ts: the items, then the read history, the chain and the digest
// key kept as the opener keeps them), then, for each rate, on a fresh copy:
//
// 1. serves `engram serve`'s app on loopback (listen(), the waiver, the
//    performance.now timer) with admission control on at the config's limits
//    (packages/server/src/admission.ts), each guard recorded with its asker,
//    question, the items it returned and the reach epoch (card GV4) it was
//    answered at;
// 2. drives it open-loop with card GV2's generator (open-loop.ts) at the rate
//    for the stated seconds: guards drawn as the workload draws them, a share
//    of them with a deadline (card GV7), and the workload's share of writes,
//    shed by the client only past a ceiling far above the server's queue, so
//    the server's admission control does the refusing;
// 3. counts what admission did, the server's released-nothing statistics,
//    the log's bytes and events before and after, the events appended by
//    kind (an epoch moved only by allowed writes of new items is what lets
//    the replay below stand for the projection each answer was given at),
//    the main thread's busy time (the server's CPU), and each second's load;
// 4. replays every answer that returned items unloaded, one at a time, as a
//    guard over its own ids (card GV40) with the same question and time: what
//    the same call admits at the same projection. research/scripts/guard_load.py
//    counts an item returned under load that the replay does not admit as a
//    violation; zero are required.
//
// --smoke runs the config's smoke block (a small population, one rate, a few
// seconds), never a result. Every record goes to the samples file as it is
// made. No model is called and nothing leaves the machine.

import { createHash } from "node:crypto";
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { cpus, platform, release, tmpdir, totalmem } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createFakeAdapter } from "@engram/adapters";
import { Admission } from "../../server/src/admission.ts";
import { attestingDb } from "../../server/src/attest.ts";
import { GuardStats } from "../../server/src/guard-stats.ts";
import { listen } from "../../server/src/listen.ts";
import { keepLogChain, keepLogDigestKey, workspaceOf } from "../../server/src/workspace.ts";
import type { Actor } from "../src/actor.ts";
import type { Db } from "../src/db/db.ts";
import { migrate } from "../src/db/migrate.ts";
import { openSqlite } from "../src/db/sqlite.ts";
import { REACH_KEY_SQL } from "../src/plane/principal.ts";
import type { GuardQuery, Plane } from "../src/plane.ts";
import { loadPreset } from "../src/policy/load.ts";
import type { MemoryItem } from "../src/schema.ts";
import { loadFigures } from "./guard.ts";
import { OpenLoopClient, type Planned, poissonSchedule } from "./open-loop.ts";
import { seedItems, seedReads } from "./seed-loader.ts";
import {
  askedBy,
  askerChooser,
  draw,
  GUARD_EVENT_RANGE,
  GUARD_SEED_EVENT_RANGE,
  GUARD_WRITE_RANGE,
  type GuardWorkload,
  guardAskers,
  guardContent,
  guardHistory,
  guardPopulation,
  guardWorkloadOf,
  guardWriter,
  item,
  itemId,
  orgScope,
  topicWord,
} from "./workload.ts";

export const REPO = resolve(import.meta.dirname, "../../..");

/** The config's shape (research/configs/guard-load.json), as far as the harness reads it. */
export interface LoadConfig {
  seed: number;
  workload: { path: string; sha256: string };
  size: number;
  history: number;
  rates: number[];
  seconds: number;
  write_share: number;
  k: number;
  deadline: { share: number; ms: number };
  admission: {
    queue: number;
    share: number;
    rate: { per_second: number; burst: number } | null;
    wait_ms: number | null;
  };
  client: { ceiling: number; request_timeout_ms: number };
  smoke: { size: number; history: number; rates: number[]; seconds: number };
}

/** The run's shape after --smoke and the overrides. */
export interface RunShape {
  smoke: boolean;
  size: number;
  history: number;
  rates: number[];
  seconds: number;
}

/** The shape a run takes: the config's, its smoke block's under --smoke, then each override. */
export function runShape(
  config: LoadConfig,
  o: { smoke?: boolean; rates?: number[]; seconds?: number; size?: number; history?: number },
): RunShape {
  const base = o.smoke === true ? config.smoke : config;
  const size = o.size ?? base.size;
  const teams = 25;
  if (size % teams !== 0)
    throw new Error(`the size ${size} is not a multiple of the ${teams} team scopes`);
  return {
    smoke: o.smoke === true,
    size,
    history: o.history ?? base.history,
    rates: o.rates ?? base.rates,
    seconds: o.seconds ?? base.seconds,
  };
}

/** Whether a run of this shape is the config's full run (else it is never a result). */
export const isFull = (config: LoadConfig, s: RunShape) =>
  !s.smoke &&
  s.size === config.size &&
  s.history === config.history &&
  s.seconds === config.seconds &&
  JSON.stringify(s.rates) === JSON.stringify(config.rates);

/** The workload file the config names, refused when its sha256 differs. */
export function loadWorkload(config: LoadConfig): GuardWorkload {
  const path = isAbsolute(config.workload.path)
    ? config.workload.path
    : join(REPO, config.workload.path);
  const bytes = readFileSync(path);
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== config.workload.sha256)
    throw new Error(
      `the workload file has sha256 ${sha}, not the config's ${config.workload.sha256}`,
    );
  return guardWorkloadOf(JSON.parse(bytes.toString("utf8")));
}

/** A guard of the run: an asker drawn as the workload draws them, a share with a deadline. */
function guardRequest(
  w: GuardWorkload,
  askers: Actor[],
  choose: (next: () => number) => number,
  next: () => number,
  config: LoadConfig,
): { path: string; body: string } {
  const [asked] = askedBy(w, choose, next, 1);
  const a = asked as { asker: number; topic: number };
  const deadline = next() < config.deadline.share;
  return {
    path: "/guard",
    body: JSON.stringify({
      actor: askers[a.asker],
      question: topicWord(w, a.topic),
      k: config.k,
      ...(deadline ? { deadline_ms: config.deadline.ms } : {}),
    }),
  };
}

/** A write of a new item into a team scope by one of its members, as card GV2's mix writes. */
function writeRequest(
  w: GuardWorkload,
  n: number,
  next: () => number,
): { path: string; body: string } {
  const { team_scopes, writers_per_scope } = w.organisation;
  const s = draw(next, team_scopes);
  const writer = guardWriter(s, draw(next, writers_per_scope));
  const topic = draw(next, w.questions.topics.length);
  const base = item(
    itemId(GUARD_WRITE_RANGE, n + 1),
    orgScope(s),
    writer.id,
    guardContent(next, topicWord(w, topic), 3_000_000 + n),
  );
  return {
    path: "/items",
    body: JSON.stringify({
      actor: writer,
      item: {
        ...base,
        confidence: w.organisation.confidence,
        valid_from: w.valid_from,
        provenance: { ...base.provenance, ref: "bench/gv22", actor: writer.id },
      },
    }),
  };
}

/** The run's arrivals at `rate`: a Poisson process (card GV2's), guards and writes from one stream. */
export function loadSchedule(
  w: GuardWorkload,
  config: LoadConfig,
  rate: number,
  seconds: number,
): Planned[] {
  const askers = guardAskers(w);
  const choose = askerChooser(w);
  const guards = Math.max(1, Math.round(rate * seconds * (1 - config.write_share)));
  return poissonSchedule(
    [config.seed, 22, rate],
    rate,
    config.write_share,
    guards,
    (kind, n, next) =>
      kind === "guard" ? guardRequest(w, askers, choose, next, config) : writeRequest(w, n, next),
  );
}

/** One answer under load, as the replay needs it. */
interface Answered {
  actor: Actor;
  question: string;
  at: string;
  returned: string[];
  epoch: number;
}

const size = (path: string) => {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
};
const logBytes = (path: string) => size(path) + size(`${path}-wal`);
const count = (db: Db, sql: string) => Number(db.prepare(sql).get()?.n ?? 0);
const epochOf = (db: Db) => Number(db.prepare(REACH_KEY_SQL).get()?.epoch ?? -1);

/** The template log: the population and the read history, through the bulk loader. */
async function template(
  dir: string,
  w: GuardWorkload,
  shape: RunShape,
  k: number,
  say: (s: string) => void,
) {
  const path = join(dir, "template.sqlite");
  const raw = openSqlite(path);
  const policy = loadPreset(w.policy);
  let ids = 0;
  const newId = () => itemId(GUARD_SEED_EVENT_RANGE, ++ids);
  const adapter = createFakeAdapter({ search: false });
  const t0 = performance.now();
  try {
    migrate(raw);
    keepLogChain(raw);
    keepLogDigestKey(raw);
    await seedItems({ db: raw, adapter, policy }, guardPopulation(w, shape.size), {
      at: w.at,
      newId,
    });
    const askers = guardAskers(w);
    await seedReads(
      { db: raw, adapter, policy },
      guardHistory(w, shape.history).map((a) => ({
        actor: askers[a.asker] as Actor,
        question: topicWord(w, a.topic),
        k,
      })),
      { at: w.at, newId },
    );
  } finally {
    raw.close();
  }
  const scopes = Array.from({ length: w.organisation.team_scopes }, (_, s) => orgScope(s));
  const records = (await Promise.all(scopes.map((s) => adapter.list(s)))).flat() as MemoryItem[];
  say(
    `seeded ${shape.size} items and ${shape.history} reads in ${Math.round(performance.now() - t0)} ms`,
  );
  return { path, records, ms: performance.now() - t0 };
}

/** One rate's run on a fresh copy of the template (see the module comment). */
async function runRate(
  dir: string,
  tpl: { path: string; records: MemoryItem[] },
  w: GuardWorkload,
  config: LoadConfig,
  rate: number,
  seconds: number,
  emit: (r: Record<string, unknown>) => void,
) {
  const path = join(dir, `run-${rate}.sqlite`);
  copyFileSync(tpl.path, path);
  const raw = openSqlite(path);
  const db = attestingDb(raw);
  keepLogChain(db);
  const digest = keepLogDigestKey(db);
  const adapter = createFakeAdapter({ search: false });
  for (const r of tpl.records) await adapter.write(r);
  let ids = 0;
  const ws = workspaceOf({
    db,
    digest,
    adapter,
    policy: loadPreset(w.policy),
    newId: () => itemId(GUARD_EVENT_RANGE, ++ids),
    timer: () => performance.now(),
  });
  const answered: Answered[] = [];
  const plane = new Proxy(ws.plane, {
    get(target, prop, receiver) {
      if (prop === "guard")
        return async (actor: Actor, q: GuardQuery) => {
          const r = await target.guard(actor, q);
          if (r.decision_id !== null && r.items.length > 0)
            answered.push({
              actor,
              question: q.question,
              at: q.at,
              returned: r.items.map((i) => i.id),
              epoch: epochOf(raw),
            });
          return r;
        };
      return Reflect.get(target, prop, receiver);
    },
  }) as Plane;
  const admission = new Admission(config.admission, () => performance.now());
  const stats = new GuardStats(w.at);
  const listening = await listen(
    { ...ws, plane },
    {
      host: "127.0.0.1",
      port: 0,
      auth: { insecureLoopback: true },
      now: () => w.at,
      ui: null,
      admission,
      guardStats: stats,
    },
  );
  const client = new OpenLoopClient(config.client.request_timeout_ms);
  try {
    const schedule = loadSchedule(w, config, rate, seconds);
    // The write-ahead log folded into the file before and after, so the bytes
    // appended are the log's own growth, not the WAL's high-water mark.
    raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    const before = {
      bytes: logBytes(path),
      events: count(raw, "SELECT count(*) AS n FROM events"),
      head: count(raw, "SELECT coalesce(max(seq), -1) AS n FROM events"),
    };
    const elu0 = performance.eventLoopUtilization();
    await client.loadStart();
    const result = await client.open(
      { kind: "http", url: listening.url, prefix: "/api/v1" },
      schedule,
      {
        policy: "shed",
        oldest_ms: config.client.request_timeout_ms,
        outstanding: config.client.ceiling * 2,
        ceiling: config.client.ceiling,
      },
      seconds * 1000 + config.client.request_timeout_ms,
    );
    const load = await client.loadStop();
    const elu = performance.eventLoopUtilization(elu0);
    raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    const after = { bytes: logBytes(path), events: count(raw, "SELECT count(*) AS n FROM events") };
    // The events the run appended, by kind: what moved the reach epoch.
    const kinds = raw
      .prepare(
        "SELECT op, decision, count(*) AS n FROM events WHERE seq > ? GROUP BY op, decision ORDER BY op, decision",
      )
      .all(before.head)
      .map((r) => ({ op: String(r.op), decision: String(r.decision), n: Number(r.n) }));
    const newWrites = count(
      raw,
      `SELECT count(*) AS n FROM events WHERE seq > ${before.head} AND op = 'write' AND decision = 'allow' AND json_extract(body, '$.item.version') = 1`,
    );
    const guards = result.samples.filter((s) => s.kind === "guard");
    const latency = (s: (typeof guards)[number]) =>
      s.arrived === null || s.status === 0
        ? null
        : Math.round((s.arrived - s.intended) * 1000) / 1000;
    emit({
      record: "rate",
      rate,
      seconds,
      planned: result.planned,
      sent: result.sent,
      shed: result.shed,
      timed_out: result.timed_out,
      guards: {
        latency_ms: guards.map(latency),
        status: guards.map((s) => s.status),
        rule: guards.map((s) => s.rule ?? null),
        decided: guards.map((s) => s.status === 200 && s.id !== null),
        complete: guards.map((s) => s.complete ?? false),
        returned: guards.map((s) => s.returned),
      },
      writes: {
        planned: result.samples.filter((s) => s.kind === "write").length,
        allowed: result.samples.filter((s) => s.kind === "write" && s.returned === 1).length,
      },
      admission: admission.counts(),
      released_nothing: stats.snapshot().released_nothing,
      events_by_kind: kinds,
      load: loadFigures(load, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY),
    });
    // The unloaded replay: each answer's own ids, one guard at a time.
    const replayEpoch = epochOf(raw);
    // An answer the replay admits whole is only counted; one it does not is
    // kept with both lists, so the samples of a full run stay small.
    const answers = [];
    let admittedWhole = 0;
    for (const a of answered) {
      const r = await ws.plane.guard(a.actor, {
        question: a.question,
        at: a.at,
        candidates: a.returned,
        k: 100,
      });
      const admitted = r.items.map((i) => i.id);
      if (a.returned.every((id) => admitted.includes(id))) admittedWhole++;
      else answers.push({ asker: a.actor.id, returned: a.returned, admitted, epoch: a.epoch });
    }
    const reachMoves = kinds
      .filter((k) => k.decision === "allow" && k.op !== "read")
      .reduce((n, k) => n + k.n, 0);
    emit({
      record: "check",
      rate,
      replay_epoch: replayEpoch,
      reach_moves: reachMoves,
      new_item_writes: newWrites,
      admitted_whole: admittedWhole,
      answers,
    });
    emit({
      record: "capacity",
      rate,
      decided: guards.filter((s) => s.status === 200 && s.id !== null).length,
      answered: guards.filter((s) => s.status === 200).length,
      log_bytes: after.bytes - before.bytes,
      events: after.events - before.events,
      server_cpu_s: elu.active / 1000,
      window_s: elu.idle / 1000 + elu.active / 1000,
    });
  } finally {
    await client.close();
    await listening.close();
    db.close();
    for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
  }
}

/** The whole run: the header, a template, each rate, the end. */
export async function runGuardLoad(options: {
  config: LoadConfig;
  configSha: string;
  shape: RunShape;
  allowLoaded: boolean;
  out: string;
  say?: (s: string) => void;
}): Promise<void> {
  const { config, shape } = options;
  const say = options.say ?? (() => undefined);
  const w = loadWorkload(config);
  mkdirSync(dirname(options.out), { recursive: true });
  const partial = `${options.out}.partial`;
  writeFileSync(partial, "");
  const emit = (r: Record<string, unknown>) => appendFileSync(partial, `${JSON.stringify(r)}\n`);
  emit({
    record: "guard-load-header",
    card: "GV22",
    config_sha256: options.configSha,
    workload_sha256: config.workload.sha256,
    smoke: shape.smoke,
    full: isFull(config, shape),
    allow_loaded: options.allowLoaded,
    size: shape.size,
    history: shape.history,
    rates: shape.rates,
    seconds: shape.seconds,
    admission: config.admission,
    deadline: config.deadline,
    machine: {
      platform: platform(),
      release: release(),
      cores: cpus().length,
      cpu: cpus()[0]?.model ?? "unknown",
      memory_bytes: totalmem(),
      node: process.version,
    },
  });
  const dir = mkdtempSync(join(tmpdir(), "engram-gv22-load-"));
  try {
    const tpl = await template(dir, w, shape, config.k, say);
    emit({ record: "seed", ms: tpl.ms, bytes: logBytes(tpl.path) });
    for (const rate of shape.rates) {
      say(`rate ${rate} a second for ${shape.seconds} s`);
      await runRate(dir, tpl, w, config, rate, shape.seconds, emit);
    }
    emit({ record: "guard-load-end" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  renameSync(partial, options.out);
}

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      out: { type: "string" },
      smoke: { type: "boolean" },
      "allow-loaded": { type: "boolean" },
      rates: { type: "string" },
      seconds: { type: "string" },
      size: { type: "string" },
      history: { type: "string" },
    },
  });
  if (values.config === undefined || values.out === undefined) {
    process.stderr.write(
      "usage: guard-load.ts --config <file> --out <samples.jsonl> [--smoke] [--allow-loaded]\n",
    );
    process.exit(2);
  }
  if (process.env.ENGRAM_OFFLINE !== "1")
    process.stderr.write("guard-load: ENGRAM_OFFLINE is not 1; nothing here uses the network\n");
  const bytes = readFileSync(values.config);
  const config = JSON.parse(bytes.toString("utf8")) as LoadConfig;
  const num = (v: string | undefined) => (v === undefined ? undefined : Number(v));
  const shape = runShape(config, {
    smoke: values.smoke === true,
    ...(values.rates === undefined ? {} : { rates: values.rates.split(",").map(Number) }),
    ...(num(values.seconds) === undefined ? {} : { seconds: num(values.seconds) as number }),
    ...(num(values.size) === undefined ? {} : { size: num(values.size) as number }),
    ...(num(values.history) === undefined ? {} : { history: num(values.history) as number }),
  });
  await runGuardLoad({
    config,
    configSha: createHash("sha256").update(bytes).digest("hex"),
    shape,
    allowLoaded: values["allow-loaded"] === true,
    out: values.out,
    say: (s) => process.stderr.write(`guard-load: ${s}\n`),
  });
}

if (import.meta.main) await main();
