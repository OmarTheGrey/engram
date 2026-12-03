// Card E8.10 (layer 3, replay): snapshotsAt folds the log once for several
// points, and each seq point's items equal itemsAt at that seq (card E1.3). A
// time point is the log's longest prefix whose events all carry a ts at or
// before it, so an event appended later with an earlier ts is not folded in.
import { describe, expect, test } from "vitest";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { appendEvent, ERASURE_ID, type EventInput } from "../../src/events.ts";
import { itemsAt, snapshotsAt } from "../../src/replay.ts";
import type { MemoryItem } from "../../src/schema.ts";

const id = (n: number) => `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const item = (n: number, over: Partial<MemoryItem> = {}): MemoryItem =>
  ({
    id: id(n),
    class: "semantic",
    scope: "team:platform",
    owner: "person:omar",
    content: `note ${n}`,
    provenance: { kind: "user", ref: "r", hash: `sha256:${"0".repeat(64)}`, actor: "person:omar" },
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
    ...over,
  }) as MemoryItem;

let k = 0;
const event = (ts: string, over: Partial<EventInput>): EventInput =>
  ({
    id: id(500 + ++k),
    ts,
    op: "write",
    item_id: null,
    actor: "person:omar",
    scope_from: null,
    scope_to: "team:platform",
    decision: "allow",
    reason: "fixture",
    policy_id: "p/write",
    schema_version: 1,
    ...over,
  }) as EventInput;

/** Writes 1 and 2, a backdated rewrite of 1, a retire of 2, a write of 3, an erasure of 3. */
function logged() {
  const db = openSqlite(":memory:");
  migrate(db);
  const events = [
    event("2026-10-25T09:00:00Z", { item_id: id(1), item: item(1) }),
    event("2026-10-25T09:10:00Z", { item_id: id(2), item: item(2) }),
    // Appended after 09:10 with a clock that read 09:05.
    event("2026-10-25T09:05:00Z", { item_id: id(1), item: item(1, { version: 2, content: "v2" }) }),
    event("2026-10-25T09:20:00Z", {
      op: "retire",
      item_id: id(2),
      scope_from: "team:platform",
      scope_to: null,
    }),
    event("2026-10-25T09:30:00Z", { item_id: id(3), item: item(3) }),
    event("2026-10-25T09:40:00Z", {
      op: "retire",
      item_id: id(3),
      scope_from: "team:platform",
      scope_to: null,
      policy_id: ERASURE_ID,
    }),
  ];
  for (const e of events) appendEvent(db, e);
  return db;
}

const ids = (items: ReadonlyMap<string, MemoryItem>) => [...items.keys()].sort();

describe("snapshotsAt (card E8.10)", () => {
  test("each seq point equals itemsAt at that seq, from one call", () => {
    const db = logged();
    const seqs = [-1, 0, 1, 2, 3, 4, 5, 9];
    const snaps = snapshotsAt(
      db,
      seqs.map((seq) => ({ seq })),
    );
    snaps.forEach((s, i) => {
      const seq = seqs[i] as number;
      expect(
        [...s.items.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
        `seq ${seq}`,
      ).toEqual(itemsAt(db, seq));
      expect(s.seq).toBe(Math.min(seq, 5));
    });
    expect(snaps[0]).toMatchObject({ seq: -1, head: null });
  });

  test("a time point folds the longest prefix whose events are all at or before it", () => {
    const db = logged();
    const [before, at0907, at0910, at0915] = snapshotsAt(db, [
      { at: "2026-10-25T08:00:00Z" },
      { at: "2026-10-25T09:07:00Z" },
      { at: "2026-10-25T09:10:00Z" },
      { at: "2026-10-25T09:15:00Z" },
    ]);
    expect(before).toMatchObject({ seq: -1, head: null });
    // 09:07: the 09:10 write comes first, so the backdated 09:05 rewrite is not folded.
    expect(at0907).toMatchObject({ seq: 0, head: "2026-10-25T09:00:00Z" });
    expect(at0907?.items.get(id(1))?.version).toBe(1);
    // 09:10: both writes and the rewrite, which does not move the head back.
    expect(at0910).toMatchObject({ seq: 2, head: "2026-10-25T09:10:00Z" });
    expect(at0910?.items.get(id(1))?.version).toBe(2);
    expect(at0915?.seq).toBe(2);
  });

  test("an erasure removes the item and records its id; points in any order", () => {
    const db = logged();
    const [end, mid] = snapshotsAt(db, [{ at: "2026-10-26T00:00:00Z" }, { seq: 4 }]);
    expect(ids(mid?.items ?? new Map())).toEqual([id(1), id(2), id(3)]);
    expect(mid?.erased.size).toBe(0);
    expect(ids(end?.items ?? new Map())).toEqual([id(1), id(2)]);
    expect([...(end?.erased ?? [])]).toEqual([id(3)]);
    expect(end?.items.get(id(2))?.status).toBe("retired");
  });
});
