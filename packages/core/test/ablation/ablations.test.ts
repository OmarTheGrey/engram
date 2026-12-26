// Card PC17 (the pre-registration's E9, table T11): the ablations' arms and
// the filter-after-rank build, before any of them is measured.
//
// 1. The filter-after-rank build (filter-after-rank.ts) leaves a hidden
//    item's slot empty, where the guard fills it; and its work grows with the
//    items hidden from the asker, where the guard's does not. Work is counted
//    (rows read, items ranked), never timed.
// 2. The build has not drifted from the guard it varies: over random logs run
//    through both, it returns exactly what the guard would admit among the
//    first k of the ranking over the whole log, in the guard's order and with
//    the guard's explanations; with nothing hidden the two answer alike, byte
//    for byte, the read event's reason included.
// 3. Each arm turns its own mechanism off, shown by what it does (commits,
//    snapshots, rows, admissions, cuts), and the four that may not change an
//    answer (index, snapshot, batch, a deadline not reached) change none.
//
// On SQLite and embedded Postgres. packages/bench/test/ablation-unreachable.test.ts
// holds that no shipped build can reach any of this.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { countingDb } from "../../bench/count.ts";
import { type Db, forwardSnapshot } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { allEvents, appendEvent } from "../../src/events.ts";
import type { GuardQuery, GuardResult } from "../../src/plane/guard.ts";
import type { Actor, PlaneDeps } from "../../src/plane.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { type Backend, forEachBackend, logEmptier } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import { item, testPolicy } from "../unit/plane/helpers.ts";
import { ARMS, type ArmId, armOf, armVariant, type OpenArm, openArm } from "./arms.ts";
import type { AfterRankResult } from "./filter-after-rank.ts";

const WRITTEN = "2026-10-20T00:00:00Z";
const AT = "2026-10-25T12:00:00Z";
const READER: Actor = {
  id: "person:rita",
  level: "person",
  memberships: ["person:rita", "team:a"],
  source: "user",
};
const OWNER = "person:omar";
const CLEARED: Policy = testPolicy({
  sensitivity: {
    categories: ["general", "pay"],
    clearance: [{ reader: "person", reach: { general: "normal" } }],
  },
});
const BATCH = { max_wait_ms: 1, max_size: 4 };
const eventId = (n: number) => `01930000-0000-7000-8000-${String(n).padStart(12, "0")}`;

/** Appends each item as an allowed write, in one transaction, the store left out: every arm fetches from the plane's index. */
function plant(db: Db, items: readonly MemoryItem[]): void {
  migrate(db);
  db.transaction(() => {
    items.forEach((it, n) => {
      appendEvent(db, {
        id: eventId(n),
        ts: WRITTEN,
        op: "write",
        item_id: it.id,
        actor: it.owner,
        scope_from: null,
        scope_to: it.scope,
        decision: "allow",
        reason: "planted",
        policy_id: "test/write/team",
        item: it,
        schema_version: it.schema_version,
      });
    });
  });
}

interface Opened extends OpenArm {
  raw: Db;
  counts: ReturnType<typeof countingDb>;
  snapshots: () => number;
}

/** The events the arms append, each its own id: two arms may share a log. */
let appended = 500_000;

/**
 * An arm over a fresh log holding `items`, or over `over.log`, another arm's
 * (a read event changes no later answer; one log costs Postgres one schema),
 * its statements and snapshots counted below it.
 */
function open(
  backend: Backend,
  id: ArmId,
  items: readonly MemoryItem[],
  over: { timer?: () => number; deadline_ms?: number; log?: Db } = {},
): Opened {
  const raw = over.log ?? backend.open();
  if (over.log === undefined) plant(raw, items);
  const counts = countingDb(raw);
  const forwarded = forwardSnapshot(raw);
  let snapshots = 0;
  const counted: Db = {
    ...counts.db,
    snapshot: (fn) => {
      snapshots++;
      return (forwarded.snapshot as NonNullable<Db["snapshot"]>)(fn);
    },
  };
  const deps: PlaneDeps = {
    db: counted,
    adapter: createFakeAdapter({ search: false }),
    policy: CLEARED,
    newId: () => eventId(++appended),
    timer: over.timer ?? (() => 0),
  };
  const variant = armVariant(id, {
    policy: CLEARED,
    batch: BATCH,
    deadline_ms: over.deadline_ms ?? 50,
  });
  return { ...openArm(deps, variant), raw, counts, snapshots: () => snapshots };
}

const ask = (question: string, k = 3): GuardQuery => ({ question, k, at: AT });
/** What a test changes of an item: its content a sentence, its class the default. */
type Over = Partial<
  Pick<MemoryItem, "scope" | "sensitivity" | "category" | "valid_to" | "schema_version">
> & { content?: string };
const visible = (n: number, over: Over = {}) =>
  item(n, { scope: "team:a", owner: OWNER, content: `freeze note ${n}`, ...over });
/** Hidden from the reader, and ranked first: it holds both words of the question. */
const hidden = (n: number, over: Over = {}) =>
  item(n, { scope: "team:z", owner: OWNER, content: `release freeze note ${n}`, ...over });
const ids = (r: GuardResult) => r.items.map((i) => i.id);
const answer = (r: GuardResult) => ({
  items: r.items,
  explanations: r.explanations,
  filtered: r.filtered,
  complete: r.complete,
  cut: r.cut,
  reason: r.event?.reason,
});

test("the arms are E9's six mechanisms, each off once, against a full system whose other mechanisms it lists as on", () => {
  const off = ARMS.filter((a) => a.off !== null);
  expect(off.map((a) => a.off).sort()).toEqual([
    "batched-commit",
    "deadline",
    "filter-before-rank",
    "index",
    "sensitivity",
    "snapshot",
  ]);
  for (const a of ARMS) {
    if (a.off === null) {
      expect(a.against).toBeNull();
      continue;
    }
    const reference = armOf(a.against as ArmId);
    expect(reference.off, `${a.id} is read against a full system`).toBeNull();
    expect(reference.on, a.id).toContain(a.off);
    expect(a.on, a.id).toEqual(reference.on.filter((m) => m !== a.off));
  }
});

forEachBackend((backend) => {
  describe("the filter-after-rank build", () => {
    test("a hidden item's slot is empty; the guard fills it", async () => {
      const items = [hidden(1), visible(2), visible(3), visible(4)];
      const after = open(backend, "filter-after-rank", items);
      const real = open(backend, "full-deadline", items);
      const a = (await after.guard(READER, ask("release freeze"))) as AfterRankResult;
      const r = await real.guard(READER, ask("release freeze"));
      expect(ids(r)).toHaveLength(3);
      expect(a.slots).toHaveLength(3);
      expect(a.slots[0]).toBeNull();
      expect(a.empty).toEqual({ hidden: 1, not_live: 0 });
      expect(ids(a)).toEqual(ids(r).slice(0, 2));
      // What it returns is still filtered: the build gives away the slot, never the item.
      expect(ids(a)).not.toContain(items[0]?.id);
    });

    test("an item above the asker's clearance, and one no longer valid, empty a slot too", async () => {
      const items = [
        hidden(1, { scope: "team:a", sensitivity: "private", category: "pay", schema_version: 2 }),
        hidden(2, { scope: "team:a", valid_to: "2026-10-22T00:00:00Z" }),
        visible(3),
      ];
      const a = (await open(backend, "filter-after-rank", items).guard(
        READER,
        ask("release freeze"),
      )) as AfterRankResult;
      expect(a.empty).toEqual({ hidden: 1, not_live: 1 });
      expect(ids(a)).toEqual([items[2]?.id]);
    });

    test("its work grows with the hidden items; the guard's does not", async () => {
      const own = [visible(1), visible(2), visible(3), visible(4)];
      const work = async (id: ArmId, more: number) => {
        const arm = open(backend, id, [
          ...own,
          ...Array.from({ length: more }, (_, n) => hidden(100 + n)),
        ]);
        await arm.guard(READER, ask("release freeze"));
        arm.counts.reset();
        const r = await arm.guard(READER, ask("release freeze"));
        return { rows: arm.counts.counts().rows, order: (r as AfterRankResult).order };
      };
      const few = await work("filter-after-rank", 5);
      const many = await work("filter-after-rank", 60);
      expect(many.order).toHaveLength(few.order.length + 55);
      expect(many.rows - few.rows).toBeGreaterThanOrEqual(55);
      expect((await work("full-deadline", 60)).rows).toBe((await work("full-deadline", 5)).rows);
    });

    test("over random logs it is the guard with its filter moved, and the guard itself when nothing is hidden", async () => {
      const arb = fc.record({
        seeds: fc.array(
          fc.record({
            scope: fc.constantFrom("team:a", "team:a", "team:z", OWNER, READER.id),
            granted: fc.boolean(),
            pay: fc.boolean(),
            ended: fc.boolean(),
            retired: fc.boolean(),
            words: fc.uniqueArray(fc.constantFrom("release", "freeze", "budget"), {
              minLength: 1,
              maxLength: 3,
            }),
          }),
          { minLength: 1, maxLength: 14 },
        ),
        open: fc.boolean(),
        question: fc.uniqueArray(fc.constantFrom("release", "freeze", "budget"), {
          minLength: 1,
          maxLength: 2,
        }),
        k: fc.integer({ min: 1, max: 6 }),
      });
      const seen = { hidden: 0, open: 0 };
      // One log, emptied before each case, saves a schema's migration a case,
      // which Postgres pays a round trip per statement for. No Plane is built
      // on this handle, only on the wrapper open() makes for each arm of each
      // case, so no per-handle state outlives a case (logEmptier's condition).
      const log = backend.open();
      migrate(log);
      const empty = logEmptier(log);
      await fc.assert(
        fc.asyncProperty(arb, async (c) => {
          const items = c.seeds.map((s, n) => {
            const scope = c.open ? "team:a" : s.scope;
            const live = { to: READER.id, class: "semantic", mode: "read" } as const;
            return item(n + 1, {
              scope,
              owner: scope === READER.id ? READER.id : OWNER,
              content: `${s.words.join(" ")} note ${n}`,
              grants: s.granted ? [{ ...live, expires: "2027-06-01T00:00:00Z" }] : [],
              ...(!c.open && s.pay
                ? { sensitivity: "private" as const, category: "pay", schema_version: 2 as const }
                : {}),
              ...(!c.open && s.ended ? { valid_to: "2026-10-22T00:00:00Z" } : {}),
              status: !c.open && s.retired ? "retired" : "active",
            });
          });
          const question = c.question.join(" ");
          empty();
          plant(log, items);
          const moved = open(backend, "filter-after-rank", items, { log });
          const real = open(backend, "full-deadline", items, { log });
          const a = (await moved.guard(READER, ask(question, c.k))) as AfterRankResult;
          const all = await real.guard(READER, ask(question, 100));
          const top = a.order.slice(0, c.k);
          expect(ids(a)).toEqual(ids(all).filter((x) => top.includes(x)));
          expect(a.slots.map((s) => s !== null)).toEqual(top.map((x) => ids(all).includes(x)));
          for (const e of a.explanations) {
            const same = all.explanations.find((x) => x.item_id === e.item_id);
            expect({ ...e, rank: 0 }).toEqual({ ...same, rank: 0 });
          }
          if (a.empty.hidden > 0) seen.hidden++;
          if (c.open) {
            seen.open++;
            expect(answer(a)).toEqual(answer(await real.guard(READER, ask(question, c.k))));
          }
        }),
        { numRuns: backend.runs(50), seed: seedFor("pc17 filter-after-rank against the guard") },
      );
      expect(seen.hidden).toBeGreaterThan(0);
      expect(seen.open).toBeGreaterThan(0);
    });
  });

  describe("each arm turns its own mechanism off", () => {
    const log = [
      ...Array.from({ length: 6 }, (_, n) => visible(1 + n)),
      ...Array.from({ length: 6 }, (_, n) => hidden(20 + n)),
      visible(40, {
        content: "release freeze salary",
        sensitivity: "private",
        category: "pay",
        schema_version: 2,
      }),
    ];
    const four = (arm: Opened) =>
      Promise.all(
        Array.from({ length: 4 }, (_, n) =>
          arm.guard(READER, ask(n % 2 === 0 ? "release freeze" : "freeze")),
        ),
      );

    test("the index, the snapshot, the batch and a deadline not reached change no answer", async () => {
      for (const arm of ARMS) {
        if (arm.off === null || ["sensitivity", "filter-before-rank"].includes(arm.off)) continue;
        const off = open(backend, arm.id, log);
        const on = open(backend, arm.against as ArmId, log, { log: off.raw });
        const [a, b] = [await four(off), await four(on)];
        expect(a.map(answer), arm.id).toEqual(b.map(answer));
        expect(a.every((r) => r.items.length === 3)).toBe(true);
        // Every guard of both recorded: eight read events after the writes.
        const reads = allEvents(off.raw).filter((e) => e.op === "read");
        expect(reads.map((e) => e.id).sort()).toEqual(
          [...a, ...b].map((r) => r.decision_id).sort(),
        );
      }
    });

    test("a batch is four guards on one snapshot and one commit; no batch, each its own; no snapshot, decided under the lock", async () => {
      const done = async (id: ArmId) => {
        const arm = open(backend, id, log);
        await four(arm);
        return { ...arm.batches(), snapshots: arm.snapshots() };
      };
      const kept = { guards: 4, committed: 4, redecided: 0, failed: 0, recordFailures: 0 };
      expect(await done("full-batched")).toMatchObject({ ...kept, batches: 1, snapshots: 1 });
      expect(await done("batch-off")).toMatchObject({ ...kept, batches: 4, snapshots: 4 });
      // The batch and its one commit stay; only where it is decided changes.
      expect(await done("snapshot-off")).toMatchObject({ ...kept, batches: 1, snapshots: 0 });
    });

    test("no index: the rows read grow with the log; indexed, they do not", async () => {
      const rows = async (id: ArmId, more: number) => {
        const arm = open(backend, id, [
          ...log,
          ...Array.from({ length: more }, (_, n) => hidden(100 + n)),
        ]);
        await arm.guard(READER, ask("freeze"));
        arm.counts.reset();
        await arm.guard(READER, ask("freeze"));
        return arm.counts.counts().rows;
      };
      expect(await rows("full-batched", 40)).toBe(await rows("full-batched", 0));
      expect(await rows("index-off", 40)).toBeGreaterThanOrEqual((await rows("index-off", 0)) + 40);
    });

    test("no sensitivity: the item above the asker's clearance is admitted", async () => {
      const salary = log.at(-1)?.id as string;
      const got = async (id: ArmId) =>
        ids(await open(backend, id, log).guard(READER, ask("release freeze salary")));
      expect(await got("full-batched")).not.toContain(salary);
      expect(await got("sensitivity-off")).toContain(salary);
    });

    test("no deadline: a guard that would be out of time runs in full", async () => {
      const run = (id: ArmId) => {
        let t = 0;
        return open(backend, id, log, { timer: () => t++, deadline_ms: 6 }).guard(
          READER,
          ask("freeze"),
        );
      };
      expect((await run("full-deadline")).complete).toBe(false);
      expect((await run("deadline-off")).complete).toBe(true);
    });
  });
});
