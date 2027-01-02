// Card GV7, the thirteenth invariant: admission does not depend on the
// deadline. Over random logs, askers, questions, caps, retrieval paths and
// deadlines, on SQLite and embedded Postgres, a fake timer (the plane's
// injected PlaneDeps.timer) passes the deadline at a random point of the call:
// before the lock, during the lock wait, during the fetch, the filter or the
// rank. For each guard with a deadline (D), beside the same guard with none
// (B) and the same guard with none, no cap to speak of and the default fetch
// limit (W, which fetches and admits every match):
//
// 1. Every item D returns is one W admits, by the same rule and grants: the
//    deadline changes which admitted items are fetched, ranked and returned,
//    never whether an item is admitted. No check is skipped: off the text
//    index D's candidates are W's, and so are its filtered counts, category
//    by category; on the index each count is at most W's.
// 2. `complete` is false exactly when the call was cut, and `cut` says where:
//    the lock (nothing recorded: no event, decision id null, the deadline's
//    rule), the fetch (the reason names the fetch's limit) or the rank
//    (fewer ranked than admitted). An uncut call answers as B does, item for
//    item and explanation for explanation.
// 3. The read event's clause parses back (readGuard's deadline), names the
//    counts only, never an item, and its fetched count is the candidates'.
// 4. A deadline of 0 returns an empty context.
// 5. On the core pipeline with a read limit (card GV53, from card GV7's
//    review), the reason's count of items the limit cut is the ranked items
//    beyond it: all the admitted ones beyond it when uncut.
//
// Guards against vacuity: runs cut at each of the three stages, uncut runs
// with something returned, and runs whose read limit cut an item.
// ENGRAM_DEADLINE_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it). A failure prints fast-check's seed and path.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import {
  type Db,
  DbLockWaitError,
  forwardSnapshot,
  type Row,
  type TransactionOptions,
} from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { POSTGRES_BEGIN } from "../../src/db/postgres.ts";
import type { GuardResult } from "../../src/plane/guard.ts";
import { GUARD_DEADLINE_ID } from "../../src/plane/guard.ts";
import { setPrincipalSnapshots } from "../../src/plane/principal.ts";
import { readCounts, readGuard } from "../../src/plane/read-reason.ts";
import { createPlane, type PlaneDeps } from "../../src/plane.ts";
import type { Grant, MemoryItem, Policy } from "../../src/schema.ts";
import { type Backend, byKeptPlans, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";

const RUNS = Number(process.env.ENGRAM_DEADLINE_RUNS ?? 80);
const AT = "2026-12-13T10:00:00Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const SCOPES = ["person:dana", "person:sam", "team:x", "team:y"] as const;
const WORDS = ["freeze", "deploy", "budget", "runbook"] as const;
const SAM = "person:sam";

const rule = (scope: Policy["write"][number]["scope"]) => ({
  scope,
  allowed_sources: ["user" as const],
  confidence_floor: 0.1,
  forbidden_classes: [],
  requires_review: false,
});
const POLICY: Policy = {
  id: "gv7-property",
  version: 1,
  write: [rule("person"), rule("role"), rule("team"), rule("org")],
  read: {
    matrix: [{ reader: "person", may_read: ["person", "role", "team", "org"] }],
    honour_grants: true,
  },
  // A team's semantic items expire 40 days after their valid_from: a rule's
  // ttl, which the fetch's order judges too (card GV52's point for GV7).
  retention: [
    { scope: "team", class: "semantic", ttl: 86_400 * 40, budget: null, eviction: "recency" },
  ],
  promotion: {
    episodic_to_semantic: { confirmations: 3, or_review: true },
    procedural: { replay_k: 4, replay_n: 5 },
  },
  lints: { enabled: [], thresholds: {} },
  schema_version: 1,
};

interface Seed {
  scope: (typeof SCOPES)[number];
  status: "active" | "candidate" | "retired";
  words: string[];
  validFrom: string;
  validTo: string | null;
  ttl: number | null;
  grant: "live" | "ended" | "other-class" | "none";
  confidence: number;
}
type Path = "index" | "store" | "plane" | "core" | "candidates";
interface Case {
  seeds: Seed[];
  teams: (typeof SCOPES)[number][];
  question: string[];
  k: number;
  path: Path;
  /** The plane's own fetch limit on the text index. */
  fetch: number;
  /** The core pipeline's read limit (card GV7's review, closed by card GV53); absent, none. */
  limit: number | undefined;
  deadline: number;
  /** How many timer reads pass before the deadline has passed. */
  jump: number;
  /** How far each timer read before the jump moves, in milliseconds. */
  step: number;
}

const GRANTS: Record<Seed["grant"], Grant[]> = {
  live: [{ to: SAM, class: "semantic", mode: "read", expires: "2027-03-01T00:00:00Z" }],
  ended: [{ to: SAM, class: "semantic", mode: "read", expires: "2026-12-01T00:00:00Z" }],
  "other-class": [{ to: SAM, class: "procedural", mode: "read", expires: "2027-03-01T00:00:00Z" }],
  none: [],
};

const arbSeed: fc.Arbitrary<Seed> = fc.record({
  scope: fc.constantFrom(...SCOPES),
  status: fc.constantFrom<Seed["status"]>("active", "active", "active", "candidate", "retired"),
  words: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 3 }),
  // Within one second of each other too: valid_from is ordered as an instant.
  validFrom: fc.constantFrom(
    "2026-10-01T00:00:00Z",
    "2026-11-20T00:00:00Z",
    "2026-11-20T00:00:00.500Z",
    "2026-11-20T00:00:00.05Z",
    "2027-01-01T00:00:00Z",
  ),
  validTo: fc.constantFrom(null, null, null, "2026-12-01T00:00:00Z"),
  ttl: fc.constantFrom(null, null, null, 86_400 * 10),
  grant: fc.constantFrom<Seed["grant"]>("live", "live", "ended", "other-class", "none"),
  confidence: fc.constantFrom(0.4, 0.7, 0.95),
});

const arbCase: fc.Arbitrary<Case> = fc.record({
  seeds: fc.array(arbSeed, { minLength: 1, maxLength: 20 }),
  teams: fc.subarray(["team:x", "team:y"] as (typeof SCOPES)[number][]),
  question: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 }),
  k: fc.integer({ min: 1, max: 12 }),
  path: fc.constantFrom<Path>("index", "index", "index", "store", "plane", "core", "candidates"),
  fetch: fc.integer({ min: 1, max: 3 }),
  limit: fc.option(fc.integer({ min: 1, max: 4 }), { nil: undefined }),
  deadline: fc.constantFrom(0, 0.02, 0.05, 0.1, 1, 1000),
  jump: fc.integer({ min: 0, max: 30 }),
  step: fc.constantFrom(0, 0.001, 0.01),
});

/** Three live team items holding both words, then one per stage. */
const LIVE: Seed[] = [1, 2, 3].map(() => ({
  scope: "team:x",
  status: "active",
  words: ["freeze", "deploy"],
  validFrom: "2026-11-20T00:00:00Z",
  validTo: null,
  ttl: null,
  grant: "none",
  confidence: 0.9,
}));
const EXAMPLE: Case = {
  seeds: LIVE,
  teams: ["team:x"],
  question: ["freeze", "deploy"],
  k: 10,
  path: "index",
  fetch: 3,
  limit: undefined,
  deadline: 1000,
  jump: 1000,
  step: 0,
};
const EXAMPLES: Case[] = [
  // The fetch cut at the plane's own limit of 1: rule fetch-limit.
  { ...EXAMPLE, fetch: 1 },
  // The deadline lowers the fetch's limit to 1 (0.02 ms left at 50 a ms): rule deadline, stage fetch.
  { ...EXAMPLE, deadline: 0.02 },
  // The rank stops after the filter: rule deadline, stage rank.
  { ...EXAMPLE, jump: 6 },
  // A deadline of 0: the lock.
  { ...EXAMPLE, deadline: 0 },
  // A retriever's five ids, the rank stopped after the first: the reason's
  // admitted count is still the filter's (the review's first finding).
  { ...EXAMPLE, seeds: [...LIVE, ...LIVE.slice(0, 2)], path: "candidates", jump: 6 },
  // The core pipeline's read limit of 2 cuts one admitted item, in time (card GV53).
  { ...EXAMPLE, path: "core", limit: 2 },
  // The same, the rank stopped after the filter: the read limit's count is the ranked items'.
  { ...EXAMPLE, path: "core", limit: 2, jump: 6 },
  // In time and in full.
  EXAMPLE,
];

const ownerOf = (scope: string) => (scope.startsWith("person:") ? scope : "person:dana");

function itemOf(n: number, s: Seed): MemoryItem {
  const owner = ownerOf(s.scope);
  return {
    id: ID(n),
    class: "semantic",
    scope: s.scope,
    owner,
    content: `note ${n}: ${s.words.join(" ")}`,
    provenance: {
      kind: "user",
      ref: "gv7/property",
      hash: `sha256:${"0".repeat(64)}`,
      actor: owner,
    },
    confidence: s.confidence,
    valid_from: s.validFrom,
    valid_to: s.validTo,
    ttl: s.ttl,
    grants: GRANTS[s.grant],
    version: 1,
    lineage: [],
    status: s.status,
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/** A timer that reads `step` more each time for `jump` reads, then reads a billion: past any deadline. */
function fakeTimer(jump: number, step: number): () => number {
  let reads = 0;
  return () => {
    reads++;
    return reads > jump ? 1e9 : reads * step;
  };
}

/**
 * A Db that moves the log's head on every look taken outside a transaction
 * while `churn` is on (the reach key, REACH_KEY_SQL, and IndexedReach's look
 * at the last seq: each statement over `max(seq)`), as writes landing between
 * the looks would, and counts each outermost transaction's wait bound.
 * `refuseNext` throws DbLockWaitError from the next outermost transaction,
 * as a lock not taken in time does. With `snapshot`, the backend's read
 * snapshot is forwarded and each use counted (`snapshots`); without it the
 * wrapper has none, as a backend without one (card GV51's consistently then
 * falls back to the lock).
 */
function churning(
  inner: Db,
  snapshot = true,
): {
  db: Db;
  churn: boolean;
  refuseNext: boolean;
  outermost: (number | undefined)[];
  snapshots: number;
} {
  let depth = 0;
  let bump = 0;
  const state = {
    churn: false,
    refuseNext: false,
    outermost: [] as (number | undefined)[],
    snapshots: 0,
    db: undefined as unknown as Db,
  };
  const forwarded = forwardSnapshot(inner);
  const counted: Pick<Db, "snapshot"> =
    snapshot && forwarded.snapshot !== undefined
      ? {
          snapshot: <T>(fn: () => T): T => {
            state.snapshots++;
            return (forwarded.snapshot as <U>(g: () => U) => U)(fn);
          },
        }
      : {};
  const moved = (sql: string, row: Row | undefined): Row | undefined => {
    if (!state.churn || depth > 0 || row === undefined || !sql.includes("max(seq)")) return row;
    bump++;
    const out: Row = { ...row };
    for (const k of ["head", "seq"]) if (k in out) out[k] = Number(out[k]) + bump;
    return out;
  };
  state.db = {
    dialect: inner.dialect,
    exec: (sql) => inner.exec(sql),
    prepare: (sql) => {
      const s = inner.prepare(sql);
      return {
        run: (...p) => s.run(...p),
        get: (...p) => moved(sql, s.get(...p)),
        all: (...p) => s.all(...p),
      };
    },
    transaction: <T>(fn: () => T, options?: TransactionOptions): T => {
      if (depth === 0) {
        state.outermost.push(options?.waitMs);
        if (state.refuseNext) {
          state.refuseNext = false;
          throw new DbLockWaitError("the churn test's lock, not taken in time");
        }
      }
      depth++;
      try {
        return inner.transaction(fn, options);
      } finally {
        depth--;
      }
    },
    ...counted,
    close: () => inner.close(),
  };
  return state;
}

interface Seen {
  lock: number;
  fetch: number;
  rank: number;
  uncut: number;
  /** Rank cuts of a guard over a retriever's ids. */
  candidatesRank: number;
  /** Guards on the core pipeline whose read limit cut an admitted item (card GV53). */
  limitCut: number;
}

// W (no fetch named) runs with neither the fetch's limit nor the read limit,
// so it admits and returns every match; B and D run with both.
const retrievalOf = (c: Case, fetch?: number): Pick<PlaneDeps, "retrieval"> =>
  c.path === "index"
    ? { retrieval: { pipeline: "index", ...(fetch === undefined ? {} : { fetch }) } }
    : c.path === "core"
      ? {
          retrieval: {
            pipeline: "core",
            ...(fetch === undefined || c.limit === undefined ? {} : { limit: c.limit }),
          },
        }
      : {};

async function run(backend: Backend, c: Case, seen: Seen): Promise<void> {
  const db = backend.migrated();
  try {
    migrate(db);
    const adapter = createFakeAdapter({ search: c.path === "store" });
    let n = 0;
    const base = { db, adapter, policy: POLICY, newId: () => ID(900_000 + ++n) };
    const writer = createPlane(base);
    for (const [i, s] of c.seeds.entries()) {
      const owner = ownerOf(s.scope);
      const w: Actor = { id: owner, level: "person", memberships: [s.scope], source: "user" };
      await writer.write(w, itemOf(i + 1, s), "2026-11-15T00:00:00Z");
    }
    const sam: Actor = { id: SAM, level: "person", memberships: [SAM, ...c.teams], source: "user" };
    const question = c.question.join(" ");
    const candidates =
      c.path === "candidates" ? [...c.seeds.keys()].map((i) => ID(i + 1)).reverse() : undefined;
    const ask = { question, at: AT, ...(candidates === undefined ? {} : { candidates }) };
    // B: no deadline, same plane; W: no deadline, every match fetched and returned.
    const plane = createPlane({ ...base, ...retrievalOf(c, c.fetch) });
    const whole = createPlane({ ...base, ...retrievalOf(c) });
    const before = plane.events().length;
    const timed = createPlane({
      ...base,
      ...retrievalOf(c, c.fetch),
      timer: fakeTimer(c.jump, c.step),
    });
    const d: GuardResult = await timed.guard(sam, { ...ask, k: c.k, deadline_ms: c.deadline });
    const appended = plane.events().length - before;
    const b = await plane.guard(sam, { ...ask, k: c.k });
    const w = await whole.guard(sam, { ...ask, k: 100 });

    // 2. complete exactly when uncut; the cut says where.
    expect(d.complete).toBe(d.cut === null);
    if (d.cut?.stage === "lock") {
      // Nothing decided, nothing recorded.
      expect(d).toMatchObject({ items: [], explanations: [], filtered: 0, decision_id: null });
      expect(d.cut).toEqual({ rule: GUARD_DEADLINE_ID, stage: "lock", fetched: 0, ranked: 0 });
      expect(appended).toBe(0);
      seen.lock++;
      return;
    }
    // 4. A deadline of 0 never reaches the lock.
    expect(c.deadline).toBeGreaterThan(0);
    expect(appended).toBe(1);
    const logged = plane.events().find((e) => e.id === d.decision_id);
    if (logged === undefined) throw new Error("the deadline guard appended no event");
    const counts = readCounts(logged);
    const mark = readGuard(logged);
    if (counts === null || mark === null) throw new Error(`unparsed reason: ${logged.reason}`);
    const wLogged = plane.events().find((e) => e.id === w.decision_id);
    const wCounts = wLogged === undefined ? null : readCounts(wLogged);
    if (wCounts === null) throw new Error("the whole guard's reason did not parse");

    // 1. Admission: every returned item W admits, by the same rule and grants.
    const admittedBy = new Map(w.explanations.map((e) => [e.item_id, e]));
    for (const e of d.explanations) {
      const there = admittedBy.get(e.item_id);
      expect(
        there,
        `${e.item_id} returned under the deadline but not admitted without it`,
      ).toBeDefined();
      expect(e.policy_id).toBe(there?.policy_id);
      expect(e.grants_used).toEqual(there?.grants_used);
    }
    // No check skipped: off the index the candidates and every count are W's.
    const categories = ["outside_validity", "not_active", "expired", "excluded"] as const;
    if (c.path !== "index") {
      expect(counts.candidates).toBe(wCounts.candidates);
      for (const k of categories) expect(counts[k], k).toBe(wCounts[k]);
      expect(d.filtered).toBe(w.filtered);
    } else {
      expect(counts.candidates).toBeLessThanOrEqual(wCounts.candidates);
      for (const k of categories) expect(counts[k], k).toBeLessThanOrEqual(wCounts[k]);
    }

    // A retriever's ids: the admitted count is the read filter's, whatever the
    // deadline ranked (the review's first finding), and W's.
    if (c.path === "candidates") {
      expect(mark.candidates?.admitted).toBe(counts.candidates - counts.filtered);
      expect(mark.candidates?.admitted).toBe(w.explanations.length);
      if (d.cut?.stage === "rank") seen.candidatesRank++;
    }

    // The core pipeline's read limit (card GV7's review, closed by card GV53):
    // its cut count is the ranked items beyond the limit, so it depends on the
    // deadline (the items the rank reached), never on admission: all the
    // admitted items beyond it when uncut, the ranked ones beyond it when cut.
    if (c.path === "core" && c.limit !== undefined) {
      const admitted = counts.candidates - counts.filtered;
      const ranked = d.cut === null ? admitted : d.cut.ranked;
      expect(counts.cut).toBe(Math.max(0, ranked - c.limit));
      expect(counts.cut ?? 0).toBeLessThanOrEqual(Math.max(0, admitted - c.limit));
      expect(d.items.length).toBeLessThanOrEqual(Math.min(c.k, c.limit));
      if ((counts.cut ?? 0) > 0) seen.limitCut++;
    } else expect(counts.cut).toBeUndefined();

    // 3. The clause: counts only, the fetched count the candidates'.
    for (const s of c.seeds.keys()) expect(logged.reason).not.toContain(ID(s + 1));
    if (d.cut === null) {
      expect(mark.deadline).toBeUndefined();
      expect(d.items).toEqual(b.items);
      expect(d.explanations).toEqual(b.explanations);
      if (d.items.length > 0) seen.uncut++;
      return;
    }
    expect(d.cut.fetched).toBe(counts.candidates);
    expect(d.cut.ranked).toBeLessThanOrEqual(d.cut.fetched);
    if (d.cut.rule === GUARD_DEADLINE_ID)
      expect(mark.deadline).toEqual({ ranked: d.cut.ranked, fetched: d.cut.fetched });
    else expect(mark.deadline).toBeUndefined();
    if (d.cut.stage === "fetch") {
      expect(c.path).toBe("index");
      if (d.cut.rule === GUARD_DEADLINE_ID) {
        // The deadline lowered the limit below the plane's own; a limit of 0 names none.
        if (mark.fetch !== undefined) expect(mark.fetch.limit).toBeLessThan(c.fetch);
      } else expect(mark.fetch).toEqual({ limit: c.fetch });
      seen.fetch++;
    } else {
      expect(d.cut.stage).toBe("rank");
      expect(d.cut.rule).toBe(GUARD_DEADLINE_ID);
      expect(d.cut.ranked).toBeLessThan(counts.candidates - counts.filtered);
      seen.rank++;
    }
  } finally {
    db.close();
  }
}

describe("the thirteenth invariant: admission does not depend on the deadline (card GV7)", () => {
  forEachBackend((backend) => {
    const name = "a deadline changes what is fetched, ranked and returned, never what is admitted";
    test(name, async () => {
      const seen: Seen = { lock: 0, fetch: 0, rank: 0, uncut: 0, candidatesRank: 0, limitCut: 0 };
      await fc.assert(
        fc.asyncProperty(arbCase, (c) => run(backend, c, seen)),
        // At least 30 on Postgres, and the stated examples first, so every
        // stage is met on both backends whatever the draw.
        {
          numRuns: Math.max(30, backend.runs(RUNS)),
          seed: seedFor(`${backend.name} ${name}`),
          examples: EXAMPLES.map((e) => [e]),
        },
      );
      expect(seen.lock, JSON.stringify(seen)).toBeGreaterThan(0);
      expect(seen.fetch, JSON.stringify(seen)).toBeGreaterThan(0);
      expect(seen.rank, JSON.stringify(seen)).toBeGreaterThan(0);
      expect(seen.uncut, JSON.stringify(seen)).toBeGreaterThan(0);
      expect(seen.candidatesRank, JSON.stringify(seen)).toBeGreaterThan(0);
      expect(seen.limitCut, JSON.stringify(seen)).toBeGreaterThan(0);
    }, 600_000);

    // The review's second finding: under write churn the head moves between
    // the looks at reach taken before the lock, and the reach is then read
    // again at one state of the log (principal.ts resolvePrincipal, items.ts
    // IndexedReach, both through items.ts consistently). Since card GV51 that
    // read is on the handle's read snapshot, which waits for no writer; on a
    // backend without one it is an outermost transaction before the read's
    // own, and a guard's deadline bounds its wait too: counted, every
    // outermost transaction of a deadline guard carries a bound, and one not
    // taken in it is the lock's cut, nothing recorded.
    for (const [snapshots, readSnapshot] of [
      [true, false],
      [false, false],
      [true, true],
      [false, true],
    ] as const) {
      const label = `${snapshots ? "a principal snapshot" : "card GV3's reach"}, ${
        readSnapshot ? "on the read snapshot" : "under the lock"
      }`;
      test(`under churn the reach read again is bounded by the deadline (${label})`, async () => {
        const inner = backend.migrated();
        if (readSnapshot && inner.snapshot === undefined) {
          inner.close();
          return;
        }
        try {
          migrate(inner);
          const w = churning(inner, readSnapshot);
          if (!snapshots) setPrincipalSnapshots(w.db, false);
          let n = 0;
          const base = {
            db: w.db,
            adapter: createFakeAdapter(),
            policy: POLICY,
            newId: () => ID(700_000 + ++n),
          };
          const writer = createPlane(base);
          const dana: Actor = {
            id: "person:dana",
            level: "person",
            memberships: ["person:dana"],
            source: "user",
          };
          for (const i of [1, 2, 3])
            await writer.write(dana, itemOf(i, { ...LIVE[0], scope: "person:dana" } as Seed), AT);
          const plane = createPlane({ ...base, timer: () => 0 });
          w.churn = true;
          w.outermost.length = 0;
          const r = await plane.guard(dana, { question: "freeze", at: AT, deadline_ms: 20 });
          w.churn = false;
          expect(r.complete).toBe(true);
          expect(r.items.length).toBe(3);
          // The fallback ran (not vacuous): under the lock, an outermost
          // transaction before the read's own; on the read snapshot, a use of
          // it, and the read's own transaction the only one. Every outermost
          // wait was bounded.
          if (readSnapshot) {
            expect(w.snapshots).toBeGreaterThanOrEqual(1);
            expect(w.outermost.length, JSON.stringify(w.outermost)).toBeGreaterThanOrEqual(1);
          } else expect(w.outermost.length, JSON.stringify(w.outermost)).toBeGreaterThanOrEqual(2);
          for (const ms of w.outermost) expect(ms, JSON.stringify(w.outermost)).toBeDefined();
          for (const ms of w.outermost) expect(ms).toBeLessThanOrEqual(20);

          // The fallback's lock not taken in the time left: the lock's cut,
          // the fallback the only transaction begun, with its bound.
          const before = plane.events().length;
          w.churn = true;
          w.refuseNext = true;
          w.outermost.length = 0;
          const cut = await plane.guard(dana, { question: "freeze", at: AT, deadline_ms: 20 });
          w.churn = false;
          expect(w.refuseNext).toBe(false);
          expect(w.outermost).toEqual([20]);
          expect(cut).toMatchObject({ items: [], decision_id: null, complete: false });
          expect(cut.cut).toEqual({
            rule: GUARD_DEADLINE_ID,
            stage: "lock",
            fetched: 0,
            ranked: 0,
          });
          expect(plane.events().length).toBe(before);
        } finally {
          inner.close();
        }
      });
    }

    // The review's sixth point: the property simulates the lock's wait with
    // the timer alone. Here another connection really holds the log's lock
    // (BEGIN IMMEDIATE on SQLite, the advisory lock on Postgres) while a guard
    // with a deadline of 20 ms waits for it: the lock's cut, nothing recorded;
    // released, the same guard answers in full.
    test("a lock another connection holds cuts the guard at the lock, and nothing is recorded", async () => {
      const [holder, db] = backend.migratedPair();
      migrate(db);
      let n = 0;
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy: POLICY,
        newId: () => ID(600_000 + ++n),
        timer: () => 0,
      });
      const dana: Actor = {
        id: "person:dana",
        level: "person",
        memberships: ["person:dana"],
        source: "user",
      };
      await plane.write(dana, itemOf(1, { ...LIVE[0], scope: "person:dana" } as Seed), AT);
      const before = plane.events().length;
      holder.exec(holder.dialect === "sqlite" ? "BEGIN IMMEDIATE" : POSTGRES_BEGIN);
      let held: GuardResult;
      try {
        held = await plane.guard(dana, { question: "freeze", at: AT, deadline_ms: 20 });
      } finally {
        holder.exec("ROLLBACK");
      }
      expect(held).toMatchObject({ items: [], decision_id: null, complete: false });
      expect(held.cut).toEqual({ rule: GUARD_DEADLINE_ID, stage: "lock", fetched: 0, ranked: 0 });
      expect(plane.events().length).toBe(before);
      const free = await plane.guard(dana, { question: "freeze", at: AT, deadline_ms: 20 });
      expect(free).toMatchObject({ complete: true, cut: null });
      expect(free.items).toHaveLength(1);
      expect(plane.events().length).toBe(before + 1);
    });

    test("a deadline of 0 returns an empty context and records nothing", async () => {
      const db = backend.migrated();
      let n = 0;
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy: POLICY,
        newId: () => ID(800_000 + ++n),
        timer: () => 0,
      });
      const dana: Actor = {
        id: "person:dana",
        level: "person",
        memberships: ["person:dana"],
        source: "user",
      };
      await plane.write(
        dana,
        itemOf(1, {
          scope: "person:dana",
          status: "active",
          words: ["freeze"],
          validFrom: "2026-10-01T00:00:00Z",
          validTo: null,
          ttl: null,
          grant: "none",
          confidence: 0.9,
        }),
        "2026-11-15T00:00:00Z",
      );
      const before = plane.events().length;
      const r = await plane.guard(dana, { question: "freeze", at: AT, deadline_ms: 0 });
      expect(r).toMatchObject({ items: [], decision_id: null, complete: false });
      expect(r.cut).toEqual({ rule: GUARD_DEADLINE_ID, stage: "lock", fetched: 0, ranked: 0 });
      expect(plane.events().length).toBe(before);
      db.close();
    });
  });
});

// Card GV59d5: on Postgres as a served guard runs, its reads by plans the session keeps.
byKeptPlans();
