// The workload of the plane-overhead suite (card X15): a store of `size`
// background items written through the real Plane, the calls the suite times
// on it, and the bare node:sqlite baseline beside them. Everything here is
// deterministic: ids are counters, every call carries the same injected time,
// and nothing in card X15's part draws randomness; card GV2's guard workload,
// at the end of this file, draws from a seeded generator. Only
// plane-overhead.ts and guard.ts read a clock.
//
// The store. `size` semantic items, user-sourced, written by one owner under
// preset medium into team scopes of at most SCOPE_SIZE items each
// (team:bg-0000, team:bg-0001, ...), so no scope passes any preset's team
// budget for semantic items (strict 2,000, medium 10,000, permissive
// more). Exactly `hits` of them hold the word "needle", spread evenly.
//
// The calls, each timed under every preset over the same log and store:
// - `write`: an allowed write of a new semantic item into the writer's own
//   person scope (person:bench-<preset>), the path every preset allows to a
//   user; it pays the gate, the store write, the event and the budget check.
// - `write-deny`: a write into a scope the writer is not a member of
//   (engram/write/membership), the same decision in every preset; it pays
//   the gate and one event and never reaches the store.
// - `read`: the team-level reader, a member of every background scope, reads
//   "needle": `hits` items come back, each explained, and one read event
//   with the explanations is appended.
// The baseline, on its own database file with the same pragmas: an INSERT of
// one row (`sqlite-write`) and a SELECT of the rows holding "needle" in the
// background scopes (`sqlite-read`) over a table of `size` rows.
import { DatabaseSync } from "node:sqlite";
import type { Actor } from "../src/actor.ts";
import type { Adapter } from "../src/adapter.ts";
import type { Db } from "../src/db/db.ts";
import { BUSY_TIMEOUT_MS } from "../src/db/sqlite.ts";
import { createPlane, type Plane } from "../src/plane.ts";
import type { MemoryItem, Policy } from "../src/schema.ts";
import { draw, generator } from "./open-loop.ts";

export { draw, generator, streamSeed } from "./open-loop.ts";

/** The most background items one team scope holds. */
export const SCOPE_SIZE = 1000;
/** The word the read asks for. */
export const NEEDLE = "needle";

const hex12 = (n: number) => n.toString(16).padStart(12, "0");
/** Item ids, one range per use, so no two calls share an id. */
export const itemId = (range: number, n: number) =>
  `0193${range.toString(16).padStart(4, "0")}-0000-7000-8000-${hex12(n)}`;

export const backgroundScope = (k: number) => `team:bg-${String(k).padStart(4, "0")}`;
export const scopeCount = (size: number) => Math.max(1, Math.ceil(size / SCOPE_SIZE));

/** Whether background item `n` of a store of `size` holds the needle. */
export function holdsNeedle(n: number, size: number, hits: number): boolean {
  const step = Math.floor(size / hits);
  return n % step === 0 && n / step < hits;
}

export const OWNER = "person:owner";
const ZERO_HASH = `sha256:${"0".repeat(64)}`;

export function item(
  id: string,
  scope: string,
  owner: string,
  content: string,
  cls: MemoryItem["class"] = "semantic",
): MemoryItem {
  return {
    id,
    class: cls,
    scope,
    owner,
    content,
    provenance: { kind: "user", ref: "bench/x15", hash: ZERO_HASH, actor: owner },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/** Background item `n`: its content names its number, and the needle when it holds one. */
export function backgroundItem(n: number, size: number, hits: number): MemoryItem {
  const content = holdsNeedle(n, size, hits)
    ? `fact ${n} about subject ${n % 97} and the ${NEEDLE}`
    : `fact ${n} about subject ${n % 97}`;
  return item(itemId(1, n), backgroundScope(Math.floor(n / SCOPE_SIZE)), OWNER, content);
}

export const ownerActor = (size: number): Actor => ({
  id: OWNER,
  level: "team",
  memberships: Array.from({ length: scopeCount(size) }, (_, k) => backgroundScope(k)),
  source: "user",
});

export const readerActor = (size: number): Actor => ({
  id: "person:reader",
  level: "team",
  memberships: Array.from({ length: scopeCount(size) }, (_, k) => backgroundScope(k)),
  source: "user",
});

export const writerActor = (preset: string): Actor => ({
  id: `person:bench-${preset}`,
  level: "person",
  memberships: [`person:bench-${preset}`],
  source: "user",
});

/** A plane over `db` and `adapter` under `policy`, its event ids from `next`. */
export function planeOver(db: Db, adapter: Adapter, policy: Policy, next: () => number): Plane {
  return createPlane({ db, adapter, policy, newId: () => itemId(0xe, next()) });
}

/** Writes the background through `plane`; throws if any write is not allowed. */
export async function populate(plane: Plane, size: number, hits: number, at: string) {
  const owner = ownerActor(size);
  for (let n = 0; n < size; n++) {
    const { event } = await plane.write(owner, backgroundItem(n, size, hits), at);
    if (event.decision !== "allow")
      throw new Error(`populate: write ${n} was ${event.decision}: ${event.reason}`);
  }
}

export type Op = "write" | "write-deny" | "read";
export const OPS: readonly Op[] = ["write", "write-deny", "read"];

/**
 * One timed call of `op` under `preset`; `n` numbers it, so each write has
 * its own id. Throws if the call did not do what the suite measures.
 */
export function call(plane: Plane, op: Op, preset: string, size: number, hits: number, at: string) {
  const writer = writerActor(preset);
  const range = 0x100 + ["strict", "medium", "permissive"].indexOf(preset);
  return async (n: number) => {
    if (op === "write") {
      const target = item(itemId(range, n), writer.memberships[0] ?? "", writer.id, `note ${n}`);
      const { event } = await plane.write(writer, target, at);
      if (event.decision !== "allow") throw new Error(`write ${n}: ${event.reason}`);
    } else if (op === "write-deny") {
      const target = item(itemId(range + 0x10, n), backgroundScope(0), writer.id, `note ${n}`);
      const { event } = await plane.write(writer, target, at);
      if (event.decision !== "deny") throw new Error(`write-deny ${n} was ${event.decision}`);
    } else {
      const result = await plane.read(readerActor(size), { text: NEEDLE, at });
      if (result.items.length !== hits)
        throw new Error(`read returned ${result.items.length} items, not ${hits}`);
    }
  };
}

// The guard workload (card GV2; ADR 0073, decision 14), stated in
// research/configs/guard-workload.json and read here. Everything is drawn from
// the file's seed by a stated generator (mulberry32 over an FNV-1a hash of the
// stream's numbers), so a size's population, and a run's arrivals, questions
// and writes, are the same on every machine (AGENTS.md rule 6).
//
// The organisation: `team_scopes` team scopes (team:org-00, team:org-01, ...),
// each with `writers_per_scope` members who write its items (person:w-00-0,
// ...), the items dealt to the scopes in equal contiguous blocks. Item j of a
// scope carries the topic word of topic j modulo the number of topic words, so
// each topic is exactly that share of every scope: a question naming one topic
// matches that share of what its asker reaches, whatever the size. A topic
// word is one invented, letters-only word that no tokeniser splits and no
// other text holds (card GV5's word match must find it whole).
//
// The askers (person:asker-000, ...) are a population: asker 0 reaches all
// but one team scope; every other asker reaches a number of scopes drawn from
// the file's reach distribution (most a few, a few many), the scopes drawn
// from the seed, and its own person scope. Who asks is skewed too: each asker
// has a popularity rank (a seeded permutation) and asks with weight
// 1/rank^exponent, so a few ask often and most rarely. The items outside an
// asker's reach are in scopes it is not a member of, as card GV8 needs.
//
// The read history: `history` read events seeded before a run (seed-loader.ts
// seedReads), each one a guard the population would ask, drawn as a run
// draws its guards, so an allowed write's read of every read event
// (retentionUsage) costs what it costs on a log that has been in use.

/**
 * The sweep's sample at a rate other than the service level's: uns runs of
 * seconds of arrivals, at least min_guards_per_run guards a run; its
 * percentiles are reported only from min_samples guards over min_runs.
 */
export interface SweepSample {
  runs: number;
  seconds: number;
  min_guards_per_run: number;
  min_samples: number;
  min_runs: number;
}

/** The workload file's shape, as research/configs/guard-workload.json states it. */
export interface GuardWorkload {
  name: string;
  seed: number;
  /** The time of every seeded write and of every served call. */
  at: string;
  valid_from: string;
  policy: PresetNameOf;
  items: number[];
  /** The read events seeded before a run: the history axis. */
  history: number[];
  organisation: {
    team_scopes: number;
    writers_per_scope: number;
    class: "semantic";
    confidence: number;
  };
  askers: {
    count: number;
    /** The widest asker (asker 0) reaches this many team scopes. */
    widest_scopes: number;
    /** The other askers' reach: how many team scopes, with what probability. */
    reach: { scopes: number; p: number }[];
    /** Who asks: weight 1/rank^exponent over a seeded permutation of the askers. */
    popularity: { law: "zipf"; exponent: number };
  };
  questions: { topics: string[]; k: number };
  writes: { share: number };
  store: { owner: string; records: number };
  /** The verdict rule and the two samples: the judged one (runs of guards_per_run) and the sweep's. */
  verdict: { rule: string; runs: number; guards_per_run: number; sweep: SweepSample };
  /** The quiet-machine protocol: others' CPU in cores, before and during a run. */
  quiet: {
    other_cores_mean_max: number;
    other_cores_worst_second_max: number;
    /** The idle calibration's length, the measured run's first step. */
    calibration_seconds: number;
    sample_seconds: number;
    wait_seconds: number;
    recheck_seconds: number;
  };
  arrivals: { process: "poisson"; start: number; factor: number; min: number; max: number };
}

type PresetNameOf = "strict" | "medium" | "permissive";

/** Checks the workload file's fields the harness relies on; returns it typed. */
export function guardWorkloadOf(json: unknown): GuardWorkload {
  const w = json as GuardWorkload;
  const fail = (why: string) => {
    throw new Error(`the guard workload file: ${why}`);
  };
  if (w === null || typeof w !== "object") fail("not an object");
  if (!Number.isInteger(w.seed)) fail("seed must be an integer");
  if (!Array.isArray(w.items) || w.items.length === 0) fail("items must list the sizes");
  const { team_scopes, writers_per_scope } = w.organisation ?? {};
  if (!Number.isInteger(team_scopes) || team_scopes < 1) fail("organisation.team_scopes");
  if (!Number.isInteger(writers_per_scope) || writers_per_scope < 1)
    fail("organisation.writers_per_scope");
  const { topics, k } = w.questions ?? {};
  if (!Array.isArray(topics) || topics.length < 1) fail("questions.topics lists the topic words");
  for (const t of topics)
    if (typeof t !== "string" || !/^[a-z]+$/.test(t)) fail(`topic word ${t} is not letters only`);
  for (const a of topics)
    for (const b of topics) if (a !== b && b.includes(a)) fail(`topic word ${a} is part of ${b}`);
  if (!Number.isInteger(k) || k < 1) fail("questions.k");
  const { count, widest_scopes, reach, popularity } = w.askers ?? {};
  if (!Number.isInteger(count) || count < 2) fail("askers.count");
  if (!Number.isInteger(widest_scopes) || widest_scopes < 1 || widest_scopes > team_scopes)
    fail("askers.widest_scopes");
  if (!Array.isArray(reach) || reach.length === 0) fail("askers.reach");
  for (const r of reach)
    if (!Number.isInteger(r.scopes) || r.scopes < 1 || r.scopes > team_scopes || !(r.p > 0))
      fail("askers.reach: each entry a number of scopes and a positive probability");
  if (Math.abs(reach.reduce((s, r) => s + r.p, 0) - 1) > 1e-9) fail("askers.reach sums to 1");
  if (popularity?.law !== "zipf" || !(popularity.exponent >= 0)) fail("askers.popularity");
  for (const size of w.items)
    if (!Number.isInteger(size) || size % (team_scopes * topics.length) !== 0)
      fail(`size ${size} is not a multiple of team_scopes times the topic words`);
  if (!Array.isArray(w.history) || w.history.some((h) => !Number.isInteger(h) || h < 0))
    fail("history lists the read events seeded");
  if (!(w.writes?.share >= 0 && w.writes.share < 1)) fail("writes.share, from 0 to below 1");
  if (typeof w.store?.owner !== "string" || !Number.isInteger(w.store.records))
    fail("store names its owner and its records");
  if (!(w.quiet?.other_cores_mean_max > 0 && w.quiet.other_cores_worst_second_max > 0))
    fail("quiet states its limits in cores");
  return w;
}

export const orgScope = (s: number) => `team:org-${String(s).padStart(2, "0")}`;
export const writerId = (s: number, k: number) => `person:w-${String(s).padStart(2, "0")}-${k}`;
export const askerId = (a: number) => `person:asker-${String(a).padStart(3, "0")}`;

export function guardWriter(s: number, k: number): Actor {
  return { id: writerId(s, k), level: "person", memberships: [orgScope(s)], source: "user" };
}

/** The asker population: who each asker is and what it reaches (see the section comment). */
export function guardAskers(w: GuardWorkload): Actor[] {
  const { team_scopes } = w.organisation;
  const next = generator([w.seed, 7]);
  return Array.from({ length: w.askers.count }, (_, a) => {
    let n = w.askers.widest_scopes;
    if (a > 0) {
      const u = next();
      let acc = 0;
      n = (w.askers.reach.at(-1) as { scopes: number }).scopes;
      for (const r of w.askers.reach) {
        acc += r.p;
        if (u < acc) {
          n = r.scopes;
          break;
        }
      }
    }
    // A seeded choice of n distinct scopes: a partial Fisher-Yates shuffle.
    const order = Array.from({ length: team_scopes }, (_, s) => s);
    for (let i = 0; i < n; i++) {
      const j = i + draw(next, team_scopes - i);
      [order[i], order[j]] = [order[j] as number, order[i] as number];
    }
    const teams = order
      .slice(0, n)
      .sort((x, y) => x - y)
      .map(orgScope);
    return { id: askerId(a), level: "person", memberships: [askerId(a), ...teams], source: "user" };
  });
}

/**
 * Who asks: a draw of an asker index with weight 1/rank^exponent, each
 * asker's rank from a seeded permutation (independent of its reach).
 */
export function askerChooser(w: GuardWorkload): (next: () => number) => number {
  const next = generator([w.seed, 8]);
  const rank = Array.from({ length: w.askers.count }, (_, a) => a);
  for (let i = rank.length - 1; i > 0; i--) {
    const j = draw(next, i + 1);
    [rank[i], rank[j]] = [rank[j] as number, rank[i] as number];
  }
  const weights = rank.map((r) => 1 / (r + 1) ** w.askers.popularity.exponent);
  const total = weights.reduce((s, x) => s + x, 0);
  const cumulative: number[] = [];
  let acc = 0;
  for (const x of weights) {
    acc += x / total;
    cumulative.push(acc);
  }
  return (draws) => {
    const u = draws();
    let lo = 0;
    let hi = cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((cumulative[mid] as number) > u) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
}

/** The share of the items each asker reaches. */
export const reachShares = (w: GuardWorkload) =>
  guardAskers(w).map((a) => (a.memberships.length - 1) / w.organisation.team_scopes);

/** The word a question names and an item of that topic carries; no other text holds it. */
export const topicWord = (w: GuardWorkload, t: number) => w.questions.topics[t] as string;

/** One guard the population asks: an asker drawn by popularity, a topic uniformly. */
export interface Asked {
  asker: number;
  topic: number;
}

/** `count` guards the population asks, from the stream (a run's, or the read history's). */
export function askedBy(
  w: GuardWorkload,
  choose: (next: () => number) => number,
  next: () => number,
  count: number,
): Asked[] {
  return Array.from({ length: count }, () => ({
    asker: choose(next),
    topic: draw(next, w.questions.topics.length),
  }));
}

/** The read history of `count` events: guards the population asks, from its own stream. */
export const guardHistory = (w: GuardWorkload, count: number): Asked[] =>
  askedBy(w, askerChooser(w), generator([w.seed, 6]), count);

const SUBJECTS = [
  "The platform team",
  "Finance",
  "The release group",
  "Support",
  "The data team",
  "Legal",
  "The design review",
  "Operations",
] as const;
const VERBS = ["agreed that", "noted that", "decided that", "recorded that", "asked that"] as const;
const OBJECTS = [
  "the release checklist",
  "the on-call rota",
  "the quarterly budget",
  "the vendor contract",
  "the incident report",
  "the hiring plan",
  "the security review",
  "the customer escalation",
  "the roadmap draft",
  "the migration runbook",
] as const;
const TAILS = [
  "moves to the shared drive before each review",
  "needs a second sign-off from the lead",
  "is kept for one more quarter",
  "goes to the weekly sync on Thursday",
  "waits for the audit to finish",
  "is owned by the new coordinator",
] as const;

/** An item's sentence: drawn words, its topic word and its number, about 110 characters. */
export function guardContent(next: () => number, word: string, n: number): string {
  const pick = <T>(xs: readonly T[]) => xs[draw(next, xs.length)] as T;
  return `${pick(SUBJECTS)} ${pick(VERBS)} ${pick(OBJECTS)} ${pick(TAILS)} (${word}, note ${n}).`;
}

/** Id ranges: the population, the writes a run makes, the events a run appends. */
export const GUARD_ITEM_RANGE = 0x10;
export const GUARD_WRITE_RANGE = 0x20;
export const GUARD_EVENT_RANGE = 0x30;
export const GUARD_SEED_EVENT_RANGE = 0x31;

/** Card GV8: the id range of the hidden items a parity cell adds. */
export const GUARD_HIDDEN_RANGE = 0x11;
/** Card GV8: the hidden items' scopes, none of which any asker is a member of. */
export const GUARD_HIDDEN_SCOPES = 100;
export const hiddenScope = (s: number) => `team:hidden-${String(s).padStart(3, "0")}`;

/**
 * Card GV8: `count` hidden items from item `from` on, in write order, for a
 * parity cell (research/configs/perf-budget.json, `guard.parity`): item n in
 * scope n modulo GUARD_HIDDEN_SCOPES, a team no asker is a member of
 * (guardAskers draws memberships among the organisation's scopes alone) and
 * that no grant opens, written by its own writer, holding a topic word as
 * the population's items do, so a scan would meet it and an indexed path
 * never does.
 */
export function guardHidden(
  w: GuardWorkload,
  from: number,
  count: number,
): { actor: Actor; item: MemoryItem; topic: number }[] {
  const next = generator([w.seed, 11, from]);
  return Array.from({ length: count }, (_, k) => {
    const n = from + k;
    const s = n % GUARD_HIDDEN_SCOPES;
    const topic = n % w.questions.topics.length;
    const actor: Actor = {
      id: `person:hidden-${String(s).padStart(3, "0")}`,
      level: "person",
      memberships: [hiddenScope(s)],
      source: "user",
    };
    const it = item(
      itemId(GUARD_HIDDEN_RANGE, n),
      hiddenScope(s),
      actor.id,
      guardContent(next, topicWord(w, topic), n),
    );
    return {
      actor,
      topic,
      item: {
        ...it,
        confidence: w.organisation.confidence,
        valid_from: w.valid_from,
        provenance: { ...it.provenance, ref: "bench/gv8", actor: actor.id },
      } as MemoryItem,
    };
  });
}

/**
 * The population of `size` items, in write order: item n is item j = n mod
 * (size / team_scopes) of scope n div (size / team_scopes), topic j modulo
 * the topic words, written by writer j modulo writers_per_scope of its scope.
 */
export function guardPopulation(
  w: GuardWorkload,
  size: number,
): { actor: Actor; item: MemoryItem; topic: number }[] {
  const { team_scopes, writers_per_scope } = w.organisation;
  const perScope = size / team_scopes;
  const next = generator([w.seed, 1, size]);
  return Array.from({ length: size }, (_, n) => {
    const s = Math.floor(n / perScope);
    const j = n % perScope;
    const topic = j % w.questions.topics.length;
    const actor = guardWriter(s, j % writers_per_scope);
    const it = item(
      itemId(GUARD_ITEM_RANGE, n),
      orgScope(s),
      actor.id,
      guardContent(next, topicWord(w, topic), n),
    );
    return {
      actor,
      topic,
      item: {
        ...it,
        confidence: w.organisation.confidence,
        valid_from: w.valid_from,
        provenance: { ...it.provenance, ref: "bench/gv2", actor: actor.id },
      } as MemoryItem,
    };
  });
}

export type BaselineOp = "sqlite-write" | "sqlite-read";
export const BASELINE_OPS: readonly BaselineOp[] = ["sqlite-write", "sqlite-read"];

/** The bare node:sqlite baseline: a table of `size` rows shaped like the background. */
export function openBaseline(path: string, size: number, hits: number) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  if (path !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, scope TEXT NOT NULL, content TEXT NOT NULL)");
  db.exec("CREATE INDEX items_scope ON items (scope)");
  const insert = db.prepare("INSERT INTO items (id, scope, content) VALUES (?, ?, ?)");
  db.exec("BEGIN");
  for (let n = 0; n < size; n++) {
    const it = backgroundItem(n, size, hits);
    insert.run(it.id, it.scope, it.content as string);
  }
  db.exec("COMMIT");
  const scopes = Array.from({ length: scopeCount(size) }, (_, k) => backgroundScope(k));
  const select = db.prepare(
    `SELECT id, scope, content FROM items WHERE scope IN (${scopes.map(() => "?").join(", ")}) AND content LIKE ?`,
  );
  return {
    call(op: BaselineOp) {
      return (n: number) => {
        if (op === "sqlite-write") {
          insert.run(itemId(0x200, n), "person:bench", `note ${n}`);
        } else {
          const rows = select.all(...scopes, `%${NEEDLE}%`);
          if (rows.length !== hits) throw new Error(`sqlite-read returned ${rows.length} rows`);
        }
      };
    },
    close: () => db.close(),
  };
}
