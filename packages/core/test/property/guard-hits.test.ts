// Card GV59d1: a guard on the text index asks what its asker reaches only
// about what its index gave, under the log's lock, and keeps nothing between
// calls. Held here to the guard as it stood before the card, frozen in
// test/helpers/guard-before, which took the asker's reach from a snapshot and
// read every candidate whole. On SQLite and embedded Postgres:
//
// 1. The property: two logs take the same random changes, each from a second
//    handle (items of every status, label, ttl, validity, lineage, grant and
//    content shape, withholds of items and facets with and without an end,
//    pauses, releases, sweeps, a supersession accepted through its own call, a
//    procedure retired for drift and restored, an offboarding, a rebuild, a
//    write that dies before it commits), the read events are rolled up and,
//    where content is sealed, a segment is sealed, the item counts are made
//    again as an upgrade makes them, time passes, the policy is replaced, and
//    one log's guards are src's and the other's the frozen ones: with
//    audiences, purposes, deadlines, small fetch limits, in batches, over
//    sealed content, and as a viewer's read for view as. Every
//    answer is the same byte for byte, and so are every event and every
//    explanation row the logs hold: the items, their order, scores and
//    explanations, the reason and its counts, out of reach included.
// 2. Stale answers, each change committed by another process between two
//    guards: a revoked grant, an expiry passed by time alone, a withhold set
//    and lifted, an item moved out of a scope, an erasure, a narrower policy.
//
// Each thing the hits are judged by was broken in turn and caught here or in
// guard-hits-work.test.ts, guard-hits-bounds.test.ts or hidden-work.test.ts
// (docs/log/2026-12-28-gv59d1-finding-planted-faults-again.md).
//
// ENGRAM_GUARD_HITS_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it). A failure prints fast-check's seed and path;
// ENGRAM_GUARD_HITS_SEED and ENGRAM_GUARD_HITS_PATH replay it.
import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { strictContentHash } from "../../src/content-hash.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { appendEvent, currentItems, rebuild } from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { rollupReads } from "../../src/log/rollup.ts";
import { sealSegment } from "../../src/log/segment.ts";
import { filteredRead } from "../../src/plane/read.ts";
import {
  type Actor,
  createPlane,
  type GuardQuery,
  offboard,
  type Plane,
  type PlaneDeps,
} from "../../src/plane.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { acceptedClosures, planSupersession } from "../../src/supersede.ts";
import { addSeconds } from "../../src/time.ts";
import {
  type Backend,
  forEachBackend,
  freshSchema,
  openInSchema,
  postgresUrl,
} from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";
import { guard as guardBefore } from "../helpers/guard-before/guard.ts";
import { filteredRead as readBefore } from "../helpers/guard-before/read.ts";
import { testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_GUARD_HITS_RUNS ?? 150);
const START = "2026-11-19T10:00:00Z";
const itemId = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const OMAR: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:a", "team:b"],
  source: "user",
};
const LEE: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee", "role:r", "team:b", "org"],
  source: "user",
};
/** A team-level reader: its person scope is one it may not read. */
const SARA: Actor = {
  id: "person:sara",
  level: "team",
  memberships: ["person:sara", "team:a"],
  source: "user",
};
/** Reaches only what grants name. */
const SAM: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };
/** Cleared for more than its level under the clearance policies. */
const PAY: Actor = {
  id: "person:pay",
  level: "person",
  memberships: ["person:pay", "team:a", "team:pay"],
};
/** A member of another person's scope, whose items a withhold keeps from it though the index gives them. */
const AIDE: Actor = {
  id: "person:aide",
  level: "person",
  memberships: ["person:aide", "person:omar", "team:a"],
};
const READERS = [OMAR, LEE, SARA, SAM, PAY, AIDE] as const;
const HR: Actor = {
  id: "person:hr",
  level: "person",
  memberships: ["person:hr", "person:omar", "person:lee", "role:r", "team:a", "team:b"],
  source: "user",
};
const SCOPES = [
  ...["person:omar", "person:omar", "person:omar", "person:lee"],
  ...["team:a", "team:b", "role:r", "org", "team:c"],
];
const OWNERS = [OMAR.id, LEE.id, SARA.id];
const WORDS = ["release", "freeze", "budget", "rota", "café"];

const BASE: Policy = testPolicy({
  id: "gv59d1",
  procedures: { drift: { environment_change: "on" } },
  lints: {
    enabled: [],
    thresholds: { "replay-drift.success-floor": 0.7, "replay-drift.min-trials": 10 },
  },
  retention: [
    { scope: "team", class: "semantic", ttl: 86_400 * 40, budget: null, eviction: "manual" },
    { scope: "person", class: "episodic", ttl: 86_400 * 20, budget: null, eviction: "manual" },
  ],
});
const CLEARED: Policy = {
  ...BASE,
  id: "gv59d1.clear",
  purposes: { list: ["payroll"], reach: [{ purpose: "payroll", level: "private" }] },
  sensitivity: {
    categories: ["general", "pay"],
    defaults: [{ scope: "role", class: "semantic", level: "private" }],
    clearance: [
      { reader: "person", reach: { general: "private" } },
      { reader: "team", reach: { general: "normal" } },
      { reader: "person", purpose: "payroll", reach: { general: "normal", pay: "sensitive" } },
      { member: "team:pay", reach: { general: "sensitive", pay: "sensitive" } },
    ],
  },
} as Policy;
/** The policies a run moves between; no grants honoured in the last. */
const POLICIES: readonly Policy[] = [
  BASE,
  CLEARED,
  { ...BASE, id: "gv59d1.closed", read: { ...BASE.read, honour_grants: false } },
];

/** An item as the generator gives it: every field a guard's filter, rank or answer reads. */
interface Draft {
  n: number;
  scope: string;
  owner: string;
  cls: MemoryItem["class"];
  words: string[];
  facet: string | null;
  confidence: number;
  from: number;
  fraction: string;
  to: number | null;
  ttl: number | null;
  status: MemoryItem["status"];
  sensitivity: string | null;
  category: string | null;
  lineage: number[];
  grants: { to: string; own: boolean; days: number }[];
}

const POOL = 14;
const arbDraft: fc.Arbitrary<Draft> = fc.record({
  n: fc.integer({ min: 1, max: POOL }),
  scope: fc.constantFrom(...SCOPES),
  owner: fc.constantFrom(...OWNERS),
  cls: fc.constantFrom<MemoryItem["class"]>("semantic", "semantic", "semantic", "episodic"),
  words: fc.subarray(WORDS, { minLength: 1 }),
  facet: fc.constantFrom(null, null, "projects", "preferences"),
  // Numbers whose text a database could round or write another way.
  confidence: fc.oneof(
    fc.constantFrom(0.9, 0.9, 1, 0.5, 0.30000000000000004, 1e-7, 0.1234567890123456),
    fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
  ),
  from: fc.oneof(
    { weight: 6, arbitrary: fc.integer({ min: -9, max: 0 }) },
    { weight: 1, arbitrary: fc.integer({ min: -60, max: 3 }) },
  ),
  fraction: fc.constantFrom("", "", "", ".5", ".50", ".000000001"),
  to: fc.option(fc.integer({ min: -8, max: 8 }), { nil: null, freq: 2 }),
  ttl: fc.oneof(
    { weight: 3, arbitrary: fc.constant(null) },
    { weight: 1, arbitrary: fc.integer({ min: 1, max: 86_400 * 50 }) },
  ),
  status: fc.constantFrom<MemoryItem["status"]>(
    "active",
    "active",
    "active",
    "candidate",
    "retired",
  ),
  sensitivity: fc.constantFrom(null, null, "public", "private", "sensitive"),
  category: fc.constantFrom(null, null, null, "pay", "gone"),
  lineage: fc.uniqueArray(fc.integer({ min: 1, max: POOL }), { maxLength: 3 }),
  grants: fc.array(
    fc.record({
      to: fc.constantFrom("person:sam", "person:sam", "person:sara", "person:s*", "person:*", "*"),
      own: fc.boolean(),
      days: fc.integer({ min: -2, max: 20 }),
    }),
    { maxLength: 3 },
  ),
});

type Op =
  | { t: "item"; draft: Draft }
  | { t: "withhold"; who: number; pick: number; facet: string | null; days: number | null }
  | { t: "release"; who: number }
  | { t: "pause"; who: number; days: number | null }
  | { t: "resume"; who: number }
  | { t: "sweep"; scope: number }
  | { t: "offboard" }
  | { t: "supersede"; pick: number }
  | { t: "drift"; good: boolean }
  | { t: "rollup" }
  | { t: "seal" }
  | { t: "upgrade" }
  | { t: "crash"; draft: Draft }
  | { t: "rebuild" }
  | { t: "policy"; to: number }
  | { t: "advance"; days: number }
  | { t: "guard"; ask: Ask }
  | { t: "burst"; asks: Ask[] }
  | { t: "view"; reader: number; words: string[] };

interface Ask {
  reader: number;
  words: string[];
  k: number;
  fetch: number | null;
  audience: number[];
  purpose: boolean;
  deadline: number | null;
}
const arbAsk = (plain: boolean): fc.Arbitrary<Ask> =>
  fc.record({
    reader: fc.constantFrom(0, 0, 1, 2, 3, 4, 5, 5),
    // "why" alone holds no indexed word.
    words: fc.oneof(
      { weight: 8, arbitrary: fc.subarray(WORDS, { minLength: 1 }) },
      { weight: 1, arbitrary: fc.constant<string[]>(["why"]) },
    ),
    k: fc.integer({ min: 1, max: 12 }),
    fetch: plain ? fc.constant(null) : fc.option(fc.integer({ min: 1, max: 6 }), { nil: null }),
    audience: fc.oneof(
      { weight: 3, arbitrary: fc.constant<number[]>([]) },
      { weight: 1, arbitrary: fc.subarray([0, 1, 2, 3, 4, 5], { minLength: 1, maxLength: 3 }) },
    ),
    purpose: fc.boolean(),
    deadline: plain
      ? fc.constant(null)
      : fc.oneof(
          { weight: 5, arbitrary: fc.constant(null) },
          { weight: 1, arbitrary: fc.constantFrom(0, 3, 4, 6, 10, 20, 200) },
        ),
  });
const who = fc.nat(1);
const pick = fc.nat(POOL - 1);
const days = fc.option(fc.integer({ min: 1, max: 6 }), { nil: null });
const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { weight: 10, arbitrary: arbDraft.map((draft) => ({ t: "item" as const, draft })) },
  {
    weight: 3,
    arbitrary: fc.record({
      t: fc.constant("withhold" as const),
      who,
      pick,
      facet: fc.constantFrom(null, "projects", "projects", "preferences"),
      days,
    }),
  },
  { weight: 1, arbitrary: fc.record({ t: fc.constant("release" as const), who }) },
  { weight: 1, arbitrary: fc.record({ t: fc.constant("pause" as const), who, days }) },
  { weight: 1, arbitrary: fc.record({ t: fc.constant("resume" as const), who }) },
  { weight: 1, arbitrary: fc.record({ t: fc.constant("sweep" as const), scope: fc.nat(3) }) },
  { weight: 1, arbitrary: fc.constant({ t: "offboard" as const }) },
  { weight: 1, arbitrary: fc.constant({ t: "rebuild" as const }) },
  { weight: 2, arbitrary: fc.record({ t: fc.constant("supersede" as const), pick }) },
  { weight: 2, arbitrary: fc.record({ t: fc.constant("drift" as const), good: fc.boolean() }) },
  { weight: 1, arbitrary: fc.constant({ t: "rollup" as const }) },
  { weight: 1, arbitrary: fc.constant({ t: "seal" as const }) },
  { weight: 1, arbitrary: fc.constant({ t: "upgrade" as const }) },
  { weight: 1, arbitrary: arbDraft.map((draft) => ({ t: "crash" as const, draft })) },
  { weight: 1, arbitrary: fc.record({ t: fc.constant("policy" as const), to: fc.nat(2) }) },
  {
    weight: 2,
    arbitrary: fc.record({
      t: fc.constant("advance" as const),
      days: fc.integer({ min: 1, max: 9 }),
    }),
  },
  { weight: 14, arbitrary: arbAsk(false).map((ask) => ({ t: "guard" as const, ask })) },
  {
    weight: 2,
    arbitrary: fc
      .array(arbAsk(true), { minLength: 2, maxLength: 4 })
      .map((asks) => ({ t: "burst" as const, asks })),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      t: fc.constant("view" as const),
      reader: fc.nat(READERS.length - 1),
      words: fc.subarray(WORDS, { minLength: 1 }),
    }),
  },
);

interface Case {
  seedItems: Draft[];
  ops: Op[];
  /** Whether person scopes are sealed (erasure.mode shred), so the index holds no word of them. */
  sealed: boolean;
}
const arbCase: fc.Arbitrary<Case> = fc.record({
  seedItems: fc.array(arbDraft, { minLength: 6, maxLength: 16 }),
  ops: fc.array(arbOp, { minLength: 20, maxLength: 50 }),
  sealed: fc.integer({ min: 0, max: 3 }).map((n) => n === 0),
});

/** One log: the handle its guards run on, another its changes come from, and its guard. */
interface Log {
  asks: Db;
  changes: Db;
  deps: (over?: Partial<PlaneDeps>) => PlaneDeps;
  writer: () => PlaneDeps;
  guard: (deps: PlaneDeps, actor: Actor, query: GuardQuery) => Promise<unknown>;
  read: typeof filteredRead;
}

/** Ticks: every reading of the timer is one later, a fiftieth of a millisecond each, so a deadline lowers the fetch. */
const ticking = () => {
  let n = 0;
  return () => ++n / 50;
};

const policyOf = (p: Policy, sealed: boolean): Policy =>
  sealed ? { ...p, id: `${p.id}.shred`, erasure: { mode: "shred" } } : p;

/** Two handles of one fresh log; on SQLite without a sync at each commit, which no answer depends on. */
function pairOf(backend: Backend): [Db, Db] {
  if (backend.name !== "sqlite") return backend.pair();
  const path = join(mkdtempSync(join(tmpdir(), "engram-db-")), "plane.sqlite");
  return [openSqlite(path, { durability: "normal" }), openSqlite(path, { durability: "normal" })];
}

function logOf(backend: Backend, frozen: boolean, sealed: boolean, policy: () => Policy): Log {
  const [asks, changes] = pairOf(backend);
  migrate(asks);
  // Both handles keep the log's chain, which a rollup and a seal need.
  keepChain(asks, seededKeeper(1));
  keepChain(changes, seededKeeper(2));
  let ids = 0;
  let changed = 0;
  const provider = sealed ? { keyProvider: fakeKeyProvider({ seed: "gv59d1" }) } : {};
  const deps = (over: Partial<PlaneDeps> = {}): PlaneDeps => ({
    db: asks,
    adapter: createFakeAdapter({ search: false }),
    policy: policy(),
    newId: () => `01990000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
    retrieval: { pipeline: "index" },
    ...provider,
    ...over,
  });
  const writer = (): PlaneDeps => ({
    ...deps(),
    db: changes,
    newId: () => `019a0000-0000-7000-8000-${String(++changed).padStart(12, "0")}`,
  });
  return {
    asks,
    changes,
    deps,
    writer,
    // A plane is what registers a handle's keys, so each path is given one.
    guard: (d, actor, query) => {
      const plane = createPlane(d);
      return frozen ? guardBefore(d, actor, query) : plane.guard(actor, query);
    },
    read: (d, ...asked) => {
      createPlane(d);
      return (frozen ? readBefore : filteredRead)(d, ...asked);
    },
  };
}

/** The item a draft gives, at version `version`. */
function itemOf(d: Draft, version: number): MemoryItem {
  const at = (n: number) => addSeconds(START, n * 86_400) as string;
  const from = at(d.from).replace("Z", `${d.fraction}Z`);
  const text = `${d.words.join(" ")} note ${d.n}`;
  const labelled = d.sensitivity !== null || d.category !== null;
  return {
    id: itemId(d.n),
    class: d.cls,
    scope: d.scope,
    // A person scope's items are its person's.
    owner: d.scope.startsWith("person:") ? d.scope : d.owner,
    content: d.facet === null ? text : { facet: d.facet, key: "k", value: text },
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: d.owner },
    confidence: d.confidence,
    valid_from: from,
    valid_to: d.to === null || d.to <= d.from ? null : at(d.to),
    ttl: d.ttl,
    grants: d.grants.map((g) => ({
      to: g.to,
      class: g.own ? d.cls : "procedural",
      mode: "read",
      expires: at(g.days),
    })),
    version,
    lineage: d.lineage.filter((n) => n !== d.n).map(itemId),
    status: d.status,
    store_ref: null,
    ...(d.sensitivity === null ? {} : { sensitivity: d.sensitivity }),
    ...(d.category === null ? {} : { category: d.category }),
    schema_version: labelled ? 2 : 1,
  } as MemoryItem;
}

/** A procedure of Omar's own, which drift retires and a better replay restores. */
const PROCEDURE = itemId(99);
const own: Draft = {
  n: 99,
  scope: OMAR.id,
  owner: OMAR.id,
  cls: "procedural",
  words: ["release", "rota"],
  facet: null,
  confidence: 0.9,
  from: 0,
  fraction: "",
  to: null,
  ttl: null,
  status: "active",
  sensitivity: null,
  category: null,
  lineage: [],
  grants: [{ to: SAM.id, own: true, days: 20 }],
};
/** Two versions of one fact, the newer naming the older, whose close its plan proposes. */
const VERSIONS: Draft[] = [
  { ...own, n: 97, cls: "semantic", from: -5 },
  { ...own, n: 98, cls: "semantic", from: -1, lineage: [97] },
];
const procedure = (): MemoryItem =>
  ({
    ...itemOf(own, 1),
    content: { body: "release rota: check the rota, then freeze", tools: [] },
  }) as MemoryItem;

/** A replay of the procedure that keeps it, or one that retires it. */
const replayOf = (item: MemoryItem, good: boolean) => ({
  item_id: item.id,
  content_hash: strictContentHash(item.content),
  induced_from: [],
  threshold: 2 / 3,
  outcomes: ["a", "b", "c", "d", "e"].flatMap((task) =>
    [1, 2, 3].map((seed) => ({ task, seed, without: 0, with: good ? 1 : 0 })),
  ),
});

/** The item counts dropped and migration 21 run again, as a log a version behind is upgraded. */
function upgrade(db: Db): void {
  db.transaction(() => {
    db.exec("DROP INDEX items_owner");
    db.prepare("DELETE FROM item_counts").run();
    db.prepare("DELETE FROM schema_migrations WHERE id = ?").run(21);
  });
  migrate(db);
}

/** Appends `item` as an allowed write from the log's second handle. */
function put(log: Log, item: MemoryItem, at: string): void {
  // The writer's plane is what seals and keeps the projection on its handle.
  const deps = log.writer();
  createPlane(deps);
  appendEvent(log.changes, {
    id: deps.newId(),
    ts: at,
    op: item.version === 1 ? "write" : "update",
    item_id: item.id,
    actor: item.owner,
    scope_from: null,
    scope_to: item.scope,
    decision: "allow",
    reason: "planted",
    policy_id: "gv59d1/write",
    item: structuredClone(item),
    schema_version: item.schema_version,
  });
}

/** A call's answer without its times, or its error, as text. */
async function answer(fn: () => Promise<unknown>): Promise<string> {
  try {
    const r = (await fn()) as Record<string, unknown> | undefined;
    return JSON.stringify(r !== undefined && "timings" in r ? { ...r, timings: null } : r);
  } catch (e) {
    return `error ${(e as Error).name}: ${(e as Error).message}`;
  }
}

/** What the runs met, so a property that never reached a case fails. */
type Seen = Record<
  | "items"
  | "granted"
  | "filtered"
  | "cut"
  | "deadline"
  | "held"
  | "heldHit"
  | "facet"
  | "ended"
  | "expired"
  | "inactive"
  | "lineage"
  | "audience"
  | "cleared"
  | "sealed"
  | "offboarded"
  | "burst"
  | "viewed"
  | "superseded"
  | "restored"
  | "rolled"
  | "segments"
  | "sweep",
  number
>;
const nothing = (): Seen => ({
  items: 0,
  granted: 0,
  filtered: 0,
  cut: 0,
  deadline: 0,
  held: 0,
  heldHit: 0,
  facet: 0,
  ended: 0,
  expired: 0,
  inactive: 0,
  lineage: 0,
  audience: 0,
  cleared: 0,
  sealed: 0,
  offboarded: 0,
  burst: 0,
  viewed: 0,
  superseded: 0,
  restored: 0,
  rolled: 0,
  segments: 0,
  sweep: 0,
});

const queryOf = (a: Ask, at: string, policy: Policy): GuardQuery => ({
  question: a.words.join(" "),
  k: a.k,
  at,
  ...(a.purpose && policy.purposes !== undefined ? { purpose: "payroll" } : {}),
  ...(a.audience.length === 0 ? {} : { audience: a.audience.map((n) => READERS[n] as Actor) }),
  ...(a.deadline === null ? {} : { deadline_ms: a.deadline / 50 }),
});

const signer = fixedSigner();

async function run(backend: Backend, c: Case, seen: Seen): Promise<void> {
  let policy = policyOf(BASE, c.sealed);
  const now = logOf(backend, false, c.sealed, () => policy);
  const before = logOf(backend, true, c.sealed, () => policy);
  const both = [now, before] as const;
  try {
    let at = START;
    let held = false;
    const versions = new Map<string, number>();
    let erased = false;
    const plant = (d: Draft) => {
      // An erased person's scope takes nothing more: under shred its key is gone.
      if (erased && d.scope === LEE.id) return;
      const id = itemId(d.n);
      const v = (versions.get(id) ?? 0) + 1;
      versions.set(id, v);
      for (const log of both) put(log, itemOf(d, v), at);
    };
    for (const d of c.seedItems) plant(d);
    for (const log of both) put(log, procedure(), at);
    for (const d of VERSIONS) plant(d);
    /** One change, by the second handle of each log, answered alike. */
    const change = async (what: string, fn: (p: Plane, d: PlaneDeps) => Promise<unknown>) => {
      const answers: string[] = [];
      for (const log of both) {
        const d = log.writer();
        answers.push(await answer(() => fn(createPlane(d), d)));
      }
      expect(answers[0], what).toBe(answers[1]);
      return answers[0] as string;
    };
    const person = (n: number) => (n === 0 ? OMAR : LEE);
    for (const [step, op] of c.ops.entries()) {
      const where = `step ${step} ${JSON.stringify(op)}`;
      switch (op.t) {
        case "item":
          plant(op.draft);
          break;
        case "withhold": {
          const actor = person(op.who);
          const own = currentItems(now.changes).filter((i) => i.scope === actor.id);
          const target = own[op.pick % Math.max(1, own.length)];
          if (op.facet === null && target === undefined) break;
          const until =
            op.days === null ? {} : { until: addSeconds(at, op.days * 86_400) as string };
          const a = await change(where, (p) =>
            p.withhold(
              actor,
              {
                ...(op.facet === null ? { item_id: target?.id as string } : { facet: op.facet }),
                ...until,
              },
              at,
            ),
          );
          if (a.includes('"allow"')) {
            held = true;
            if (op.facet !== null) seen.facet++;
          }
          break;
        }
        case "release":
          await change(where, async (p) => {
            const row = (await p.withholds(person(op.who), at)).withholds.find(
              (r) => r.target !== "pause",
            );
            return row === undefined ? "none" : p.release(person(op.who), row.id, at);
          });
          break;
        case "pause": {
          const until =
            op.days === null ? {} : { until: addSeconds(at, op.days * 86_400) as string };
          const a = await change(where, (p) => p.pause(person(op.who), at, until));
          if (a.includes('"allow"')) held = true;
          break;
        }
        case "resume":
          await change(where, (p) => p.resume(person(op.who), at));
          break;
        case "sweep": {
          const scope = ["person:omar", "person:lee", "team:a", "team:b"][op.scope] as string;
          const a = await change(where, (p) => p.retain(HR, scope, at));
          if (a.includes('"retire"')) seen.sweep++;
          break;
        }
        case "offboard": {
          const a = await change(where, (_p, d) =>
            offboard(
              d,
              HR,
              { person: LEE.id, roles: [{ scope: "role:r", successor: OMAR.id }] },
              at,
            ),
          );
          erased = true;
          if (a.includes('"allow"')) seen.offboarded++;
          break;
        }
        case "supersede": {
          // As Plane's surfaces do: the plan of an item, its proposed closes accepted, each one write.
          const own = currentItems(now.changes).filter(
            (i) =>
              i.lineage.length > 0 &&
              planSupersession(now.changes, policy, OMAR, i.id, at).proposals.some(
                (x) => x.action === "close",
              ),
          );
          const newer = own[op.pick % Math.max(1, own.length)];
          if (newer === undefined) break;
          const a = await change(where, async (p, d) => {
            const plan = planSupersession(d.db, policy, OMAR, newer.id, at);
            const closes = plan.proposals.filter((x) => x.action === "close");
            const out = [];
            for (const item of acceptedClosures(
              d.db,
              plan,
              closes.map((x) => x.item_id),
            ))
              out.push(await p.write(OMAR, item, at));
            return out;
          });
          if (a.includes('"decision":"allow"')) seen.superseded++;
          break;
        }
        case "drift": {
          const held = currentItems(now.changes).find((i) => i.id === PROCEDURE);
          if (held === undefined) break;
          const a = await change(where, (p) =>
            p.revalidate(OMAR, PROCEDURE, at, {
              replay: replayOf(held, op.good),
              environment: {
                validated: `sha256:${"0".repeat(64)}`,
                current: `sha256:${"1".repeat(64)}`,
              },
            }),
          );
          if (op.good && held.status === "retired" && a.includes('"decision":"allow"'))
            seen.restored++;
          break;
        }
        case "rollup": {
          const a = await change(where, async (_p, d) =>
            rollupReads(d.db, { at, signer, verify: ed25519Check, write: () => {} }),
          );
          if (/"n":[0-9]/.test(a)) seen.rolled++;
          break;
        }
        case "seal": {
          const a = await change(where, async (_p, d) =>
            sealSegment(d.db, { at, signer, verify: ed25519Check, policy, write: () => {} }),
          );
          if (/"n":[0-9]/.test(a)) seen.segments++;
          break;
        }
        case "upgrade":
          for (const log of both) upgrade(log.changes);
          break;
        case "crash":
          // Everything of the write but its commit.
          for (const log of both)
            expect(() =>
              log.changes.transaction(() => {
                put(log, itemOf(op.draft, 1), at);
                throw new Error("the writer died");
              }),
            ).toThrow("the writer died");
          break;
        case "rebuild":
          for (const log of both) rebuild(log.changes);
          break;
        case "policy":
          policy = policyOf(POLICIES[op.to] as Policy, c.sealed);
          break;
        case "advance":
          at = addSeconds(at, op.days * 86_400) as string;
          break;
        case "guard": {
          const { ask } = op;
          const reader = READERS[ask.reader] as Actor;
          const query = queryOf(ask, at, policy);
          const over = {
            timer: undefined as (() => number) | undefined,
            ...(ask.fetch === null
              ? {}
              : { retrieval: { pipeline: "index" as const, fetch: ask.fetch } }),
          };
          const [a, b] = await Promise.all(
            both.map((log) =>
              answer(() => log.guard(log.deps({ ...over, timer: ticking() }), reader, query)),
            ),
          );
          expect(a, `${where} at ${at} under ${policy.id}`).toBe(b);
          note(seen, a as string, { reader, ask, held, policy, sealed: c.sealed });
          break;
        }
        case "burst": {
          const asked = op.asks.map((a) => ({
            reader: READERS[a.reader] as Actor,
            query: queryOf(a, at, policy),
          }));
          const p = createPlane(now.deps({ commit: { batch: { max_wait_ms: 0, max_size: 8 } } }));
          const got = await Promise.all(asked.map((x) => answer(() => p.guard(x.reader, x.query))));
          const d = before.deps();
          for (const [i, x] of asked.entries())
            expect(got[i], `${where}: guard ${i}`).toBe(
              await answer(() => before.guard(d, x.reader, x.query)),
            );
          seen.burst++;
          break;
        }
        case "view": {
          const viewer = READERS[op.reader] as Actor;
          const viewing = { actor: SAM.id, level: SAM.level, memberships: SAM.memberships };
          const [a, b] = await Promise.all(
            both.map((log) =>
              answer(() =>
                log.read(log.deps(), viewer, { text: op.words.join(" "), at }, undefined, {
                  viewing,
                }),
              ),
            ),
          );
          expect(a, where).toBe(b);
          if (!(a as string).includes('"items":[]')) seen.viewed++;
          break;
        }
      }
    }
    // Every event and every explanation row the guards left. Sealed content is
    // sealed again under a fresh nonce, so a sealed run compares its reads.
    const text = (db: Db, sql: string) => JSON.stringify(db.prepare(sql).all());
    for (const sql of [
      `SELECT seq, id, body FROM events ${c.sealed ? "WHERE op = 'read' " : ""}ORDER BY seq`,
      "SELECT read_id, rank, item_id, body FROM explanations ORDER BY read_id, rank",
    ])
      expect(text(now.asks, sql), sql).toBe(text(before.asks, sql));
  } finally {
    for (const log of both) for (const db of [log.asks, log.changes]) db.close();
  }
}

/** Counts what an answered guard met. */
function note(
  seen: Seen,
  a: string,
  met: { reader: Actor; ask: Ask; held: boolean; policy: Policy; sealed: boolean },
): void {
  const g = JSON.parse(a.startsWith("error") ? "{}" : a) as {
    items?: MemoryItem[];
    explanations?: { grants_used: string[] }[];
    filtered?: number;
    event?: { reason: string } | null;
    cut?: { rule: string } | null;
  };
  const items = g.items ?? [];
  for (const [what, words] of [
    ["ended", "outside the validity window"],
    ["expired", "past their ttl"],
    ["inactive", "not active"],
  ] as const)
    if (new RegExp(`[1-9][0-9]* ${words}`).test(g.event?.reason ?? "")) seen[what]++;
  if (items.length === 0) {
    if (g.cut?.rule.endsWith("deadline")) seen.deadline++;
    return;
  }
  seen.items++;
  if (g.explanations?.some((e) => e.grants_used.length > 0)) seen.granted++;
  if ((g.filtered ?? 0) > 0) seen.filtered++;
  if (g.cut) seen[g.cut.rule.endsWith("deadline") ? "deadline" : "cut"]++;
  if (met.held) seen.held++;
  if (met.held && met.reader === AIDE) seen.heldHit++;
  if (items.some((i) => i.lineage.length > 0)) seen.lineage++;
  if (met.ask.audience.some((n) => READERS[n] !== met.reader)) seen.audience++;
  if (met.policy.sensitivity !== undefined) seen.cleared++;
  if (met.sealed && items.some((i) => i.scope.startsWith("person:"))) seen.sealed++;
}

forEachBackend((backend) => {
  describe(`a guard asks its reach about its hits alone, on ${backend.name}`, () => {
    const name =
      "it answers, explains and records what the guard before the card did, byte for byte";
    test(name, async () => {
      const seen = nothing();
      await fc.assert(
        fc.asyncProperty(arbCase, (c) => run(backend, c, seen)),
        {
          numRuns: backend.runs(RUNS),
          seed: Number(process.env.ENGRAM_GUARD_HITS_SEED ?? seedFor(`${backend.name} ${name}`)),
          ...(process.env.ENGRAM_GUARD_HITS_PATH
            ? { path: process.env.ENGRAM_GUARD_HITS_PATH }
            : {}),
        },
      );
      process.stdout.write(`GV59d1 ${backend.name} seen ${JSON.stringify(seen)}\n`);
      for (const [what, n] of Object.entries(seen))
        expect(n, `${what}: ${JSON.stringify(seen)}`).toBeGreaterThan(0);
    }, 900_000);

    test("a hit a facet withhold keeps, and a sealed item, are kept from an audience and from a member of the scope", async () => {
      for (const sealed of [false, true]) {
        const policy = policyOf(BASE, sealed);
        const answers: string[][] = [];
        for (const frozen of [false, true]) {
          const log = logOf(backend, frozen, sealed, () => policy);
          const plain: Draft = {
            n: 1,
            scope: OMAR.id,
            owner: OMAR.id,
            cls: "semantic",
            words: ["release"],
            facet: null,
            confidence: 0.9,
            from: 0,
            fraction: "",
            to: null,
            ttl: null,
            status: "active",
            sensitivity: null,
            category: null,
            lineage: [],
            grants: [],
          };
          const drafts: Draft[] = [
            { ...plain, facet: "projects" },
            { ...plain, n: 2, facet: "preferences" },
            { ...plain, n: 3, scope: "team:a" },
          ];
          for (const d of drafts) put(log, itemOf(d, 1), START);
          const ask = async (reader: Actor, audience: Actor[] = []) => {
            const query = { question: "release", at: START, audience };
            const g = (await log.guard(log.deps(), reader, query)) as { items: MemoryItem[] };
            return g.items.map((i) => Number(i.id.slice(-12))).join(" ");
          };
          const got = [await ask(AIDE), await ask(OMAR, [AIDE]), await ask(OMAR, [SARA])];
          const set = createPlane(log.writer());
          const held = await set.withhold(OMAR, { facet: "projects" }, START);
          expect(held.event.decision, held.event.reason).toBe("allow");
          got.push(
            await ask(AIDE),
            await ask(OMAR, [AIDE]),
            await ask(OMAR),
            await ask(OMAR, [SARA]),
          );
          answers.push(got);
          log.asks.close();
          log.changes.close();
        }
        // Sara reads the team alone; the withhold keeps item 1 from all but Omar.
        const expected = ["1 2 3", "1 2 3", "3", "2 3", "2 3", "1 2 3", "3"];
        expect(answers[0], `sealed ${sealed}`).toEqual(expected);
        expect(answers[1], `sealed ${sealed}, the guard before the card`).toEqual(expected);
      }
    }, 120_000);

    test("a change another process commits between two guards is in the second's answer", async () => {
      const log = processLog(backend);
      const db = log.open();
      migrate(db);
      const plane = (policy: Policy) => {
        let n = 0;
        return createPlane({
          db,
          adapter: createFakeAdapter({ search: false }),
          policy,
          newId: () =>
            `01990000-${String(++calls).padStart(4, "0")}-7000-8000-${String(++n).padStart(12, "0")}`,
          retrieval: { pipeline: "index" },
        });
      };
      let calls = 0;
      let p = plane(BASE);
      const ask = async (actor: Actor, at = START) =>
        (await p.guard(actor, { question: "release", at })).items.map((i) =>
          Number(i.id.slice(-12)),
        );
      const elsewhere = (act: string) => log.other(act);
      // Items 1 (granted to Sam until day 5) and 2 of Omar's own scope, 3 of a team.
      await elsewhere("seed");
      expect(await ask(OMAR)).toEqual([1, 2, 3]);
      expect(await ask(SAM)).toEqual([1]);
      expect(await ask(SARA)).toEqual([3]);
      // A grant given, and taken back.
      await elsewhere("grant");
      expect(await ask(SAM)).toEqual([1, 2]);
      await elsewhere("revoke");
      expect(await ask(SAM)).toEqual([1]);
      // A withhold set, and lifted; its owner still reads the item.
      await elsewhere("withhold");
      expect(await ask(SAM)).toEqual([]);
      expect(await ask(OMAR)).toEqual([1, 2, 3]);
      await elsewhere("release");
      expect(await ask(SAM)).toEqual([1]);
      // A withhold whose end passes, and the grant's expiry, with no event.
      await elsewhere("withhold-a-day");
      expect(await ask(SAM)).toEqual([]);
      expect(await ask(SAM, addSeconds(START, 2 * 86_400) as string)).toEqual([1]);
      expect(await ask(SAM, addSeconds(START, 6 * 86_400) as string)).toEqual([]);
      const later = addSeconds(START, 6 * 86_400) as string;
      // The team's item moved out of the team, then erased with its owner.
      await elsewhere("move");
      expect(await ask(SARA, later)).toEqual([]);
      expect(await ask(OMAR, later)).toEqual([1, 2, 3]);
      await elsewhere("erase");
      expect(await ask(OMAR, later)).toEqual([]);
      const bytes = JSON.stringify(await p.guard(OMAR, { question: "release", at: later }));
      expect(bytes).not.toContain("note");
      // A policy that honours no grant, on the next plane built, at once.
      await elsewhere("again");
      expect(await ask(SAM, later)).toEqual([4]);
      p = plane(POLICIES[2] as Policy);
      expect(await ask(SAM, later)).toEqual([]);
      db.close();
    }, 240_000);
  });
});

/** A log two processes hold: this one's handle, and another process that opens it, acts once and leaves. */
function processLog(backend: Backend): { open: () => Db; other: (act: string) => Promise<void> } {
  const script = fileURLToPath(new URL("../helpers/guard-hits-actor.ts", import.meta.url));
  const run = promisify(execFile);
  const other = (args: string[]) => async (act: string) => {
    await run(process.execPath, [script, act, ...args], {
      env: { ...process.env, NODE_NO_WARNINGS: "1" },
    });
  };
  if (backend.name === "sqlite") {
    const path = join(mkdtempSync(join(tmpdir(), "engram-db-")), "plane.sqlite");
    return { open: () => openSqlite(path), other: other(["sqlite", path]) };
  }
  const url = postgresUrl() as string;
  const schema = freshSchema();
  return { open: () => openInSchema(url, schema), other: other(["postgres", url, schema]) };
}
