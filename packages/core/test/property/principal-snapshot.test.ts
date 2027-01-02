// Card GV4: the principal snapshot (plane/principal.ts). A read's first stage
// takes the asker's reach from a snapshot keyed by the actor, the policy and
// the reach epoch (the seq of the last event that can change what anyone
// reaches, events.ts REACH_CHANGING), instead of reading it again. On SQLite
// and embedded Postgres:
//
// 1. The epoch's list classes every op MemoryEvent knows, so a new op fails
//    here until it is classed.
// 2. A property: over random writes, rewrites, grant changes (added,
//    removed, an expiry passing with no event), promotions and moves,
//    approvals, refusals and expiries of review requests, retention sweeps
//    (evictions), offboardings, consent declarations and withdrawals,
//    adoptions of store records, withholds, releases, pauses, resumes and
//    reads, guards and by-id reads by actors of random levels and
//    memberships, a log whose reads use the snapshot and a log whose reads
//    never do return, explain and record byte for byte the same: every
//    call's answer, every event, every explanation row and the projection.
//    The epoch is after each step the last reach-changing event's seq,
//    rebuild() recomputes it, and a read is served from the snapshot exactly
//    when that actor's snapshot was built at the epoch the log stands at:
//    after any reach-changing event the next read rebuilds, or (card GV51,
//    on a case whose cached log has the carry on) brings the snapshot
//    forward from its shell by the events since, and answers byte for byte
//    as the log without snapshots. After each step the handle holds exactly
//    the snapshots built at the epoch it stands at, and shells (columns,
//    nothing whole) of no more readers than it saw, none with the carry off.
// 3. Two handles of one log never serve each other's stale snapshot.
// 4. Under the read's lock the key is checked again: an event committed
//    between the key's read and the lock is read by the lock's second look,
//    and an epoch behind the snapshot's (a log rewound) is never served: the
//    read runs again without the snapshot, one event appended.
// 5. The map is bounded: least recently used out past its stated size, in
//    snapshots and in rows; a reach larger than the row bound is never kept.
// 6. An offboarding leaves no snapshot holding what it erased: on its own
//    handle at once, on another at that handle's next resolve.
//
// ENGRAM_PRINCIPAL_RUNS sets the property's run count on SQLite (Postgres
// runs backend.runs of it). A failure prints fast-check's seed and path.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Db, Statement } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import {
  allEvents,
  appendEvent,
  currentItems,
  onReachMove,
  REACH_CHANGING,
  rebuild,
} from "../../src/events.ts";
import { reachRows } from "../../src/items.ts";
import { keepChain } from "../../src/log/chain.ts";
import { adoptStoreItems } from "../../src/plane/adopt.ts";
import {
  PRINCIPAL_SNAPSHOTS_MAX,
  principalKey,
  principalStats,
  REACH_KEY_SQL,
  reachEpoch,
  setPrincipalBounds,
  setPrincipalCarry,
  setPrincipalSnapshots,
} from "../../src/plane/principal.ts";
import {
  type Actor,
  createPlane,
  type OffboardRequest,
  offboard,
  type Plane,
  type PlaneDeps,
} from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import { EventOp, type MemoryEvent, type MemoryItem, type Policy } from "../../src/schema.ts";
import { addSeconds } from "../../src/time.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import { seededKeeper } from "../helpers/chain.ts";

const RUNS = Number(process.env.ENGRAM_PRINCIPAL_RUNS ?? 100);

const TWIN = new URL("../../../pi-package/profiles/twin.yaml", import.meta.url);
/**
 * The twin profile with budgets small enough for a sweep to evict in a run,
 * and (review of card GV4) the role scope reviewed under an approval route to
 * HR whose requests expire in a day, so a run approves, refuses and expires
 * requests (card E2.19).
 */
const POLICY: Policy = (() => {
  const p = parsePolicy(readFileSync(TWIN, "utf8"), "twin.yaml");
  return {
    ...p,
    id: "profile.twin.gv4",
    write: p.write.map((r) => (r.scope === "role" ? { ...r, requires_review: true } : r)),
    retention: p.retention.map((r) =>
      r.scope === "person" && r.class === "semantic"
        ? { ...r, budget: 2, eviction: "recency" as const }
        : r.scope === "role" && r.class === "semantic"
          ? { ...r, budget: 2 }
          : r,
    ),
    approval: {
      routes: [{ scope: "role:release", approvers: ["person:hr"], expires_after: 86_400 }],
    },
  };
})();

const START = "2026-11-19T10:00:00Z";
/** Every grant's expiry: a clock advance passes it with no event. */
const UNTIL = "2026-12-01T00:00:00Z";
const PERSON = "person:dana";
const LEES = "person:lee";
const ROLE = "role:release";
const SAMS = "person:sam";
const SCOPES = [PERSON, ROLE, LEES] as const;

const DANA: Actor = { id: PERSON, level: "person", memberships: [PERSON, ROLE], source: "user" };
const AGENT: Actor = { ...DANA, source: "model" };
const LEE: Actor = { id: LEES, level: "person", memberships: [LEES, ROLE], source: "user" };
const HR: Actor = {
  id: "person:hr",
  level: "person",
  memberships: ["person:hr", PERSON, ROLE, LEES],
  source: "user",
};
const WRITERS = { dana: DANA, agent: AGENT, lee: LEE } as const;
const LEAVE: OffboardRequest = { person: PERSON, roles: [{ scope: ROLE, successor: LEE.id }] };
const HOME = { dana: [PERSON, ROLE], agent: [PERSON, ROLE], lee: [LEES, ROLE] } as const;

const itemId = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
/** Ids for new items, per scope. */
const POOL: Record<string, string[]> = {
  [PERSON]: [1, 2, 3, 4].map(itemId),
  [ROLE]: [5, 6, 7].map(itemId),
  [LEES]: [8, 9].map(itemId),
};

/** A reader of a random level and memberships (the actor a surface supplies). */
interface Reader {
  id: string;
  level: Actor["level"];
  memberships: string[];
}
const arbReader: fc.Arbitrary<Reader> = fc.record({
  id: fc.constantFrom(SAMS, PERSON, LEES, "person:hr"),
  level: fc.constantFrom<Actor["level"]>("person", "person", "role", "team"),
  memberships: fc.subarray([PERSON, ROLE, LEES, SAMS, "person:hr"]),
});

type Op =
  | {
      t: "write";
      who: keyof typeof WRITERS;
      live: boolean;
      pick: number;
      scope: number;
      grant: boolean;
    }
  | { t: "grant"; who: "dana" | "lee"; pick: number; add: boolean }
  | { t: "promote"; by: "hr" | "dana" | "lee"; pick: number; widen: boolean }
  | { t: "refuse"; pick: number }
  | { t: "expire" }
  | { t: "retain"; scope: number; who: keyof typeof WRITERS }
  | { t: "offboard" }
  | { t: "declare"; topic: number }
  | { t: "withdraw" }
  | { t: "adopt"; n: number; grant: boolean }
  | { t: "withhold"; pick: number }
  | { t: "release" }
  | { t: "pause" }
  | { t: "resume" }
  | { t: "advance"; days: number }
  | { t: "read"; reader: number; text: boolean }
  | { t: "guard"; reader: number; k: number }
  | { t: "byId"; reader: number; pick: number };

const reads: fc.Arbitrary<Op>[] = [
  fc.record({ t: fc.constant("read" as const), reader: fc.nat(3), text: fc.boolean() }),
  fc.record({
    t: fc.constant("guard" as const),
    reader: fc.nat(3),
    k: fc.integer({ min: 1, max: 4 }),
  }),
  fc.record({ t: fc.constant("byId" as const), reader: fc.nat(3), pick: fc.nat(8) }),
];
const arbOp: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      t: fc.constant("write" as const),
      who: fc.constantFrom<keyof typeof WRITERS>("dana", "agent", "lee"),
      live: fc.boolean(),
      pick: fc.nat(8),
      scope: fc.nat(1),
      grant: fc.boolean(),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      t: fc.constant("grant" as const),
      who: fc.constantFrom<"dana" | "lee">("dana", "lee"),
      pick: fc.nat(8),
      add: fc.boolean(),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      t: fc.constant("promote" as const),
      by: fc.constantFrom<"hr" | "dana" | "lee">("hr", "dana", "lee"),
      pick: fc.nat(8),
      widen: fc.boolean(),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      t: fc.constant("retain" as const),
      scope: fc.nat(2),
      who: fc.constantFrom<keyof typeof WRITERS>("dana", "agent", "lee"),
    }),
  },
  { weight: 1, arbitrary: fc.record({ t: fc.constant("refuse" as const), pick: fc.nat(8) }) },
  { weight: 1, arbitrary: fc.constant({ t: "expire" as const }) },
  { weight: 1, arbitrary: fc.constant({ t: "offboard" as const }) },
  { weight: 1, arbitrary: fc.record({ t: fc.constant("declare" as const), topic: fc.nat(1) }) },
  { weight: 1, arbitrary: fc.constant({ t: "withdraw" as const }) },
  {
    weight: 1,
    arbitrary: fc.record({ t: fc.constant("adopt" as const), n: fc.nat(3), grant: fc.boolean() }),
  },
  { weight: 2, arbitrary: fc.record({ t: fc.constant("withhold" as const), pick: fc.nat(8) }) },
  { weight: 1, arbitrary: fc.constant({ t: "release" as const }) },
  { weight: 1, arbitrary: fc.constant({ t: "pause" as const }) },
  { weight: 1, arbitrary: fc.constant({ t: "resume" as const }) },
  {
    weight: 1,
    arbitrary: fc.record({
      t: fc.constant("advance" as const),
      days: fc.integer({ min: 1, max: 14 }),
    }),
  },
  ...reads.map((arbitrary) => ({ weight: 4, arbitrary })),
);

interface Case {
  readers: Reader[];
  ops: Op[];
  search: boolean;
  /** Card GV51: whether the cached log carries its passed snapshots forward. */
  carry: boolean;
}
const arbCase: fc.Arbitrary<Case> = fc.record({
  // The first reader is Sam, who reaches only what grants name.
  readers: fc
    .array(arbReader, { minLength: 3, maxLength: 3 })
    .map((rs) => [{ id: SAMS, level: "person" as const, memberships: [SAMS] }, ...rs]),
  ops: fc.array(arbOp, { minLength: 12, maxLength: 40 }),
  search: fc.boolean(),
  carry: fc.boolean(),
});

interface Sys {
  db: Db;
  deps: PlaneDeps;
  plane: Plane;
}

function system(
  db: Db,
  snapshots: boolean,
  search: boolean,
  prefix = "01990000",
  carry = false,
): Sys {
  migrate(db);
  setPrincipalSnapshots(db, snapshots);
  setPrincipalCarry(db, carry);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter({ search, history: false }),
    policy: POLICY,
    newId: () => `${prefix}-0000-7000-8000-${String(++n).padStart(12, "0")}`,
  };
  return { db, deps, plane: createPlane(deps) };
}

const nth = <T>(xs: readonly T[], k: number): T | undefined =>
  xs.length === 0 ? undefined : xs[k % xs.length];

/** A call's answer or its error, as text: what the two logs must give alike. */
async function answer(fn: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await fn());
  } catch (e) {
    return `error ${(e as Error).name}: ${(e as Error).message}`;
  }
}

/** The epoch as the log's events give it: the last allowed event whose op can change reach. */
function epochFromEvents(events: readonly MemoryEvent[]): number {
  let out = -1;
  for (const e of events) if (e.decision === "allow" && REACH_CHANGING[e.op]) out = e.seq;
  return out;
}

const asActor = (r: Reader): Actor => ({ ...r, source: "user" });

/** What a run saw, so a property that never exercised the snapshot fails. */
interface Seen {
  hits: number;
  rebuiltAfterChange: number;
  /** Card GV51: reads whose snapshot was brought forward from its shell. */
  carried: number;
  hitAfterExpiry: number;
  offboards: number;
  withholds: number;
  granted: number;
  declared: number;
  adopted: number;
  refused: number;
}

/**
 * The call `op` makes, fixed before either log runs it: the items it names
 * are chosen from `pick`'s projection as it stands now, so both logs get the
 * same call. Returns a function applying it to a system and giving its answer.
 */
function plan(op: Op, c: Case, at: string, pick: Db): (s: Sys) => Promise<string> {
  const live = currentItems(pick).filter((i) => i.status === "active");
  const none = (why: string) => async () => why;
  switch (op.t) {
    case "write": {
      const actor = WRITERS[op.who];
      const held = op.live ? nth(live, op.pick) : undefined;
      const home = HOME[op.who][op.scope % 2] as string;
      const id = held?.id ?? (nth(POOL[home] as string[], op.pick) as string);
      const prior = currentItems(pick).find((i) => i.id === id);
      const scope = prior?.scope ?? home;
      const it = {
        id,
        class: "semantic",
        scope,
        owner: prior?.owner ?? actor.id,
        content: `${actor.id}'s note ${op.pick} at ${at}`,
        provenance: {
          kind: "user",
          ref: "doc/1",
          hash: `sha256:${"0".repeat(64)}`,
          actor: actor.id,
        },
        confidence: 0.9,
        valid_from: prior?.valid_from ?? at,
        valid_to: null,
        ttl: null,
        grants: op.grant
          ? [{ to: SAMS, class: "semantic", mode: "read", expires: UNTIL }]
          : (prior?.grants ?? []),
        version: (prior?.version ?? 0) + 1,
        lineage: [],
        status: "active",
        store_ref: null,
        schema_version: 1,
      } as MemoryItem;
      return (s) => answer(() => s.plane.write(actor, structuredClone(it), at));
    }
    case "grant": {
      const actor = WRITERS[op.who];
      const held = nth(
        live.filter((i) => i.owner === actor.id && (op.add || i.grants.length > 0)),
        op.pick,
      );
      if (held === undefined) return none("no item");
      const grant = { to: SAMS, class: held.class, mode: "read" as const, expires: UNTIL };
      const change = op.add ? { add: [grant] } : { remove: [held.grants[0] ?? grant] };
      return (s) => answer(() => s.plane.changeGrants(actor, held.id, change, at));
    }
    case "promote": {
      // An active item of a person scope widened (or promoted in place), or
      // a candidate (a write into the reviewed role scope) approved.
      const actor = op.by === "hr" ? HR : WRITERS[op.by];
      const held = nth(
        currentItems(pick).filter(
          (i) =>
            actor.memberships.includes(i.scope) &&
            (i.status === "candidate" || (i.status === "active" && i.scope.startsWith("person:"))),
        ),
        op.pick,
      );
      if (held === undefined) return none("no item");
      const to = op.widen ? ROLE : held.scope;
      return (s) =>
        answer(() => s.plane.promote(actor, held.id, to, at, { review: op.by === "hr" }));
    }
    case "refuse": {
      const held = nth(
        currentItems(pick).filter((i) => i.status === "candidate"),
        op.pick,
      );
      if (held === undefined) return none("no candidate");
      return (s) => answer(() => s.plane.refuse(HR, held.id, "not for the role", at));
    }
    case "expire":
      return (s) => answer(() => s.plane.expireRequests(HR, ROLE, at));
    case "retain":
      return (s) => answer(() => s.plane.retain(WRITERS[op.who], SCOPES[op.scope] as string, at));
    case "offboard":
      return (s) => answer(() => offboard(s.deps, HR, LEAVE, at));
    case "declare": {
      const topic = op.topic === 0 ? "note" : "salary";
      return (s) => answer(() => s.plane.declareConsent(DANA, { scope: PERSON, topic }, at));
    }
    case "withdraw":
      return async (s) => {
        const listed = await s.plane.consent(DANA, PERSON, at);
        const row = listed.declared.find((r) => r.active);
        if (row === undefined) return "no opt-out";
        return answer(() => s.plane.withdrawConsent(DANA, row.id, at));
      };
    case "adopt": {
      // A record written into the store outside the plane, adopted as its
      // owner (the read surfaces' before-read step, card RV5).
      const record = item(200 + op.n, PERSON, PERSON, op.grant ? [SAM_GRANT] : []);
      record.content = `adopted note ${op.n} at ${at}`;
      return async (s) => {
        await s.deps.adapter.write(structuredClone(record));
        return answer(() => adoptStoreItems(s.deps, DANA, PERSON, at));
      };
    }
    case "withhold": {
      const held = nth(
        live.filter((i) => i.owner === PERSON),
        op.pick,
      );
      if (held === undefined) return none("no item");
      return (s) => answer(() => s.plane.withhold(DANA, { item_id: held.id }, at));
    }
    case "release":
      return async (s) => {
        const listed = await s.plane.withholds(DANA, at);
        const row = listed.withholds.find((r) => r.target !== "pause");
        if (row === undefined) return "no withhold";
        return answer(() => s.plane.release(DANA, row.id, at));
      };
    case "pause":
      return (s) => answer(() => s.plane.pause(DANA, at));
    case "resume":
      return (s) => answer(() => s.plane.resume(DANA, at));
    case "advance":
      return none("advanced");
    case "read": {
      const reader = asActor(c.readers[op.reader] as Reader);
      return (s) =>
        answer(() => s.plane.read(reader, { at, ...(op.text ? { text: "note" } : {}) }));
    }
    case "guard": {
      const reader = asActor(c.readers[op.reader] as Reader);
      return (s) => answer(() => s.plane.guard(reader, { question: "note", k: op.k, at }));
    }
    case "byId": {
      const target = nth(currentItems(pick), op.pick);
      if (target === undefined) return none("no item");
      const reader = asActor(c.readers[op.reader] as Reader);
      return (s) => answer(() => s.plane.readById(reader, target.id, { at }));
    }
  }
}

const rows = (db: Db, sql: string) => JSON.stringify(db.prepare(sql).all());

async function run(backend: Backend, c: Case, seen: Seen): Promise<void> {
  const cached = system(backend.migrated(), true, c.search, undefined, c.carry);
  const plain = system(backend.migrated(), false, c.search);
  try {
    let at = START;
    // The epoch each reader's snapshot was built at, as the cached log stands.
    const built = new Map<string, number>();
    let expiredSince = false;
    for (const [step, op] of c.ops.entries()) {
      if (op.t === "advance") {
        const next = addSeconds(at, op.days * 86_400) as string;
        if (at < UNTIL && next >= UNTIL) expiredSince = true;
        at = next;
        continue;
      }
      const before = principalStats(cached.db);
      const epoch = reachEpoch(cached.db);
      const reader =
        op.t === "read" || op.t === "guard" ? asActor(c.readers[op.reader] as Reader) : undefined;
      const key = reader === undefined ? undefined : principalKey(POLICY, reader);
      const call = plan(op, c, at, cached.db);
      const a = await call(cached);
      const b = await call(plain);
      const where = `step ${step} ${JSON.stringify(op)}`;
      expect(a, `${where}: the snapshot changed the answer`).toBe(b);
      const after = principalStats(cached.db);
      // The log without snapshots never builds or carries one.
      const p = principalStats(plain.db);
      expect(p.hits + p.builds + p.carried).toBe(0);
      if (key !== undefined) {
        // Served from the snapshot exactly when it was built at this epoch;
        // otherwise built, or (card GV51) brought forward from its shell.
        const hit = built.get(key) === epoch;
        const carried = after.carried - before.carried;
        expect(
          {
            hits: after.hits - before.hits,
            renewed: after.builds - before.builds + carried,
          },
          `${where}: snapshot ${hit ? "hit" : "miss"} expected`,
        ).toEqual(hit ? { hits: 1, renewed: 0 } : { hits: 0, renewed: 1 });
        // Only a reader whose snapshot an epoch passed has a shell to carry,
        // and only on a handle with the carry on: off, a miss rebuilds.
        if (carried > 0) expect(built.has(key), `${where}: carried from no shell`).toBe(true);
        if (!c.carry) expect(carried, `${where}: carried with the carry off`).toBe(0);
        if (hit) seen.hits++;
        if (hit && expiredSince) seen.hitAfterExpiry++;
        if (!hit && built.has(key)) seen.rebuiltAfterChange++;
        if (carried > 0) seen.carried++;
        built.set(key, epoch);
        if (reader?.id === SAMS && a.includes(PERSON)) seen.granted++;
      } else {
        // Nothing else reads, builds, carries or refuses a snapshot (an event
        // that can change reach makes them shells, checked below).
        const counted = ({ hits, builds, carried, refused }: typeof after) => ({
          hits,
          builds,
          carried,
          refused,
        });
        expect(counted(after)).toEqual(counted(before));
      }
      if (op.t === "offboard" && a.includes('"allow"')) seen.offboards++;
      if (op.t === "withhold" && a.includes('"allow"')) seen.withholds++;
      if (op.t === "declare" && a.includes('"allow"')) seen.declared++;
      if (op.t === "adopt" && /"allowed":[1-9]/.test(a)) seen.adopted++;
      if (op.t === "refuse" && a.includes('"allow"')) seen.refused++;
      // No snapshot outlives the epoch it was built at (review of card GV4):
      // the handle holds exactly the snapshots built at the epoch it stands
      // at, so nothing a reach-changing event took away (an erased item's
      // content above all) stays in memory. Card GV51: the others are shells,
      // which hold columns and nothing whole.
      const standing = reachEpoch(cached.db);
      const held = principalStats(cached.db);
      expect(held.cached, `${where}: snapshots held`).toBe(
        [...built.values()].filter((e) => e === standing).length,
      );
      expect(held.cached + held.shells, `${where}: snapshots and shells held`).toBeLessThanOrEqual(
        built.size,
      );
      if (!c.carry) expect(held.shells, `${where}: shells with the carry off`).toBe(0);
      // The epoch is the last reach-changing event's seq, on both logs.
      expect(reachEpoch(cached.db), `${where}: the epoch`).toBe(
        epochFromEvents(allEvents(cached.db)),
      );
      expect(reachEpoch(plain.db)).toBe(reachEpoch(cached.db));
    }
    // Byte for byte: every event, every explanation row, the projection.
    const events = "SELECT seq, id, op, item_id, actor, decision, body FROM events ORDER BY seq";
    expect(rows(cached.db, events)).toBe(rows(plain.db, events));
    const explained =
      "SELECT read_id, rank, item_id, body FROM explanations ORDER BY read_id, rank";
    expect(rows(cached.db, explained)).toBe(rows(plain.db, explained));
    const items = "SELECT id, status, body FROM items ORDER BY id";
    expect(rows(cached.db, items)).toBe(rows(plain.db, items));
    // rebuild() recomputes the epoch from the events alone.
    const kept = reachEpoch(cached.db);
    rebuild(cached.db);
    expect(reachEpoch(cached.db)).toBe(kept);
  } finally {
    cached.db.close();
    plain.db.close();
  }
}

const item = (n: number, scope: string, owner: string, grants: MemoryItem["grants"] = []) =>
  ({
    id: itemId(100 + n),
    class: "semantic",
    scope,
    owner,
    content: `release note ${n}`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: owner },
    confidence: 0.9,
    valid_from: START,
    valid_to: null,
    ttl: null,
    grants,
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

const SAM: Actor = { id: SAMS, level: "person", memberships: [SAMS], source: "user" };
const SAM_GRANT = { to: SAMS, class: "semantic" as const, mode: "read" as const, expires: UNTIL };
const ids = (r: { items: readonly MemoryItem[] }) => r.items.map((i) => i.id);

/** Cuts `db`'s log back to before `seq`: its events from `seq` on and the explanation rows of their reads (card GV50, item 3). */
function cutBack(db: Db, seq: number): void {
  db.exec(`DELETE FROM explanations WHERE read_id IN (SELECT id FROM events WHERE seq >= ${seq})`);
  db.exec(`DELETE FROM events WHERE seq >= ${seq}`);
}

/** A Db whose key read (REACH_KEY_SQL) runs `after` once, the next time it is read after `arm`. */
function intercepting(db: Db) {
  let pending: (() => void) | undefined;
  const wrapped: Db = {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    transaction: (fn) => db.transaction(fn),
    close: () => db.close(),
    prepare(sql): Statement {
      const s = db.prepare(sql);
      if (sql !== REACH_KEY_SQL) return s;
      return {
        run: (...p) => s.run(...p),
        all: (...p) => s.all(...p),
        get: (...p) => {
          const row = s.get(...p);
          const fn = pending;
          pending = undefined;
          fn?.();
          return row;
        },
      };
    },
  };
  return { db: wrapped, arm: (fn: () => void) => (pending = fn) };
}

describe("the principal snapshot (card GV4)", () => {
  test("the reach epoch's list classes every op a MemoryEvent knows", () => {
    expect(Object.keys(REACH_CHANGING).sort()).toEqual([...EventOp.options].sort());
    // What a read, a lint and a blocked bypass append changes no one's reach.
    expect(EventOp.options.filter((op) => !REACH_CHANGING[op]).sort()).toEqual([
      "bypass_blocked",
      "lint",
      "read",
    ]);
  });

  forEachBackend((backend) => {
    const name = "cached and uncached reads are byte for byte alike over random operations";
    test(name, async () => {
      const seen: Seen = {
        hits: 0,
        rebuiltAfterChange: 0,
        carried: 0,
        hitAfterExpiry: 0,
        offboards: 0,
        withholds: 0,
        granted: 0,
        declared: 0,
        adopted: 0,
        refused: 0,
      };
      await fc.assert(
        fc.asyncProperty(arbCase, (c) => run(backend, c, seen)),
        { numRuns: backend.runs(RUNS), seed: seedFor(`${backend.name} ${name}`) },
      );
      const said = JSON.stringify(seen);
      process.stdout.write(`GV4 ${backend.name} seen ${said}\n`);
      expect(seen.hits, said).toBeGreaterThan(0);
      expect(seen.rebuiltAfterChange, said).toBeGreaterThan(0);
      expect(seen.carried, said).toBeGreaterThan(0);
      expect(seen.hitAfterExpiry, said).toBeGreaterThan(0);
      expect(seen.offboards, said).toBeGreaterThan(0);
      expect(seen.withholds, said).toBeGreaterThan(0);
      expect(seen.granted, said).toBeGreaterThan(0);
      expect(seen.declared, said).toBeGreaterThan(0);
      expect(seen.adopted, said).toBeGreaterThan(0);
      expect(seen.refused, said).toBeGreaterThan(0);
    }, 600_000);

    test("two handles of one log never serve each other's stale snapshot", async () => {
      const [one, two] = backend.migratedPair();
      const a = system(one, true, false);
      const b = system(two, true, false, "019a0000");
      await a.plane.write(DANA, item(1, PERSON, PERSON), START);
      expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([]);
      expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([]);
      expect(principalStats(one).hits).toBe(1);
      // The other handle grants Sam the item: the first handle's snapshot is stale.
      const grant = { to: SAMS, class: "semantic" as const, mode: "read" as const, expires: UNTIL };
      const changed = await b.plane.changeGrants(DANA, itemId(101), { add: [grant] }, START);
      expect(changed.decision).toBe("allow");
      // Card GV51: not served; brought forward from its shell by the grant's event.
      const renewed = principalStats(one).builds + principalStats(one).carried;
      expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([itemId(101)]);
      expect(principalStats(one).builds + principalStats(one).carried).toBe(renewed + 1);
      expect(principalStats(one).hits).toBe(1);
      // And back: removed on the first handle, the second handle's snapshot is not served.
      expect(ids(await b.plane.read(SAM, { at: START }))).toEqual([itemId(101)]);
      await a.plane.changeGrants(DANA, itemId(101), { remove: [grant] }, START);
      expect(ids(await b.plane.read(SAM, { at: START }))).toEqual([]);
      one.close();
      two.close();
    });

    test("a rebuild on another handle moves the epoch's generation, so this handle's snapshot is not served (card GV19, GV52 row 9)", async () => {
      const [one, two] = backend.migratedPair();
      const a = system(one, true, false);
      await a.plane.write(DANA, item(5, PERSON, PERSON), START);
      expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([]);
      expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([]);
      const hits = principalStats(one).hits;
      expect(hits).toBeGreaterThan(0);
      // Another handle rebuilds the projection (a repair of an edited table):
      // no event appends, the epoch's seq and event stay, its generation moves.
      rebuild(two);
      const builds = principalStats(one).builds;
      expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([]);
      expect(principalStats(one).builds, "the snapshot is built again, not served").toBe(
        builds + 1,
      );
      expect(principalStats(one).hits).toBe(hits);
      one.close();
      two.close();
    });

    test("with the carry on, a rebuild on another handle is not carried over: the shell read before the repair is dropped (cards GV19 and GV51)", async () => {
      const [one, two] = backend.migratedPair();
      const a = system(one, true, false, "01990000", true);
      await a.plane.write(DANA, item(5, PERSON, PERSON), START);
      // A projection edited by hand on the other handle, before this handle's
      // first build: the build reads the edited rows.
      two.exec(`DELETE FROM items WHERE id = '${itemId(105)}'`);
      expect(ids(await a.plane.read(DANA, { at: START }))).toEqual([]);
      // The repair: no event appends, the epoch's seq and event stay (the
      // epoch's event is the shell's head), its generation moves.
      rebuild(two);
      const carried = principalStats(one).carried;
      expect(ids(await a.plane.read(DANA, { at: START }))).toEqual([itemId(105)]);
      expect(principalStats(one).carried, "nothing is carried across a rebuild").toBe(carried);
      one.close();
      two.close();
    });

    test("under the lock: an event after the key is read again, and an epoch behind the snapshot is never served", async () => {
      const [one, two] = backend.migratedPair();
      const tap = intercepting(one);
      const a = system(tap.db, true, false);
      const b = system(two, false, false, "019a0000");
      await a.plane.write(DANA, item(2, PERSON, PERSON), START);
      await a.plane.write(LEE, item(3, LEES, LEES), START);
      expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([]);
      // An event committed between the key's read and the lock: the other
      // handle appends a grant change (an allowed update, as the plane
      // appends one) the moment the cached snapshot's key has been read.
      const grant = { to: SAMS, class: "semantic" as const, mode: "read" as const, expires: UNTIL };
      tap.arm(() => {
        const held = currentItems(two).find((i) => i.id === itemId(102)) as MemoryItem;
        appendEvent(two, {
          id: "01990000-0000-7000-8000-900000000001",
          ts: START,
          op: "update",
          item_id: held.id,
          actor: DANA.id,
          scope_from: held.scope,
          scope_to: held.scope,
          decision: "allow",
          reason: "a grant added by another handle",
          policy_id: "engram/grant/change",
          item: { ...held, grants: [grant], version: held.version + 1 },
          schema_version: 1,
        });
      });
      const stats = principalStats(a.db);
      const read = await a.plane.read(SAM, { at: START });
      expect(principalStats(a.db).hits).toBe(stats.hits + 1);
      expect(ids(read)).toEqual([itemId(102)]);
      expect(ids(await b.plane.read(SAM, { at: START }))).toEqual([itemId(102)]);

      // A log rewound between the key's read and the lock: the epoch under
      // the lock is behind the snapshot's. The snapshot is refused, the read
      // runs again without it, and one read event is appended.
      expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([itemId(102)]);
      const events = allEvents(one).length;
      const refusedBefore = principalStats(a.db).refused;
      tap.arm(() => {
        one.exec("UPDATE reach_epoch SET seq = -1 WHERE k = 0");
      });
      const again = await a.plane.read(SAM, { at: START });
      expect(principalStats(a.db).refused).toBe(refusedBefore + 1);
      expect(ids(again)).toEqual([itemId(102)]);
      expect(allEvents(one).length).toBe(events + 1);
      one.close();
      two.close();
    });

    test("the map is bounded: the least recently used snapshot goes past its stated size", async () => {
      const s = system(backend.migrated(), true, false);
      await s.plane.write(DANA, item(4, ROLE, PERSON), START);
      const reader = (n: number): Actor => ({
        id: `person:r${n}`,
        level: "person",
        memberships: [ROLE, `person:r${n}`],
        source: "user",
      });
      for (let n = 0; n <= PRINCIPAL_SNAPSHOTS_MAX; n++)
        await s.plane.read(reader(n), { at: START });
      const full = principalStats(s.db);
      expect(full.cached).toBe(PRINCIPAL_SNAPSHOTS_MAX);
      // The first reader's snapshot was the least recently used: rebuilt.
      await s.plane.read(reader(0), { at: START });
      expect(principalStats(s.db).builds).toBe(full.builds + 1);
      // The last one is still held: served.
      await s.plane.read(reader(PRINCIPAL_SNAPSHOTS_MAX), { at: START });
      expect(principalStats(s.db).hits).toBe(full.hits + 1);
      s.db.close();
    }, 120_000);

    test("the row bound: a reach larger than it is never kept, and rows past it evict the least recently used", async () => {
      const s = system(backend.migrated(), true, false);
      setPrincipalBounds(s.db, { rows: 3 });
      for (const n of [5, 6, 7, 8]) await s.plane.write(DANA, item(n, PERSON, PERSON), START);
      await s.plane.write(LEE, item(9, LEES, LEES), START);
      await s.plane.write(LEE, item(10, LEES, LEES), START);
      // Dana reaches four items, more than the bound: resolved every time, never kept.
      await s.plane.read(DANA, { at: START });
      await s.plane.read(DANA, { at: START });
      expect(principalStats(s.db)).toMatchObject({ hits: 0, builds: 2, cached: 0, rows: 0 });
      // Lee's two rows are kept; HR's two more would make four, so Lee's go.
      const hr: Actor = { ...HR, memberships: ["person:hr", LEES] };
      await s.plane.read(LEE, { at: START });
      expect(principalStats(s.db)).toMatchObject({ cached: 1, rows: 2 });
      await s.plane.read(hr, { at: START });
      expect(principalStats(s.db)).toMatchObject({ cached: 1, rows: 2 });
      await s.plane.read(hr, { at: START });
      expect(principalStats(s.db).hits).toBe(1);
      await s.plane.read(LEE, { at: START });
      expect(principalStats(s.db)).toMatchObject({ hits: 1, builds: 5, cached: 1, rows: 2 });
      s.db.close();
    });

    // Review of card GV4: a snapshot holds a granted item whole, its content
    // included, so a snapshot kept past the event that erased the item would
    // keep the erased plaintext in a long-running process's memory.
    const SECRET = "SECRET-PLAINTEXT dana salary";
    const secretItem = () => {
      const it = item(11, PERSON, PERSON, [SAM_GRANT]);
      it.content = SECRET;
      return it;
    };

    test("an offboarding drops every snapshot of its handle: no erased item stays held", async () => {
      const s = system(backend.migrated(), true, false);
      await s.plane.write(DANA, secretItem(), START);
      expect(JSON.stringify(await s.plane.read(SAM, { at: START }))).toContain(SECRET);
      expect(principalStats(s.db)).toMatchObject({ cached: 1, rows: 1 });
      const report = await offboard(s.deps, HR, LEAVE, START);
      expect(report.decision).toBe("allow");
      expect(report.erased.items).toContain(itemId(111));
      expect(principalStats(s.db)).toMatchObject({ cached: 0, rows: 0 });
      // Lee reads five times: only Lee's snapshot is held.
      for (let n = 0; n < 5; n++) await s.plane.read(LEE, { at: START });
      expect(principalStats(s.db)).toMatchObject({
        cached: 1,
        rows: reachRows(s.db, POLICY, LEE).length,
      });
      expect(JSON.stringify(await s.plane.read(SAM, { at: START }))).not.toContain(SECRET);
      s.db.close();
    });

    // Card GV52 (card GV4's final review, point 3): settle's untrusted branch.
    test("an untrusted key (the epoch row deleted, or ahead of the head) drops every snapshot and keeps none until it is trusted again", async () => {
      const s = system(backend.migrated(), true, false);
      await s.plane.write(DANA, item(12, PERSON, PERSON, [SAM_GRANT]), START);
      const want = ids(await s.plane.read(SAM, { at: START }));
      expect(want).toEqual([itemId(112)]);
      expect(principalStats(s.db)).toMatchObject({ cached: 1, rows: 1 });
      for (const tamper of [
        "DELETE FROM reach_epoch",
        "INSERT INTO reach_epoch (k, seq) VALUES (0, 999999)",
      ]) {
        s.db.exec(tamper);
        const before = principalStats(s.db);
        expect(ids(await s.plane.read(SAM, { at: START })), tamper).toEqual(want);
        expect(ids(await s.plane.read(SAM, { at: START })), tamper).toEqual(want);
        // Nothing served, nothing kept: each read resolved afresh.
        expect(principalStats(s.db), tamper).toMatchObject({
          hits: before.hits,
          builds: before.builds + 2,
          cached: 0,
          rows: 0,
        });
      }
      // An event that moves the epoch writes the row again: trusted, kept, served.
      s.db.exec("DELETE FROM reach_epoch");
      await s.plane.write(LEE, item(13, LEES, LEES), START);
      await s.plane.read(SAM, { at: START });
      const kept = principalStats(s.db);
      expect(kept).toMatchObject({ cached: 1, rows: 1 });
      expect(ids(await s.plane.read(SAM, { at: START }))).toEqual(want);
      expect(principalStats(s.db).hits).toBe(kept.hits + 1);
      s.db.close();
    });

    // Card GV52 (card GV4's final review, point 4): a second listener on a
    // handle runs beside the first, never in its place.
    test("every listener a handle registers runs when its reach epoch moves", async () => {
      const s = system(backend.migrated(), true, false);
      await s.plane.write(DANA, item(14, PERSON, PERSON, [SAM_GRANT]), START);
      await s.plane.read(SAM, { at: START });
      expect(principalStats(s.db)).toMatchObject({ cached: 1 });
      let heard = 0;
      onReachMove(s.db, () => {
        heard++;
      });
      await s.plane.write(LEE, item(15, LEES, LEES), START);
      expect(heard).toBe(1);
      // The principal snapshot's own listener still ran.
      expect(principalStats(s.db)).toMatchObject({ cached: 0, rows: 0 });
      s.db.close();
    });

    test("an offboarding on another handle: the next resolve on this one drops every snapshot of an older epoch", async () => {
      const [one, two] = backend.migratedPair();
      const a = system(one, true, false);
      const b = system(two, true, false, "019a0000");
      await a.plane.write(DANA, secretItem(), START);
      await a.plane.read(SAM, { at: START });
      expect(principalStats(one)).toMatchObject({ cached: 1, rows: 1 });
      expect((await offboard(b.deps, HR, LEAVE, START)).decision).toBe("allow");
      // Lee's read on the first handle sees the epoch moved: Sam's snapshot goes.
      await a.plane.read(LEE, { at: START });
      expect(principalStats(one)).toMatchObject({
        cached: 1,
        rows: reachRows(one, POLICY, LEE).length,
      });
      one.close();
      two.close();
    });

    // Card GV50, item 3 (GV4's final review, point 1): a snapshot's epoch is
    // its seq and its event's identity (the chain hash, or the event id on an
    // unchained log), so a log cut back and grown again to the same epoch seq
    // under other events is another epoch: no hit, and the reach read afresh.
    for (const chained of [false, true])
      test(`a log cut back and regrown to the same epoch seq under other events is never served (${chained ? "chained" : "unchained"})`, async () => {
        const [one, two] = backend.migratedPair();
        const a = system(one, true, false);
        const b = system(two, true, false, "019b0000");
        if (chained) {
          keepChain(one, seededKeeper(50));
          keepChain(two, seededKeeper(50));
        }
        await a.plane.write(DANA, item(20, ROLE, PERSON), START);
        const cut = reachEpoch(one) + 1;
        // Dana grants Sam her item: the epoch is this write's seq.
        await a.plane.write(DANA, item(21, PERSON, PERSON, [SAM_GRANT]), START);
        const epoch = reachEpoch(one);
        expect(epoch).toBe(cut);
        expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([itemId(121)]);
        expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([itemId(121)]);
        const before = principalStats(one);
        expect(before.hits).toBeGreaterThan(0);
        // The other handle cuts the log back to before the grant and grows it
        // again to the same epoch seq under another write, granting no one.
        cutBack(two, cut);
        if (chained) {
          two.exec(`DELETE FROM chain WHERE seq >= ${cut}`);
          two.exec(`DELETE FROM chain_salts WHERE seq >= ${cut}`);
        }
        rebuild(two);
        await b.plane.write(DANA, item(22, PERSON, PERSON), START);
        expect(reachEpoch(two)).toBe(epoch);
        // Reads on the other handle raise the head past the one the snapshot was built at.
        await b.plane.read(DANA, { at: START });
        await b.plane.read(DANA, { at: START });
        const read = await a.plane.read(SAM, { at: START });
        expect(ids(read)).toEqual([]);
        const after = principalStats(one);
        expect(after.hits).toBe(before.hits);
        expect(after.builds).toBe(before.builds + 1);
        // The reach equals the uncached reach, read on a handle without snapshots.
        setPrincipalSnapshots(two, false);
        expect(ids(await b.plane.read(SAM, { at: START }))).toEqual(ids(read));
        one.close();
        two.close();
      });

    test("the same cut between the key's read and the lock: refused under the lock, read afresh", async () => {
      const [one, two] = backend.migratedPair();
      const tap = intercepting(one);
      const a = system(tap.db, true, false);
      system(two, true, false, "019d0000");
      await a.plane.write(DANA, item(23, ROLE, PERSON), START);
      const cut = reachEpoch(one) + 1;
      await a.plane.write(DANA, item(24, PERSON, PERSON, [SAM_GRANT]), START);
      expect(ids(await a.plane.read(SAM, { at: START }))).toEqual([itemId(124)]);
      const refused = principalStats(a.db).refused;
      const hits = principalStats(a.db).hits;
      const events = allEvents(one).length;
      // The cut and the regrowth land after the key is read (so the snapshot
      // is served) and before the lock: under the lock another event stands
      // at the epoch's seq, and the head is where it was.
      tap.arm(() => {
        cutBack(two, cut);
        rebuild(two);
        const held = currentItems(two).find((i) => i.id === itemId(123)) as MemoryItem;
        const update = (n: number, decision: "allow" | "deny") => ({
          id: `01990000-0000-7000-8000-9000000000${n}`,
          ts: START,
          op: "update" as const,
          item_id: held.id,
          actor: DANA.id,
          scope_from: held.scope,
          scope_to: held.scope,
          decision,
          reason: "another event at the epoch's seq",
          policy_id: "engram/grant/change",
          item: { ...held, version: held.version + 1 },
          schema_version: 1 as const,
        });
        appendEvent(two, update(50, "allow"));
        // A denied event moves no epoch; it brings the head back to where it was.
        appendEvent(two, update(51, "deny"));
      });
      const again = await a.plane.read(SAM, { at: START });
      expect(principalStats(a.db).hits).toBe(hits + 1);
      expect(principalStats(a.db).refused).toBe(refused + 1);
      expect(ids(again)).toEqual([]);
      expect(allEvents(one).length).toBe(events + 1);
      one.close();
      two.close();
    });

    // Card GV50, item 3 (GV4's final review, point 3): settle's untrusted-key
    // branch. An epoch row missing from a log that holds events, or ahead of
    // its head, is not trusted: every snapshot the handle holds is dropped and
    // nothing is kept until the key can be trusted again.
    for (const how of ["missing", "ahead"] as const)
      test(`an untrusted reach key (its row ${how}) drops every snapshot and keeps none`, async () => {
        const s = system(backend.migrated(), true, false);
        await s.plane.write(DANA, item(25, PERSON, PERSON), START);
        await s.plane.read(DANA, { at: START });
        await s.plane.read(LEE, { at: START });
        expect(principalStats(s.db).cached).toBe(2);
        const kept = reachEpoch(s.db);
        s.db.exec(
          how === "missing"
            ? "DELETE FROM reach_epoch"
            : "UPDATE reach_epoch SET seq = 1000000 WHERE k = 0",
        );
        const builds = principalStats(s.db).builds;
        const read = await s.plane.read(DANA, { at: START });
        expect(ids(read)).toEqual([itemId(125)]);
        expect(principalStats(s.db)).toMatchObject({ cached: 0, rows: 0, builds: builds + 1 });
        await s.plane.read(LEE, { at: START });
        expect(principalStats(s.db)).toMatchObject({ cached: 0, builds: builds + 2 });
        // rebuild() recomputes the row from the events: trusted again, kept again.
        rebuild(s.db);
        expect(reachEpoch(s.db)).toBe(kept);
        await s.plane.read(DANA, { at: START });
        expect(principalStats(s.db).cached).toBe(1);
        s.db.close();
      });
  });
});
