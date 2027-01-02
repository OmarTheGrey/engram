// Acceptance for card E1.3 (layer 3, replay): the item set rebuilt from the
// event log alone at any seq equals the live projection observed right after
// that event was appended, on a fixture workload and on seeded random ones.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import {
  appendEvent,
  currentItems,
  type EventInput,
  lastSeq as headSeq,
} from "../../src/events.ts";
import { itemByStoreRef } from "../../src/items.ts";
import { itemsAt } from "../../src/replay.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { forEachBackend, logEmptier } from "../db/backends.ts";
import { arbEventInput, arbId, STORE_REFS, seedFor } from "../generators.ts";

const id = (n: number) => `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`;

function item(n: number, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: id(n),
    class: "episodic",
    scope: "person:omar",
    owner: "person:omar",
    content: `observation ${n}`,
    provenance: {
      kind: "tool",
      ref: "tool/3",
      hash: `sha256:${"ef".repeat(32)}`,
      actor: "agent:pi",
    },
    confidence: 0.8,
    valid_from: "2026-10-25T09:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: { adapter: "fake", key: id(n) },
    schema_version: 1,
    ...over,
  } as MemoryItem;
}

const base = (n: number) => ({
  id: id(100 + n),
  ts: `2026-10-25T09:${String(n).padStart(2, "0")}:00Z`,
  actor: "agent:pi",
  reason: "fixture",
  schema_version: 1 as const,
});

/**
 * A workload touching every op the projection reacts to: writes, a denied
 * write, an update to a new version with lineage, a promotion, a retirement,
 * a denied eviction, a retirement of an unknown item, and events that change
 * nothing (read, lint, gate, bypass_blocked).
 */
const WORKLOAD: EventInput[] = [
  {
    ...base(0),
    op: "write",
    item_id: id(1),
    scope_from: null,
    scope_to: "person:omar",
    decision: "allow",
    policy_id: "p/write",
    item: item(1),
  },
  {
    ...base(1),
    op: "write",
    item_id: id(2),
    scope_from: null,
    scope_to: "person:omar",
    decision: "allow",
    policy_id: "p/write",
    item: item(2),
  },
  {
    ...base(2),
    op: "write",
    item_id: id(3),
    scope_from: null,
    scope_to: "org",
    decision: "deny",
    policy_id: "p/write",
    item: null,
  },
  {
    ...base(3),
    op: "read",
    item_id: null,
    scope_from: "person:omar",
    scope_to: null,
    decision: "allow",
    policy_id: "p/read",
  },
  {
    ...base(4),
    op: "update",
    item_id: id(4),
    scope_from: null,
    scope_to: "person:omar",
    decision: "allow",
    policy_id: "p/write",
    item: item(4, { version: 2, lineage: [id(1)], content: "observation 1, corrected" }),
  },
  {
    ...base(5),
    op: "retire",
    item_id: id(1),
    scope_from: "person:omar",
    scope_to: null,
    decision: "allow",
    policy_id: "p/retire",
  },
  {
    ...base(6),
    op: "promote",
    item_id: id(2),
    scope_from: "person:omar",
    scope_to: "team:platform",
    decision: "allow",
    policy_id: "p/promote",
    item: item(2, { class: "semantic", scope: "team:platform" }),
  },
  {
    ...base(7),
    op: "evict",
    item_id: id(4),
    scope_from: "person:omar",
    scope_to: null,
    decision: "deny",
    policy_id: "p/retention",
  },
  {
    ...base(8),
    op: "lint",
    item_id: id(4),
    scope_from: "person:omar",
    scope_to: null,
    decision: "allow",
    policy_id: "p/lint",
  },
  {
    ...base(9),
    op: "retire",
    item_id: id(9),
    scope_from: "person:omar",
    scope_to: null,
    decision: "allow",
    policy_id: "p/retire",
  },
  {
    ...base(10),
    op: "gate",
    item_id: id(4),
    scope_from: "person:omar",
    scope_to: "org",
    decision: "ask",
    policy_id: "p/gate",
  },
  {
    ...base(11),
    op: "bypass_blocked",
    item_id: null,
    scope_from: null,
    scope_to: null,
    decision: "deny",
    policy_id: "p/bypass",
  },
  {
    ...base(12),
    op: "evict",
    item_id: id(4),
    scope_from: "person:omar",
    scope_to: null,
    decision: "allow",
    policy_id: "p/retention",
  },
];

/** Appends each event and returns the live projection observed after each one, by seq. */
function appendObserving(db: Db, events: EventInput[]): MemoryItem[][] {
  return events.map((e) => {
    appendEvent(db, e);
    return currentItems(db);
  });
}

forEachBackend((backend) => {
  describe("itemsAt", () => {
    test("the fixture workload: rebuilt set equals live set at every seq", () => {
      const db = backend.migrated();
      try {
        migrate(db);
        const live = appendObserving(db, WORKLOAD);
        expect(itemsAt(db, -1)).toEqual([]);
        live.forEach((set, seq) => {
          expect(itemsAt(db, seq), `seq ${seq}`).toEqual(set);
        });
        // The fixture exercises every change: the final set differs from every earlier one.
        expect(new Set(live.map((s) => JSON.stringify(s))).size).toBeGreaterThan(5);
      } finally {
        db.close();
      }
    });

    test("the fixture workload matches a hand-written oracle where the projection rule decides", () => {
      // Replay and the projection share applyEvent, so their equality cannot
      // catch a wrong rule (review finding R2-1). These states are written by hand.
      const db = backend.migrated();
      try {
        migrate(db);
        appendObserving(db, WORKLOAD);
        const promoted = item(2, { class: "semantic", scope: "team:platform" });
        const corrected = item(4, {
          version: 2,
          lineage: [id(1)],
          content: "observation 1, corrected",
        });
        // seq 2: the denied write of item 3 adds nothing.
        expect(itemsAt(db, 2)).toEqual([item(1), item(2)]);
        // seq 5: the allowed retirement of item 1 keeps it, retired.
        expect(itemsAt(db, 5)).toEqual([{ ...item(1), status: "retired" }, item(2), corrected]);
        // seq 7: the denied eviction leaves item 4 active.
        expect(itemsAt(db, 7)).toEqual([{ ...item(1), status: "retired" }, promoted, corrected]);
        // seq 9: retiring the unknown item 9 creates nothing; seq 10 (ask gate) changes nothing.
        expect(itemsAt(db, 10)).toEqual(itemsAt(db, 7));
        // seq 12: the allowed eviction retires item 4.
        expect(itemsAt(db, 12)).toEqual([
          { ...item(1), status: "retired" },
          promoted,
          { ...corrected, status: "retired" },
        ]);
      } finally {
        db.close();
      }
    });

    test("rebuilds from the event log alone, without the item projection", () => {
      const db = backend.migrated();
      try {
        migrate(db);
        const live = appendObserving(db, WORKLOAD);
        db.exec("DELETE FROM items");
        live.forEach((set, seq) => {
          expect(itemsAt(db, seq), `seq ${seq}`).toEqual(set);
        });
      } finally {
        db.close();
      }
    });

    test("a seq past the end of the log is the current set", () => {
      const db = backend.migrated();
      try {
        migrate(db);
        const live = appendObserving(db, WORKLOAD);
        expect(itemsAt(db, WORKLOAD.length + 10)).toEqual(live.at(-1));
      } finally {
        db.close();
      }
    });

    const NAME =
      "rebuilt-at-seq equals the incremental state after each append, for any event sequence";
    test(NAME, () => {
      const sequences = fc
        .uniqueArray(arbId, { minLength: 1, maxLength: 4 })
        .chain((ids) => fc.array(arbEventInput(ids), { maxLength: 25 }));
      // One database, migrated once and emptied before each run (card FLAKE).
      const db = backend.migrated();
      try {
        migrate(db);
        const empty = logEmptier(db);
        fc.assert(
          fc.property(sequences, (events) => {
            empty();
            expect([headSeq(db), currentItems(db)]).toEqual([-1, []]);
            const live = appendObserving(
              db,
              events.map((e, i) => ({
                ...e,
                id: `${e.id.slice(0, 24)}${String(i).padStart(12, "0")}`,
              })),
            );
            live.forEach((set, seq) => {
              expect(itemsAt(db, seq), `seq ${seq}`).toEqual(set);
            });
          }),
          { numRuns: backend.runs(300), seed: seedFor(NAME) },
        );
      } finally {
        db.close();
      }
    });

    const REF_NAME =
      "itemByStoreRef returns the newest active version of each shared ref, for any event sequence";
    test(REF_NAME, () => {
      // Each produced item names some of the ids before its own in the pool as
      // the versions it supersedes (acyclic, so the newest version is defined;
      // the cycle fallback has its own unit test), and seq and lineage then
      // often disagree on which holder is latest. Every produced item is stored,
      // under one of the pooled refs, and events producing an item are drawn
      // three times as often, so that refs are shared often.
      const sequences = fc.uniqueArray(arbId, { minLength: 2, maxLength: 4 }).chain((ids) =>
        fc.array(
          fc
            .tuple(
              fc.oneof(
                { arbitrary: arbEventInput(ids), weight: 1 },
                { arbitrary: arbEventInput(ids).filter((e) => e.item != null), weight: 3 },
              ),
              fc.subarray(ids),
              fc.constantFrom(...STORE_REFS),
            )
            .map(([e, picked, ref]) => {
              if (!e.item) return e;
              const older = picked.filter((o) => ids.indexOf(o) < ids.indexOf(e.item_id ?? ""));
              return { ...e, item: { ...e.item, lineage: older, store_ref: { ...ref } } };
            }),
          { minLength: 1, maxLength: 25 },
        ),
      );
      let shared = 0;
      let lineageDecided = 0;
      // One database, migrated once and emptied before each run (card FLAKE).
      const db = backend.migrated();
      try {
        migrate(db);
        const empty = logEmptier(db);
        fc.assert(
          fc.property(sequences, (events) => {
            empty();
            expect([headSeq(db), currentItems(db)]).toEqual([-1, []]);
            // The oracle, written from decision D1 and its round 2 refinement
            // without the projection: an item's seq is that of the last allowed
            // event that changed it; a holder is superseded when an active
            // holder's lineage, followed through every projected item, names it.
            const lastSeq = new Map<string, number>();
            events.forEach((e, seq) => {
              appendEvent(db, { ...e, id: `${e.id.slice(0, 24)}${String(seq).padStart(12, "0")}` });
              if (e.decision === "allow" && e.item_id) {
                const changes = ["write", "update", "promote"].includes(e.op) && e.item;
                const retires = ["retire", "evict"].includes(e.op) && lastSeq.has(e.item_id);
                if (changes || retires) lastSeq.set(e.item_id, seq);
              }
              const now = itemsAt(db, seq);
              const byId = new Map(now.map((i) => [i.id, i]));
              const ancestors = (start: MemoryItem) => {
                const seen = new Set<string>([start.id]);
                const out = new Set<string>();
                const queue = [...start.lineage];
                while (queue.length > 0) {
                  const next = queue.shift() as string;
                  if (seen.has(next)) continue;
                  seen.add(next);
                  out.add(next);
                  queue.push(...(byId.get(next)?.lineage ?? []));
                }
                return out;
              };
              for (const ref of STORE_REFS) {
                const holders = now
                  .filter(
                    (i) => i.store_ref?.adapter === ref.adapter && i.store_ref.key === ref.key,
                  )
                  .sort((a, b) => (lastSeq.get(b.id) ?? -1) - (lastSeq.get(a.id) ?? -1));
                if (holders.length > 1) shared++;
                const active = holders.filter((i) => i.status !== "retired");
                const superseded = new Set(active.flatMap((i) => [...ancestors(i)]));
                const newest = active.filter((i) => !superseded.has(i.id));
                const expected = newest[0] ?? active[0] ?? holders[0];
                if (expected !== undefined && expected !== (active[0] ?? holders[0]))
                  lineageDecided++;
                expect(itemByStoreRef(db, ref), `seq ${seq} ref ${ref.adapter}/${ref.key}`).toEqual(
                  expected,
                );
              }
            });
          }),
          { numRuns: backend.runs(200), seed: seedFor(REF_NAME) },
        );
      } finally {
        db.close();
      }
      // The generator must actually put several items under one ref, and
      // lineage must overrule seq often enough to test the refinement: in more
      // than one run in ten (20 of SQLite's 200; Postgres runs fewer).
      expect(shared).toBeGreaterThan(backend.runs(200) / 10);
      expect(lineageDecided).toBeGreaterThan(backend.runs(200) / 10);
    });
  });
});
