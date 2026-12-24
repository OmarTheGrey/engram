// Card GV49 (the re-review of card GV3, point 3): a read's snapshot of its
// reach reads the log's last seq before and after the reach (items.ts,
// IndexedReach). When a second connection commits in between, the reach is
// read again; when it commits in between on both tries, the reach is read
// under the log's lock. No test made a second connection commit there. Here
// one does, once and then on every look, and the read still returns what
// every write committed before its lock left the projection holding.
//
// After card GV4 a read resolves its reach through the principal snapshot
// (plane/principal.ts resolvePrincipal), which takes the two looks itself,
// on the reach key (REACH_KEY_SQL), and hands the rows to items.ts; with the
// snapshot off (setPrincipalSnapshots) IndexedReach reads the reach as
// before. Both paths are driven here, each on the statement it looks with.
// Card GV51: on a handle with a read snapshot (Db.snapshot), the read after
// both tries is made on it instead of under the lock.
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import type { Db, Statement } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { appendEvent } from "../../../src/events.ts";
import { REACH_KEY_SQL, setPrincipalSnapshots } from "../../../src/plane/principal.ts";
import { createPlane } from "../../../src/plane.ts";
import { loadPreset } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";

const AT = "2026-11-02T09:00:00Z";
const TEAM = "team:t0";
const uuid = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const READER: Actor = {
  id: "person:p1",
  level: "person",
  memberships: ["person:p1", TEAM],
  source: "user",
};
const LAST_SEQ = "SELECT coalesce(max(seq), -1) AS seq FROM events";

function item(n: number): MemoryItem {
  return {
    id: uuid(n),
    class: "semantic",
    scope: TEAM,
    owner: READER.id,
    content: `note ${n} about the launch`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: READER.id },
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

let next = 0;
/** One write committed by `other`, as another process sharing the log commits it. */
function commitOn(other: Db, n: number): void {
  other.transaction(() =>
    appendEvent(other, {
      id: uuid(2_000_000 + next++),
      ts: "2026-11-01T09:00:00Z",
      op: "write",
      item_id: uuid(n),
      actor: READER.id,
      scope_from: null,
      scope_to: TEAM,
      decision: "allow",
      reason: "written by another connection",
      policy_id: "test/write",
      item: item(n),
      schema_version: 1,
    }),
  );
}

/**
 * `db` with a hook on its reads of `look` (the log's last seq, or the reach
 * key): after the first `times` such reads made outside a transaction,
 * `other` commits one write.
 */
function committingBetween(db: Db, other: Db, times: number, look: string, snapshot = false) {
  let seen = 0;
  let inTransaction = 0;
  let snapshots = 0;
  const written: string[] = [];
  const inner = db as Required<Pick<Db, "snapshot">> & Db;
  const wrapped: Db = {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    close: () => db.close(),
    transaction: (fn) => {
      inTransaction++;
      try {
        return db.transaction(fn);
      } finally {
        inTransaction--;
      }
    },
    // Card GV51: with the backend's read snapshot forwarded, counted; no
    // commit is made from inside one (it would not be seen there anyway).
    ...(snapshot
      ? {
          snapshot: <T>(fn: () => T): T => {
            snapshots++;
            inTransaction++;
            try {
              return inner.snapshot(fn);
            } finally {
              inTransaction--;
            }
          },
        }
      : {}),
    prepare(sql): Statement {
      const s = db.prepare(sql);
      if (sql !== look) return s;
      return {
        run: (...p) => s.run(...p),
        all: (...p) => s.all(...p),
        get: (...p) => {
          const row = s.get(...p);
          if (inTransaction === 0 && seen < times) {
            seen++;
            const n = 100 + seen;
            commitOn(other, n);
            written.push(uuid(n));
          }
          return row;
        },
      };
    },
  };
  return { db: wrapped, written, looks: () => seen, snapshots: () => snapshots };
}

// The principal snapshot's two tries share their middle look (the first
// try's after is the second's before), so both tries take three looks in
// all; IndexedReach takes two per try, four in all.
const PATHS = [
  { path: "the principal snapshot", look: REACH_KEY_SQL, snapshots: true, every: 3 },
  { path: "IndexedReach, the snapshot off", look: LAST_SEQ, snapshots: false, every: 4 },
] as const;

forEachBackend((backend: Backend) => {
  for (const { path, look, snapshots, every } of PATHS)
    for (const [label, times] of [
      ["once, between the first try's two looks: the reach is read again", 1],
      ["on every look of both tries: the reach is read under the lock", every],
    ] as const) {
      test(`${path}: a second connection commits ${label}`, async () => {
        const [mine, other] = backend.pair();
        migrate(mine);
        migrate(other);
        let n = 0;
        const plain = createPlane({
          db: mine,
          adapter: createFakeAdapter({ search: false }),
          policy: loadPreset("medium"),
          newId: () => uuid(5_000_000 + ++n),
        });
        for (let i = 0; i < 3; i++) await plain.write(READER, item(i), "2026-11-01T08:00:00Z");
        const hooked = committingBetween(mine, other, times, look);
        const plane = createPlane({
          db: hooked.db,
          adapter: createFakeAdapter({ search: false }),
          policy: loadPreset("medium"),
          newId: () => uuid(6_000_000 + ++n),
        });
        setPrincipalSnapshots(hooked.db, snapshots);
        const r = await plane.read(READER, { text: "launch", at: AT });
        expect(hooked.written).toHaveLength(times);
        // Every write committed before the read's lock is read, its own three
        // and the other connection's, each once.
        const ids = r.items.map((i) => i.id).sort();
        expect(ids).toEqual([uuid(0), uuid(1), uuid(2), ...hooked.written].sort());
        expect(r.event.reason).toMatch(
          new RegExp(`^returned ${3 + times} of ${3 + times} candidates`),
        );
        // The log agrees with a read made after the fact.
        const again = await plain.read(READER, { text: "launch", at: AT });
        expect(again.items.map((i) => i.id).sort()).toEqual(ids);
        mine.close();
        other.close();
      });
    }

  // Card GV51 (card GV6's finding on the lock's fallbacks): where the handle
  // has a read snapshot, the read after both tries is made on it, waiting for
  // no writer, and the read is the same.
  for (const { path, look, snapshots, every } of PATHS)
    test(`${path}: after both tries the reach is read on the handle's read snapshot`, async () => {
      const [mine, other] = backend.pair();
      migrate(mine);
      migrate(other);
      let n = 0;
      const plain = createPlane({
        db: mine,
        adapter: createFakeAdapter({ search: false }),
        policy: loadPreset("medium"),
        newId: () => uuid(7_000_000 + ++n),
      });
      for (let i = 0; i < 3; i++) await plain.write(READER, item(i), "2026-11-01T08:00:00Z");
      const hooked = committingBetween(mine, other, every, look, true);
      const plane = createPlane({
        db: hooked.db,
        adapter: createFakeAdapter({ search: false }),
        policy: loadPreset("medium"),
        newId: () => uuid(8_000_000 + ++n),
      });
      setPrincipalSnapshots(hooked.db, snapshots);
      const r = await plane.read(READER, { text: "launch", at: AT });
      expect(hooked.written).toHaveLength(every);
      expect(hooked.snapshots()).toBe(1);
      const ids = r.items.map((i) => i.id).sort();
      expect(ids).toEqual([uuid(0), uuid(1), uuid(2), ...hooked.written].sort());
      const again = await plain.read(READER, { text: "launch", at: AT });
      expect(again.items.map((i) => i.id).sort()).toEqual(ids);
      mine.close();
      other.close();
    });
});
