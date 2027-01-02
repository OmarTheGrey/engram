// Card GV59d2 (ADR 0078), from its review: what a promotion is decided on
// (plane/evidence.ts) and what a profile fact's slot holds (twin/slots.ts),
// read by index, are what a scan of the log and of the items gives: who
// confirmed an item and in which order, who wrote it and what it came from,
// which item holds its words already, and the facts of its slot. The scans
// are written out here, over every event and every item.
//
// The contents drawn are those the content digest is least able to tell
// apart: white space of every kind, a byte order mark, letters that fold or
// compose, and records, among them profile facts; under redaction, and under
// erasure.mode shred, where a person's are sealed. On SQLite and Postgres.
//
// Then two cases by hand: more writes of a scope than are read at a time, and
// a promoter whom only a grant lets see the item, for whom nothing is read.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { expect, test } from "vitest";
import { strictContentHash } from "../../src/content-hash.ts";
import { ensureScopeKey } from "../../src/crypto/sealed.ts";
import type { Db } from "../../src/db/db.ts";
import { allEvents, appendEvent, currentItems } from "../../src/events.ts";
import { itemById, lineage } from "../../src/items.ts";
import { Evidence } from "../../src/plane/evidence.ts";
import { type Actor, createPlane, type PlaneDeps } from "../../src/plane.ts";
import { evaluateRead } from "../../src/policy/evaluate.ts";
import type { MemoryEvent, MemoryItem } from "../../src/schema.ts";
import { sameSlot, slotFacts, slotOf } from "../../src/twin/slots.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_APPROVAL_EVIDENCE_RUNS ?? 250);
const OMAR: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:a"],
  source: "user",
};
const SPACES = [" ", "\t", "\n", "\u00a0", "\u2028", "\u3000", "\u1680", "\ufeff", "\u202f", "  "];
const SIGNS = [
  ...["a", "A", "\u03a3", "\u03c3", "\u0301", "\u00b4", "\u0130", "\u200b", "\u00ad", "\u1100"],
  ...["\u1161", "\ufb01", "\u30ab", "\u00bd", "\\", '"', "%", "_", "\u0085", "\ud83d\ude00"],
];
const arbContent: fc.Arbitrary<MemoryItem["content"]> = fc.oneof(
  fc.constantFrom("x y", "x  y", "x\ufeffy", "X y", "x\u00a0y"),
  fc
    .array(fc.constantFrom(...SPACES, ...SPACES, ...SIGNS), { maxLength: 8 })
    .map((s) => s.join(""))
    .filter((s) => s.trim() !== ""),
  fc.record({
    facet: fc.constantFrom("tone", "projects"),
    key: fc.constantFrom("register", "current"),
    value: fc.constantFrom("a", "b", "caf\u00e9"),
  }),
);
const arbWrites = fc.array(
  fc.record({
    n: fc.integer({ min: 1, max: 7 }),
    scope: fc.constantFrom("team:a", OMAR.id),
    content: arbContent,
    cls: fc.constantFrom("semantic" as const, "semantic" as const, "episodic" as const),
    status: fc.constantFrom("active" as const, "active" as const, "candidate" as const),
    who: fc.constantFrom(OMAR.id, "person:ada"),
    from: fc.integer({ min: 0, max: 7 }),
    retired: fc.integer({ min: 0, max: 6 }).map((x) => x === 0),
  }),
  { minLength: 3, maxLength: 16 },
);

function open(backend: Backend, shred: boolean): { db: Db; deps: PlaneDeps } {
  const db = backend.migrated();
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter({ search: false }),
    policy: testPolicy(shred ? { erasure: { mode: "shred" } } : {}),
    newId: () => id(1),
    ...(shred ? { keyProvider: fakeKeyProvider({ seed: "gv59d2-evidence" }) } : {}),
  };
  // The plane attaches the keys a sealed content is written and read with.
  createPlane(deps);
  if (shred) ensureScopeKey(db, OMAR.id, AT);
  return { db, deps };
}

let made = 0;
const append = (db: Db, e: Partial<MemoryEvent>): MemoryEvent =>
  appendEvent(db, {
    ...{ id: id(500_000 + ++made), ts: AT, scope_from: null, scope_to: null, decision: "allow" },
    ...{ reason: "drawn", policy_id: "drawn", schema_version: 1 },
    ...e,
  } as MemoryEvent);
const wrote = (db: Db, it: MemoryItem, actor = it.owner) =>
  append(db, { op: "write", item_id: it.id, actor, scope_to: it.scope, item: it });

forEachBackend((backend) => {
  for (const shred of [false, true]) {
    const NAME = `the evidence and the slots are the scans'${shred ? ", under shred" : ""}`;
    test(NAME, () => {
      const seen = { duplicates: 0, confirmations: 0, slots: 0, marks: 0 };
      fc.assert(
        fc.property(arbWrites, (writes) => {
          const { db, deps } = open(backend, shred);
          try {
            for (const w of writes) {
              const was = itemById(db, id(w.n));
              const it = item(w.n, {
                ...{ scope: w.scope, owner: w.who, class: w.cls, content: w.content },
                ...{ status: w.status, version: (was?.version ?? 0) + 1 },
                lineage: w.from > 0 && w.from !== w.n ? [id(w.from)] : [],
              } as Partial<MemoryItem>);
              wrote(db, it);
              if (w.retired)
                append(db, { op: "retire", item_id: it.id, actor: w.who, scope_from: it.scope });
            }
            const [log, items] = [allEvents(db), currentItems(db)];
            const status = new Map(items.map((i) => [i.id, i.status]));
            const same = (i: MemoryItem) => (x: MemoryItem) =>
              strictContentHash(x.content) === strictContentHash(i.content);
            for (const it of items) {
              const evidence = new Evidence(deps, AT);
              const confirmed = log.flatMap((e) =>
                e.op === "write" && e.item && e.item.scope === it.scope && same(it)(e.item)
                  ? [
                      {
                        ...{ item_id: e.item.id, actor: e.actor, kind: e.item.provenance.kind },
                        status: status.get(e.item.id) ?? "retired",
                      },
                    ]
                  : [],
              );
              // Of the item and of what is active now: the evaluator passes over
              // the rest (policy/promotion.ts countConfirmations).
              const counts = (c: { item_id: string; status: string }) =>
                c.status === "active" || c.item_id === it.id;
              const want = confirmed.filter(counts);
              expect(evidence.confirmations(it).filter(counts)).toEqual(want);
              seen.confirmations += want.length - 1;
              const line = new Set([it.id, ...lineage(db, it.id).ancestors.map((a) => a.id)]);
              const writers = log.filter((e) => e.op === "write" && line.has(e.item_id as string));
              for (const who of [OMAR.id, "person:ada", "person:zed"])
                expect(evidence.authors(it, who)).toEqual(
                  writers.some((e) => e.actor === who) ? [who] : [],
                );
              for (const scope of ["team:a", OMAR.id])
                for (const cls of ["semantic", "episodic"] as const) {
                  const held = items.find(
                    (x) =>
                      x.id !== it.id &&
                      x.scope === scope &&
                      x.class === cls &&
                      x.status === "active" &&
                      same(it)(x),
                  );
                  expect(evidence.duplicate(it, scope, cls)).toBe(held?.id);
                  if (held === undefined) continue;
                  seen.duplicates++;
                  if (JSON.stringify(held.content).includes("\ufeff")) seen.marks++;
                }
              const slot = slotOf(it);
              if (slot === null) continue;
              const facts = items.filter((x) => {
                const its = x.status === "active" ? slotOf(x) : null;
                if (its === null || !sameSlot(its, slot)) return false;
                return evaluateRead(deps.policy, OMAR, x, AT, x.valid_from).admitted;
              });
              const ids = (xs: readonly MemoryItem[]) => xs.map((x) => x.id).sort();
              expect(ids(slotFacts(db, deps.policy, OMAR, slot, AT))).toEqual(ids(facts));
              seen.slots += facts.length;
            }
          } finally {
            db.close();
          }
        }),
        { numRuns: backend.runs(RUNS), seed: seedFor(NAME) },
      );
      for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
    }, 900_000);
  }

  test("every confirmation is counted where a scope holds more writes than are read at a time", () => {
    const { db, deps } = open(backend, false);
    const same = { scope: "team:a", content: "the window is Tuesday" };
    db.transaction(() => {
      for (let n = 1; n <= 1_203; n++) {
        const owner = `person:p${n}`;
        // One in a hundred says it, the first and the last of each page among them.
        const says = n % 100 === 1 || n % 500 < 2 || n === 1_203;
        wrote(db, item(n, { scope: "team:a", owner, content: `note ${n}`, ...(says ? same : {}) }));
      }
    });
    const want = allEvents(db).flatMap((e) => (e.item?.content === same.content ? [e.actor] : []));
    expect(want.length).toBeGreaterThan(12);
    const found = new Evidence(deps, AT).confirmations(itemById(db, id(1)) as MemoryItem);
    expect(found.map((c) => c.actor)).toEqual(want);
  }, 120_000);

  test("nothing is read as evidence for a promoter whom only a grant lets see the item", async () => {
    const { db, deps } = open(backend, false);
    const grants = [
      { to: "person:gil", class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" },
    ];
    wrote(db, item(1, { scope: "team:a", owner: OMAR.id, status: "candidate", grants } as never));
    const asked: string[] = [];
    let ids = 0;
    const seen: Db = {
      ...{ dialect: db.dialect, close: () => {}, exec: (sql: string) => db.exec(sql) },
      transaction: (fn, options) => db.transaction(fn, options),
      prepare: (sql) => {
        asked.push(sql);
        return db.prepare(sql);
      },
    };
    const plane = createPlane({ ...deps, db: seen, newId: () => id(900_000 + ++ids) });
    const promote = async (actor: Actor) => {
      asked.length = 0;
      const r = await plane.promote(actor, id(1), "team:a", AT, { review: true });
      return { reason: r.event.reason, rule: r.event.policy_id };
    };
    const evidence = () =>
      asked.filter((sql) => /scope_to = \?|DISTINCT actor|content_digest IN/.test(sql)).length;
    const gil: Actor = { ...OMAR, id: "person:gil", memberships: ["person:gil"] };
    expect((await promote(gil)).rule).toBe("engram/promote/membership");
    expect(evidence()).toBe(0);
    // Its member is decided on it, so the statements looked for are those that are run.
    await promote({ ...OMAR, id: "person:ada", memberships: ["person:ada", "team:a"] });
    expect(evidence()).toBeGreaterThan(0);
  });
});
