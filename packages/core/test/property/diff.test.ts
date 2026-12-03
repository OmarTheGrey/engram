// Card E8.10: the diff between two snapshots of a scope, over generated
// histories written through the real Plane (writes, rewrites with new
// content, validity windows or grants, retirements, moves between scopes, and
// clocks that go back: each step's time is drawn on its own, so an event is
// often appended with an earlier ts than one before it) and generated points
// (times and seqs). The viewer reads team:a and team:c; team:b's events are
// not its to see. Five properties:
//
// 1. Each side is the read filter at that point: an entry is added exactly
//    when the item is in the scope at `to`, admitted to the viewer at `to`'s
//    time, and not so at `from`; removed the other way; changed when both
//    and a compared field differs. This file's oracle is independent of
//    snapshotsAt and of visible.ts (review finding E8.10-2, verification V-1):
//    it decides itself which events the viewer sees (naming team:a or team:c,
//    or moving an item out of one, its previous version found by itemsAt),
//    cuts the log by them with its own running head, folds the prefix with
//    itemsAt (card E1.3), and filters with evaluateRead.
// 2. Each side's seq and time are the oracle's: -1 or a seq of an event the
//    viewer sees, and the point's own time, now, or such an event's ts
//    (review finding E8.10-1). A from that lies after to is refused.
// 3. The diff shows nothing the timeline does not: every version an entry
//    shows is the item of an event visibleEvents shows the viewer now.
// 4. The counts agree with the entries, and the sides' sizes add up.
// 5. A viewer who may not read the scope is refused in the same words for
//    every scope, and no diff appends an event.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { changedFields, type DiffPoint, diffRefusal, scopeDiff } from "../../src/diff.ts";
import { allEvents, currentItems, lastSeq } from "../../src/events.ts";
import { createPlane } from "../../src/plane.ts";
import { evaluateRead } from "../../src/policy/evaluate.ts";
import { itemsAt } from "../../src/replay.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { compareTimestamps } from "../../src/time.ts";
import { visibleEvents } from "../../src/visible.ts";
import { seedFor } from "../generators.ts";
import { id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_DIFF_RUNS ?? 40);
const NAME = "diff: each side is the read filter at its point, and nothing the timeline hides";

const writer: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:a", "team:b", "team:c"],
  source: "user",
};
const member: Actor = { ...writer, id: "person:sam", memberships: ["team:a", "team:c"] };
const outsider: Actor = { ...writer, id: "person:eve", memberships: ["person:eve"] };

const day = (d: number, h = 0) =>
  `2026-10-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00Z`;

type Step = {
  n: number;
  day: number;
  scope: "team:a" | "team:b" | "team:c";
  content: number;
  from: number | null;
  to: number | null;
  retire: boolean;
  grant: boolean;
};

/** A value one time in four, else null (an open validity bound). */
const rarely = (arb: fc.Arbitrary<number>) =>
  fc.oneof({ weight: 3, arbitrary: fc.constant(null) }, { weight: 1, arbitrary: arb });

const arbStep = fc.record({
  n: fc.integer({ min: 1, max: 5 }),
  day: fc.integer({ min: 1, max: 20 }),
  scope: fc.constantFrom(
    "team:a" as const,
    "team:a" as const,
    "team:b" as const,
    "team:c" as const,
  ),
  content: fc.integer({ min: 0, max: 2 }),
  from: rarely(fc.integer({ min: 1, max: 25 })),
  to: rarely(fc.integer({ min: 1, max: 25 })),
  retire: fc.integer({ min: 0, max: 3 }).map((r) => r === 0),
  grant: fc.boolean(),
});

const arbPoint = fc.oneof(
  fc.integer({ min: 1, max: 26 }).map((d) => ({ at: day(d, 12) }) as DiffPoint),
  fc.integer({ min: -1, max: 40 }).map((seq) => ({ seq }) as DiffPoint),
);

const NOW = day(28);

/** The history written through the plane in the order drawn, each step at its own day. */
async function written(steps: Step[]) {
  const db = openSqlite(":memory:");
  migrate(db);
  let k = 0;
  const policy = testPolicy();
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => id(900_000 + ++k),
  });
  const held = new Map<number, { version: number; scope: string }>();
  let latest = "";
  let backdated = 0;
  let moved = 0;
  let movedOut = 0;
  let second = 0;
  for (const s of steps) {
    const before = held.get(s.n);
    const version = (before?.version ?? 0) + 1;
    const lo = s.from === null ? 1 : s.from;
    const hi = s.to === null ? null : Math.max(s.to, lo + 1);
    const at = day(s.day, 9);
    const { event } = await plane.write(
      writer,
      item(s.n, {
        scope: s.scope,
        version,
        content: `note ${s.n} take ${s.content}`,
        valid_from: day(lo),
        valid_to: hi === null ? null : day(hi),
        status: s.retire && version > 1 ? "retired" : "active",
        grants: s.grant
          ? [{ to: "person:eve", class: "semantic", mode: "read", expires: day(27) }]
          : [],
      }),
      at,
    );
    if (event.decision !== "allow") continue;
    if (latest !== "" && compareTimestamps(at, latest) < 0) backdated++;
    if (before !== undefined && before.scope !== s.scope) moved++;
    if (before !== undefined && mine(before.scope) && !mine(s.scope)) movedOut++;
    if (s.scope === "team:c") second++;
    if (latest === "" || compareTimestamps(at, latest) > 0) latest = at;
    held.set(s.n, { version, scope: s.scope });
  }
  return { db, policy, backdated, moved, movedOut, second };
}

interface OracleSide {
  seq: number;
  at: string;
  readable: Map<string, MemoryItem>;
  /** The last seq folded, of any event: differs from `seq` when an event the viewer does not see was folded. */
  fold: number;
}

/** The scopes the member reads. */
const mine = (scope: string | null) => scope === "team:a" || scope === "team:c";

/**
 * The events the member sees, by this file's own rule (verification V-1): an
 * event naming team:a or team:c, or an allowed write carrying an item out of
 * one of them, its previous version found by itemsAt just before the event.
 */
function seenByMember(db: Db): Set<number> {
  const out = new Set<number>();
  for (const e of allEvents(db)) {
    if (mine(e.scope_from) || mine(e.scope_to)) {
      out.add(e.seq);
      continue;
    }
    if (e.decision !== "allow" || !e.item) continue;
    const before = itemsAt(db, e.seq - 1).find((i) => i.id === e.item_id);
    if (before !== undefined && mine(before.scope) && before.scope !== e.item.scope) out.add(e.seq);
  }
  return out;
}

/**
 * This file's oracle for one point, independent of snapshotsAt and of
 * visible.ts: the events the viewer sees, by seenByMember; for a seq, the log to it, reported at
 * the last such event and its running head; for a time, the log up to the
 * first such event whose running head passes it; the prefix folded by itemsAt
 * and filtered by evaluateRead at the side's time.
 */
function oracle(db: Db, policy: ReturnType<typeof testPolicy>, point: DiffPoint): OracleSide {
  const all = allEvents(db);
  const seen = seenByMember(db);
  let seq = -1;
  let head: string | null = null;
  let fold = all.length === 0 ? -1 : (all[all.length - 1]?.seq as number);
  for (const e of all) {
    if ("seq" in point && e.seq > point.seq) {
      fold = point.seq;
      break;
    }
    if (!seen.has(e.seq)) continue;
    const next: string = head === null || compareTimestamps(e.ts, head) > 0 ? e.ts : head;
    if ("at" in point && compareTimestamps(next, point.at) > 0) {
      fold = e.seq - 1;
      break;
    }
    seq = e.seq;
    head = next;
  }
  const at = "at" in point ? point.at : (head ?? NOW);
  const readable = new Map(
    itemsAt(db, fold)
      .filter((i) => i.scope === "team:a" && evaluateRead(policy, member, i, at).admitted)
      .map((i) => [i.id, i]),
  );
  return { seq, at, readable, fold };
}

/** Whether the oracle's sides say `from` lies after `to`, as the diff refuses it. */
function reversed(from: DiffPoint, to: DiffPoint, a: OracleSide, b: OracleSide): boolean {
  if ("seq" in from && "seq" in to) return from.seq > to.seq;
  if ("at" in from && "at" in to) return compareTimestamps(from.at, to.at) > 0;
  return a.seq > b.seq || (a.seq !== -1 && compareTimestamps(a.at, b.at) > 0);
}

describe("scopeDiff over generated histories (card E8.10)", () => {
  test(NAME, async () => {
    let answered = 0;
    let refused = 0;
    let withheld = 0;
    let changed = 0;
    let backdated = 0;
    let moved = 0;
    let movedOut = 0;
    let second = 0;
    let hiddenFolded = 0;
    let timed = 0;
    await fc.assert(
      fc.asyncProperty(
        fc.array(arbStep, { minLength: 1, maxLength: 14 }),
        arbPoint,
        arbPoint,
        async (steps, p, q) => {
          const w = await written(steps);
          const { db, policy } = w;
          backdated += w.backdated;
          moved += w.moved;
          movedOut += w.movedOut;
          second += w.second;
          const last = lastSeq(db);
          const clip = (x: DiffPoint): DiffPoint =>
            "seq" in x ? { seq: Math.min(x.seq, last) } : x;
          const [from, to] = [clip(p), clip(q)];
          const logged = last;
          const sideA = oracle(db, policy, from);
          const sideB = oracle(db, policy, to);
          const ask = () => scopeDiff(db, policy, member, { scope: "team:a", from, to }, NOW);
          if (reversed(from, to, sideA, sideB)) {
            expect(ask).toThrow(InvalidCallError);
            refused++;
            return;
          }
          const d = ask();
          expect(d.answered).toBe(true);
          answered++;
          if ("at" in from || "at" in to) timed++;
          for (const side of [sideA, sideB]) if (side.fold !== side.seq) hiddenFolded++;
          // 2. Each side's seq and time are the oracle's, from events the viewer sees.
          expect([d.from?.seq, d.from?.at]).toEqual([sideA.seq, sideA.at]);
          expect([d.to?.seq, d.to?.at]).toEqual([sideB.seq, sideB.at]);
          // 1. Each side is the read filter at its point.
          const a = sideA.readable;
          const b = sideB.readable;
          const want = [
            ...[...b.keys()].filter((i) => !a.has(i)).map((i) => `added ${i}`),
            ...[...a.keys()].filter((i) => !b.has(i)).map((i) => `removed ${i}`),
            ...[...b.keys()]
              .filter((i) => a.has(i))
              .filter((i) => changedFields(a.get(i) as MemoryItem, b.get(i) as MemoryItem).length)
              .map((i) => `changed ${i}`),
          ].sort();
          expect(d.entries.map((e) => `${e.change} ${e.item_id}`).sort()).toEqual(want);
          // 4. Counts agree with the entries and the sides' sizes.
          const count = (c: string) => d.entries.filter((e) => e.change === c).length;
          expect(d.counts.added).toBe(count("added"));
          expect(d.counts.removed).toBe(count("removed"));
          expect(d.counts.changed).toBe(count("changed"));
          expect(d.from?.items).toBe(a.size);
          expect(d.to?.items).toBe(b.size);
          expect(a.size - d.counts.removed + d.counts.added).toBe(b.size);
          changed += d.counts.changed;
          // 3. Every version shown is the item of an event the timeline shows now.
          const items = new Map(currentItems(db).map((i) => [i.id, i]));
          const timeline = new Set(
            visibleEvents(member, allEvents(db), {
              policy,
              at: NOW,
              current: (i) => items.get(i),
            }).flatMap((e) => (e.item ? [JSON.stringify(e.item)] : [])),
          );
          for (const e of d.entries) {
            withheld += e.withheld.length;
            for (const v of [e.before, e.after])
              if (v !== null) expect(timeline.has(JSON.stringify(v))).toBe(true);
          }
          // 5. The outsider is refused alike; nothing is appended.
          for (const scope of ["team:a", "team:b", "team:none"])
            expect(scopeDiff(db, policy, outsider, { scope, from, to }, NOW).reason).toBe(
              diffRefusal(outsider, scope),
            );
          expect(lastSeq(db)).toBe(logged);
        },
      ),
      { numRuns: RUNS, seed: seedFor(NAME) },
    );
    // Coverage guards: the generated histories reach every kind of case.
    expect(answered + refused).toBe(RUNS);
    expect(answered).toBeGreaterThan(RUNS / 2);
    expect(refused).toBeGreaterThan(0);
    expect(changed).toBeGreaterThan(0);
    expect(withheld).toBeGreaterThan(0);
    expect(backdated).toBeGreaterThan(0);
    expect(moved).toBeGreaterThan(0);
    // Moves out of the member's scopes into one it does not read (V-1), items
    // in its second scope (E8.10-3), sides whose fold holds an event it does
    // not see (E8.10-1), and time points answered (verification V-5).
    expect(movedOut).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(0);
    expect(hiddenFolded).toBeGreaterThan(0);
    expect(timed).toBeGreaterThan(0);
  }, 120_000);
});
