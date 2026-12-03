// Card E8.10: the diff between two snapshots of a scope, over generated
// histories written through the real Plane (writes, rewrites with new
// content, validity windows or grants, retirements, writes into a second
// scope) and generated points (times and seqs). Four properties:
//
// 1. Each side is the read filter at that point: an entry is added exactly
//    when the item is in the scope at `to`, admitted to the viewer at `to`'s
//    time, and not so at `from`; removed the other way; changed when both
//    and a compared field differs. This file's own oracle recomputes it from
//    itemsAt and evaluateRead.
// 2. The diff shows nothing the timeline does not: every version an entry
//    shows is the item of an event visibleEvents shows the viewer now.
// 3. The counts agree with the entries, and the sides' sizes add up.
// 4. A viewer who may not read the scope is refused in the same words for
//    every scope, and no diff appends an event.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { changedFields, type DiffPoint, diffRefusal, scopeDiff } from "../../src/diff.ts";
import { allEvents, currentItems, lastSeq } from "../../src/events.ts";
import { createPlane } from "../../src/plane.ts";
import { evaluateRead } from "../../src/policy/evaluate.ts";
import { snapshotsAt } from "../../src/replay.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { visibleEvents } from "../../src/visible.ts";
import { seedFor } from "../generators.ts";
import { id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_DIFF_RUNS ?? 40);
const NAME = "diff: each side is the read filter at its point, and nothing the timeline hides";

const writer: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:a", "team:b"],
  source: "user",
};
const member: Actor = { ...writer, id: "person:sam", memberships: ["team:a"] };
const outsider: Actor = { ...writer, id: "person:eve", memberships: ["person:eve"] };

const day = (d: number, h = 0) =>
  `2026-10-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00Z`;

type Step = {
  n: number;
  day: number;
  scope: "team:a" | "team:b";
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
  scope: fc.constantFrom("team:a" as const, "team:a" as const, "team:b" as const),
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

/** The history written through the plane, in day order; each item's version counted. */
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
  const versions = new Map<number, number>();
  for (const s of [...steps].sort((a, b) => a.day - b.day)) {
    const version = (versions.get(s.n) ?? 0) + 1;
    const lo = s.from === null ? 1 : s.from;
    const hi = s.to === null ? null : Math.max(s.to, lo + 1);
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
      day(s.day, 9),
    );
    if (event.decision === "allow") versions.set(s.n, version);
  }
  return { db, policy };
}

/** This file's oracle: the readable items of team:a at a point, from itemsAt's fold and evaluateRead. */
function oracle(
  db: Parameters<typeof snapshotsAt>[0],
  policy: ReturnType<typeof testPolicy>,
  point: DiffPoint,
): Map<string, MemoryItem> {
  const [snap] = snapshotsAt(db, [point]);
  if (snap === undefined) throw new Error("no snapshot");
  const at = "at" in point ? point.at : (snap.head ?? NOW);
  return new Map(
    [...snap.items].filter(
      ([, i]) => i.scope === "team:a" && evaluateRead(policy, member, i, at).admitted,
    ),
  );
}

describe("scopeDiff over generated histories (card E8.10)", () => {
  test(NAME, async () => {
    let answered = 0;
    let withheld = 0;
    let changed = 0;
    await fc.assert(
      fc.asyncProperty(
        fc.array(arbStep, { minLength: 1, maxLength: 14 }),
        arbPoint,
        arbPoint,
        async (steps, p, q) => {
          const { db, policy } = await written(steps);
          const last = lastSeq(db);
          const clip = (x: DiffPoint): DiffPoint =>
            "seq" in x ? { seq: Math.min(x.seq, last) } : x;
          const [from, to] = [clip(p), clip(q)];
          const logged = last;
          const d = scopeDiff(db, policy, member, { scope: "team:a", from, to }, NOW);
          expect(d.answered).toBe(true);
          answered++;
          // 1. Each side is the read filter at its point.
          const a = oracle(db, policy, from);
          const b = oracle(db, policy, to);
          const want = [
            ...[...b.keys()].filter((i) => !a.has(i)).map((i) => `added ${i}`),
            ...[...a.keys()].filter((i) => !b.has(i)).map((i) => `removed ${i}`),
            ...[...b.keys()]
              .filter((i) => a.has(i))
              .filter((i) => changedFields(a.get(i) as MemoryItem, b.get(i) as MemoryItem).length)
              .map((i) => `changed ${i}`),
          ].sort();
          expect(d.entries.map((e) => `${e.change} ${e.item_id}`).sort()).toEqual(want);
          // 3. Counts agree with the entries and the sides' sizes.
          const count = (c: string) => d.entries.filter((e) => e.change === c).length;
          expect(d.counts.added).toBe(count("added"));
          expect(d.counts.removed).toBe(count("removed"));
          expect(d.counts.changed).toBe(count("changed"));
          expect(d.from?.items).toBe(a.size);
          expect(d.to?.items).toBe(b.size);
          expect(a.size - d.counts.removed + d.counts.added).toBe(b.size);
          changed += d.counts.changed;
          // 2. Every version shown is the item of an event the timeline shows now.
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
          // 4. The outsider is refused alike; nothing is appended.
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
    expect(answered).toBe(RUNS);
    expect(changed).toBeGreaterThan(0);
    expect(withheld).toBeGreaterThan(0);
  }, 120_000);
});
