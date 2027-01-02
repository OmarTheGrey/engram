// Card GV6 (ADR 0072 decision 6, ADR 0073 decision 9; the plan's rule 5):
// guards decided on one read snapshot outside the lock and committed in one
// transaction (plane/batch.ts), on node:sqlite and on embedded Postgres.
//
// - n concurrent guards append n read events in one transaction, each guard's
//   answer, its event and its explanation rows those the single path gives it
//   run serially at the same projection (in order of access time), byte for
//   byte against a twin log;
// - a write that lands between the batch's decision and its commit sends the
//   batch back to be decided under the lock, so no answer reflects the
//   projection before that write; a read that moves no access time does not,
//   and one that moves it does;
// - a crash after the decision and before the commit answers every guard with
//   the error, and leaves no event: nothing is held in memory for later;
// - a batch never waits past max_wait_ms (counted on a fake clock, never on
//   the wall) and runs at once when full;
// - without the option no snapshot is taken: the single path, unchanged.
import { createFakeAdapter } from "@engram/adapters";
import { afterEach, describe, expect, test, vi } from "vitest";
import { type Db, DbConnectionLostError } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents, appendEvent, withReasonTail } from "../../../src/events.ts";
import { batchStats, checkBatch, NOT_A_READ_SINCE_SQL } from "../../../src/plane/batch.ts";
import {
  type Actor,
  createPlane,
  GUARD_CONNECTION_LOST_ID,
  type GuardQuery,
  type GuardResult,
  InvalidCallError,
  type Plane,
  type PlaneDeps,
} from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const owner: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform", "team:payments"],
};
const sara: Actor = { id: "person:sara", level: "team", memberships: ["team:platform"] };
const lena: Actor = { id: "person:lena", level: "team", memberships: ["team:legal"] };

function seedItems(): MemoryItem[] {
  const out: MemoryItem[] = [];
  for (let n = 1; n <= 12; n++)
    out.push(
      item(n, {
        scope: "team:platform",
        content: `release freeze note ${n}${n % 3 === 0 ? " freeze again" : ""}`,
        confidence: 0.5 + (n % 5) / 10,
        valid_from: `2026-10-${String(1 + (n % 9)).padStart(2, "0")}T00:00:00Z`,
        ...(n === 4 ? { valid_to: "2026-10-20T00:00:00Z" } : {}),
      }),
    );
  for (let n = 16; n <= 18; n++)
    out.push(item(n, { scope: "team:payments", content: `release freeze payments ${n}` }));
  out.push(
    item(19, {
      scope: "team:payments",
      content: "release freeze granted to lena",
      grants: [
        { to: "person:lena", class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" },
      ],
    }),
  );
  return out;
}

/** A Db that counts outer transactions and snapshots, and runs `afterSnapshot` once a snapshot ends. */
function watched(inner: Db, options: { snapshot?: boolean } = {}) {
  const counts = { transactions: 0, snapshots: 0 };
  let depth = 0;
  const hooks: { afterSnapshot?: () => void; beforeCommit?: () => void } = {};
  const db: Db = {
    dialect: inner.dialect,
    exec: (sql) => inner.exec(sql),
    prepare: (sql) => inner.prepare(sql),
    transaction<T>(fn: () => T): T {
      if (depth === 0) counts.transactions++;
      depth++;
      try {
        return inner.transaction(() => {
          const out = fn();
          if (depth === 1) hooks.beforeCommit?.();
          return out;
        });
      } finally {
        depth--;
      }
    },
    ...(options.snapshot === false
      ? {}
      : {
          snapshot<T>(fn: () => T): T {
            counts.snapshots++;
            if (inner.snapshot === undefined) throw new Error("no snapshot");
            const out = (inner as Required<Pick<Db, "snapshot">>).snapshot(fn);
            hooks.afterSnapshot?.();
            return out;
          },
        }),
    close: () => inner.close(),
  };
  return { db, counts, hooks };
}

interface Log {
  deps: PlaneDeps;
  plane: Plane;
  /** The batched plane's own deps, by which batchStats counts its batches. */
  batchedDeps: PlaneDeps;
  batched: Plane;
}

/** A migrated log on `db` seeded with seedItems, and a plane with and without the batch option sharing its ids. */
async function log(
  db: Db,
  batch: { max_wait_ms?: number; max_size?: number } = { max_wait_ms: 5, max_size: 8 },
): Promise<Log> {
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: testPolicy(),
    newId: () => id(900_000 + ++n),
  };
  const plane = createPlane(deps);
  for (const it of seedItems()) {
    const { event } = await plane.write(owner, it, AT);
    expect(event.decision, `seed write of ${it.id}`).toBe("allow");
  }
  const batchedDeps: PlaneDeps = { ...deps, commit: { batch } };
  return { deps, plane, batchedDeps, batched: createPlane(batchedDeps) };
}

/** Four guards: by three askers, one over an external retriever's ids, at three access times. */
const GUARDS: [Actor, GuardQuery][] = [
  [owner, { question: "release freeze", at: "2026-10-25T13:00:00Z", k: 5 }],
  [sara, { question: "freeze", at: AT }],
  [lena, { question: "release freeze", at: AT }],
  [owner, { question: "freeze", candidates: [id(1), id(16), id(99)], at: "2026-10-25T12:30:00Z" }],
];
/** The order a batch of GUARDS commits in: by the time each asks for, stable in arrival order. */
const SERIAL = [1, 2, 3, 0];

const explanationRows = (db: Db) =>
  db.prepare("SELECT read_id, rank, item_id, body FROM explanations ORDER BY read_id, rank").all();

forEachBackend((backend: Backend) => {
  test("n concurrent guards append n read events in one transaction, each the single path's answer run serially at the same projection", async () => {
    const w = watched(backend.migrated());
    const a = await log(w.db);
    const b = await log(backend.migrated());
    const before = { ...w.counts };
    const batched = await Promise.all(GUARDS.map(([actor, q]) => a.batched.guard(actor, q)));
    // One snapshot and one transaction for the four.
    expect(w.counts.snapshots - before.snapshots).toBe(1);
    expect(w.counts.transactions - before.transactions).toBe(1);
    expect(batchStats(a.batchedDeps)).toMatchObject({ batches: 1, committed: 4, redecided: 0 });
    const serial: GuardResult[] = [];
    for (const i of SERIAL) {
      const [actor, q] = GUARDS[i] as [Actor, GuardQuery];
      serial[i] = await b.plane.guard(actor, q);
    }
    expect(batched).toEqual(serial);
    expect(allEvents(w.db)).toEqual(allEvents(b.deps.db));
    expect(explanationRows(w.db)).toEqual(explanationRows(b.deps.db));
    // Each read event's ts is no earlier than the one before it.
    const reads = allEvents(w.db).filter((e) => e.op === "read");
    expect(reads.map((e) => e.ts)).toEqual([...reads.map((e) => e.ts)].sort());
    // Every guard was answered something the filter admits: lena only her grant.
    expect(batched[2]?.items.map((i) => i.id)).toEqual([id(19)]);
  });

  test("a write that lands between the decision and the commit sends the batch back: no answer reflects the projection before it", async () => {
    const [raw, other] = backend.migratedPair();
    const w = watched(raw);
    const a = await log(w.db);
    let writeSeq = -1;
    w.hooks.afterSnapshot = () => {
      w.hooks.afterSnapshot = undefined;
      // Another connection commits a write of an item both guards would see.
      other.transaction(() => {
        const late = item(50, { scope: "team:platform", content: "release freeze late note" });
        writeSeq = appendEvent(other, {
          id: id(800_001),
          ts: AT,
          op: "write",
          item_id: late.id,
          actor: owner.id,
          scope_from: null,
          scope_to: late.scope,
          decision: "allow",
          reason: "a write between the decision and the commit",
          policy_id: "test/write",
          item: late,
          schema_version: 1,
        }).seq;
        // And a retirement of an item the text guard would return.
        const gone = {
          ...(seedItems()[0] as MemoryItem),
          version: 2,
          status: "retired" as const,
        };
        writeSeq = appendEvent(other, {
          id: id(800_002),
          ts: AT,
          op: "write",
          item_id: gone.id,
          actor: owner.id,
          scope_from: null,
          scope_to: gone.scope,
          decision: "allow",
          reason: "a retirement between the decision and the commit",
          policy_id: "test/write",
          item: gone,
          schema_version: 1,
        }).seq;
      });
    };
    const [byIds, byText] = await Promise.all([
      a.batched.guard(owner, { question: "freeze", candidates: [id(50), id(1)], at: AT }),
      a.batched.guard(sara, { question: "release freeze", at: AT, k: 50 }),
    ]);
    // The new item admitted, the retired one gone from both answers.
    expect(byIds.items.map((i) => i.id)).toEqual([id(50)]);
    expect(byText.items.map((i) => i.id)).not.toContain(id(1));
    expect(byText.items.length).toBeGreaterThan(0);
    expect(batchStats(a.batchedDeps)).toMatchObject({ committed: 0, redecided: 2, failed: 0 });
    // Every read event of the batch follows the write.
    const reads = allEvents(w.db).filter((e) => e.op === "read");
    expect(reads.slice(-2).every((e) => e.seq > writeSeq)).toBe(true);
  });

  test("a read between the decision and the commit that moves no access time keeps the batch; one that does sends it back", async () => {
    const [raw, other] = backend.migratedPair();
    const w = watched(raw);
    const a = await log(w.db);
    // A read on the other connection at the batch's own time.
    w.hooks.afterSnapshot = () => {
      w.hooks.afterSnapshot = undefined;
      other.transaction(() => {
        appendEvent(other, {
          id: id(810_001),
          ts: AT,
          op: "read",
          item_id: null,
          actor: sara.id,
          scope_from: null,
          scope_to: null,
          decision: "allow",
          reason: "returned 0 of 0",
          policy_id: "test/read",
          item_ids: [],
          schema_version: 1,
        });
      });
    };
    await Promise.all([
      a.batched.guard(owner, { question: "freeze", at: AT }),
      a.batched.guard(sara, { question: "freeze", at: AT }),
    ]);
    expect(batchStats(a.batchedDeps)).toMatchObject({ committed: 2, redecided: 0 });
    // A read stamped later moves the log's head past the batch's time.
    w.hooks.afterSnapshot = () => {
      w.hooks.afterSnapshot = undefined;
      other.transaction(() => {
        appendEvent(other, {
          id: id(810_002),
          ts: "2026-10-26T00:00:00Z",
          op: "read",
          item_id: null,
          actor: sara.id,
          scope_from: null,
          scope_to: null,
          decision: "allow",
          reason: "returned 0 of 0",
          policy_id: "test/read",
          item_ids: [],
          schema_version: 1,
        });
      });
    };
    const late = await Promise.all([
      a.batched.guard(owner, { question: "freeze", at: AT }),
      a.batched.guard(sara, { question: "freeze", at: AT }),
    ]);
    expect(batchStats(a.batchedDeps)).toMatchObject({ committed: 2, redecided: 2 });
    // Decided again at the head's time, never at the stale one.
    for (const g of late) expect(g.event.ts).toBe("2026-10-26T00:00:00Z");
  });

  test("a crash after the decision and before the commit answers every guard with it and leaves no event", async () => {
    const w = watched(backend.migrated());
    const a = await log(w.db);
    const events = allEvents(w.db).length;
    w.hooks.afterSnapshot = () => {
      w.hooks.afterSnapshot = undefined;
      throw new Error("crashed after the decision");
    };
    const settled = await Promise.allSettled(GUARDS.map(([actor, q]) => a.batched.guard(actor, q)));
    expect(settled.map((s) => s.status)).toEqual(["rejected", "rejected", "rejected", "rejected"]);
    expect(allEvents(w.db)).toHaveLength(events);
    // A crash inside the commit's transaction, after the records: rolled back whole.
    w.hooks.beforeCommit = () => {
      w.hooks.beforeCommit = undefined;
      throw new Error("crashed before the commit");
    };
    const again = await Promise.allSettled(GUARDS.map(([actor, q]) => a.batched.guard(actor, q)));
    expect(again.every((s) => s.status === "rejected")).toBe(true);
    expect(allEvents(w.db)).toHaveLength(events);
    expect(explanationRows(w.db)).toEqual([]);
    expect(batchStats(a.batchedDeps)).toMatchObject({ committed: 0, redecided: 0, failed: 8 });
    // Nothing was queued: the next batch commits its own guards alone.
    await Promise.all(GUARDS.map(([actor, q]) => a.batched.guard(actor, q)));
    expect(allEvents(w.db)).toHaveLength(events + GUARDS.length);
  });

  test("one guard's record failing in the commit fails that guard alone: the rest are decided again by the single path", async () => {
    // Review of card GV6: lena's read event cannot be appended (its insert
    // throws inside the transaction, as its own event's check would).
    const inner = backend.migrated();
    const refused = new Error("lena's read event refused");
    const db: Db = {
      dialect: inner.dialect,
      exec: (sql) => inner.exec(sql),
      prepare: (sql) => {
        const st = inner.prepare(sql);
        if (!sql.startsWith("INSERT INTO events")) return st;
        return {
          get: (...p) => st.get(...p),
          all: (...p) => st.all(...p),
          run: (...p) => {
            if (p[2] === "read" && p[4] === lena.id) throw refused;
            return st.run(...p);
          },
        };
      },
      transaction: (fn) => inner.transaction(fn),
      ...(inner.snapshot === undefined
        ? {}
        : { snapshot: (fn) => (inner as Required<Pick<Db, "snapshot">>).snapshot(fn) }),
      close: () => inner.close(),
    };
    const a = await log(db);
    const b = await log(backend.migrated());
    const events = allEvents(db).length;
    const settled = await Promise.allSettled(GUARDS.map(([actor, q]) => a.batched.guard(actor, q)));
    expect(settled.map((s) => s.status)).toEqual([
      "fulfilled",
      "fulfilled",
      "rejected",
      "fulfilled",
    ]);
    expect((settled[2] as PromiseRejectedResult).reason).toBe(refused);
    expect(batchStats(a.batchedDeps)).toMatchObject({
      committed: 0,
      redecided: 4,
      failed: 1,
      // Card GV53: the batch's record failure counted, its cause kept.
      recordFailures: 1,
      lastRecordFailure: "lena's read event refused",
    });
    // The others: the single path's answers, run serially in the batch's order, lena's skipped.
    const serial: (GuardResult | undefined)[] = [];
    for (const i of SERIAL) {
      if (i === 2) continue;
      const [actor, q] = GUARDS[i] as [Actor, GuardQuery];
      serial[i] = await b.plane.guard(actor, q);
    }
    // The rolled-back records spent ids from the plane's counter, so the ids
    // the plane makes (900,000 on) are compared by place, not by value.
    const sansIds = (v: unknown) =>
      JSON.parse(JSON.stringify(v).replace(/00000090\d{4}/g, "minted")) as unknown;
    for (const i of [0, 1, 3])
      expect(sansIds((settled[i] as PromiseFulfilledResult<GuardResult>).value)).toEqual(
        sansIds(serial[i]),
      );
    expect(allEvents(db)).toHaveLength(events + 3);
    expect(sansIds(allEvents(db))).toEqual(sansIds(allEvents(b.deps.db)));
  });

  test("a record failing only in the batch's commit is counted with its cause, though the single path then records it", async () => {
    // Card GV53 (card GV6's review): lena's read event is refused once, inside
    // the batch's transaction; decided again by the single path, it lands, so
    // no guard fails, yet the batch-only failure is not lost.
    const inner = backend.migrated();
    let refusals = 0;
    const db: Db = {
      dialect: inner.dialect,
      exec: (sql) => inner.exec(sql),
      prepare: (sql) => {
        const st = inner.prepare(sql);
        if (!sql.startsWith("INSERT INTO events")) return st;
        return {
          get: (...p) => st.get(...p),
          all: (...p) => st.all(...p),
          run: (...p) => {
            if (p[2] === "read" && p[4] === lena.id && refusals === 0) {
              refusals++;
              throw new Error("lena's read event refused once");
            }
            return st.run(...p);
          },
        };
      },
      transaction: (fn) => inner.transaction(fn),
      ...(inner.snapshot === undefined
        ? {}
        : { snapshot: (fn) => (inner as Required<Pick<Db, "snapshot">>).snapshot(fn) }),
      close: () => inner.close(),
    };
    const a = await log(db);
    const events = allEvents(db).length;
    const settled = await Promise.allSettled(GUARDS.map(([actor, q]) => a.batched.guard(actor, q)));
    expect(settled.map((s) => s.status)).toEqual(GUARDS.map(() => "fulfilled"));
    expect(allEvents(db)).toHaveLength(events + GUARDS.length);
    const stats = batchStats(a.batchedDeps);
    if (inner.snapshot === undefined) {
      // No read snapshot: every guard took the single path, no batch commit was tried.
      expect(stats).toMatchObject({ committed: 0, failed: 0, recordFailures: 0 });
      return;
    }
    expect(stats).toMatchObject({
      committed: 0,
      redecided: GUARDS.length,
      failed: 0,
      recordFailures: 1,
      lastRecordFailure: "lena's read event refused once",
    });
  });
});

describe("the batch's window and size (on a fake clock)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // The second review of card GV21: a connection lost in a guard's record was
  // taken for that guard's own failure, so each guard of the batch was decided
  // again by itself, each waiting out the outage in turn.
  for (const [where, options] of [
    ["in the batch's commit", {}],
    ["while the batch is decided again one by one", { snapshot: false }],
  ] as const)
    test(`the connection to the log lost ${where}: every guard of the batch is answered with the one loss, tried once`, async () => {
      const w = watched(openSqlite(":memory:"), options);
      let away = false;
      const db: Db = {
        ...w.db,
        prepare(sql) {
          const s = w.db.prepare(sql);
          return {
            run: (...p) => {
              if (away && /INSERT INTO events/.test(sql)) throw new DbConnectionLostError("gone");
              return s.run(...p);
            },
            get: (...p) => s.get(...p),
            all: (...p) => s.all(...p),
          };
        },
      };
      const { batched } = await log(db, { max_wait_ms: 5, max_size: GUARDS.length });
      const events = allEvents(db).length;
      const before = w.counts.transactions;
      away = true;
      const lost = await Promise.all(GUARDS.map(([a, q]) => batched.guard(a, q)));
      for (const g of lost)
        expect(g).toMatchObject({ items: [], event: null, policy_id: GUARD_CONNECTION_LOST_ID });
      expect(w.counts.transactions - before).toBe(1);
      away = false;
      expect(allEvents(db)).toHaveLength(events);
      const after = await Promise.all(GUARDS.map(([a, q]) => batched.guard(a, q)));
      for (const g of after) expect(g.event).not.toBeNull();
    });

  test("a batch never waits past max_wait_ms after its first guard", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const a = await log(openSqlite(":memory:"), { max_wait_ms: 50, max_size: 8 });
    let done = false;
    const g = a.batched.guard(sara, { question: "freeze", at: AT }).then((r) => {
      done = true;
      return r;
    });
    await vi.advanceTimersByTimeAsync(49);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    expect((await g).items.length).toBeGreaterThan(0);
  });

  test("a full batch runs at once, and the rest wait for the next window", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const a = await log(openSqlite(":memory:"), { max_wait_ms: 1000, max_size: 2 });
    const settled: number[] = [];
    const guards = [0, 1, 2].map((i) =>
      a.batched.guard(sara, { question: "freeze", at: AT }).then(() => settled.push(i)),
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(settled.sort()).toEqual([0, 1]);
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.all(guards);
    expect(batchStats(a.batchedDeps)).toMatchObject({
      batches: 2,
      guards: 3,
      committed: 3,
      largest: 2,
    });
  });
});

describe("the option", () => {
  test("without it a guard takes no snapshot: the single path", async () => {
    const w = watched(openSqlite(":memory:"));
    const a = await log(w.db);
    await a.plane.guard(sara, { question: "freeze", at: AT });
    await a.plane.read(sara, { text: "freeze", at: AT });
    expect(w.counts.snapshots).toBe(0);
  });

  test("a plain read is never batched under it", async () => {
    const w = watched(openSqlite(":memory:"));
    const a = await log(w.db);
    await a.batched.read(sara, { text: "freeze", at: AT });
    expect(w.counts.snapshots).toBe(0);
  });

  test("on a handle without a read snapshot each guard is decided under the lock, with the same answers", async () => {
    const w = watched(openSqlite(":memory:"), { snapshot: false });
    const a = await log(w.db);
    const b = await log(openSqlite(":memory:"));
    const got = await Promise.all(GUARDS.map(([actor, q]) => a.batched.guard(actor, q)));
    const serial: GuardResult[] = [];
    for (const i of SERIAL) {
      const [actor, q] = GUARDS[i] as [Actor, GuardQuery];
      serial[i] = await b.plane.guard(actor, q);
    }
    expect(got).toEqual(serial);
    expect(batchStats(a.batchedDeps)).toMatchObject({ committed: 0, redecided: 4 });
  });

  test("each guard of a batch is decided and recorded in its own call's context: a delegated key's tail is its own", async () => {
    const a = await log(openSqlite(":memory:"));
    const tail = (t: string) =>
      `; an agent's act for person:omar under its delegated authority, on the plan ${t}`;
    const [first, second] = await Promise.all([
      withReasonTail(tail("plan-a"), () => a.batched.guard(owner, { question: "freeze", at: AT })),
      withReasonTail(tail("plan-b"), () => a.batched.guard(sara, { question: "freeze", at: AT })),
    ]);
    expect(batchStats(a.batchedDeps)).toMatchObject({ committed: 2 });
    const reasons = new Map(allEvents(a.deps.db).map((e) => [e.id, e.reason]));
    expect(reasons.get(first.decision_id)).toMatch(/plan-a$/);
    expect(reasons.get(second.decision_id)).toMatch(/plan-b$/);
  });

  test("a malformed option is refused when the plane is built", () => {
    const db = openSqlite(":memory:");
    migrate(db);
    const deps = { db, adapter: createFakeAdapter(), policy: testPolicy(), newId: () => id(1) };
    for (const batch of [
      { max_wait_ms: -1 },
      { max_wait_ms: 1001 },
      { max_size: 0 },
      { max_size: 1.5 },
      { size: 3 },
    ])
      expect(() => createPlane({ ...deps, commit: { batch } as never })).toThrow(InvalidCallError);
    expect(checkBatch({})).toEqual({ max_wait_ms: 2, max_size: 32 });
  });

  test("the commit's check is one statement over the events after the snapshot's head", () => {
    expect(NOT_A_READ_SINCE_SQL).toBe(
      "SELECT seq FROM events WHERE seq > ? AND op <> 'read' ORDER BY seq LIMIT 1",
    );
  });
});
