// Card GV59d3 (ADR 0077): an adoption that reads only what a store says may
// have changed, and a read matched without reading the store again, are held
// to the adoption as it was (helpers/adopt-before) and to the store's own
// search. Two logs live the same history over two fake stores: one lists its
// store whole each time, the other keeps marks (plane/store-marks.ts). After
// every step the two logs hold the same events, byte for byte, each adoption
// gave the same report and each read the same answer, on SQLite and on
// embedded Postgres.
//
// The history: writes, retirements by ttl and by budget, and grant changes
// through the plane; records written, edited, put back, denied, stripped of a
// grant they claim, moved to another scope and deleted in the store itself;
// what an outsider tries under the same ids, each refused;
// an offboarding; stamps lost; a handle of its own that knows nothing of the
// first's memory; and marks damaged in the log.
//
// ENGRAM_STORE_PASS_RUNS sets the run count on SQLite.
import { createFakeAdapter, type FakeSurvey } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Adapter } from "../../src/adapter.ts";
import { type DigestKeyring, keepDigestKey } from "../../src/crypto/digest-key.ts";
import type { Db } from "../../src/db/db.ts";
import { allEvents } from "../../src/events.ts";
import { type AdoptReport, adoptStoreItems } from "../../src/plane/adopt.ts";
import { changeGrants } from "../../src/plane/grants.ts";
import { offboard } from "../../src/plane/offboard.ts";
import type { StoreView } from "../../src/plane/store-marks.ts";
import { createPlane, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import { adoptStoreItems as adoptBefore } from "../helpers/adopt-before/adopt.ts";
import { id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_STORE_PASS_RUNS ?? 150);
const OMAR = "person:omar";
const TEAM = "team:platform";
const person = (who: string, more: string[] = []): Actor => ({
  id: who,
  level: "person",
  memberships: [who, ...more],
  source: "user",
});
const omar = person(OMAR, [TEAM]);
const READERS = { omar, sam: person("person:sam", [TEAM]), eve: person("person:eve") };
const WORDS = ["amber", "basil", "cedar"] as const;

const POLICY = testPolicy({
  write: testPolicy().write.map((r) => ({
    ...r,
    allowed_sources: ["user", "document", "model", "import"],
  })),
  retention: [{ scope: "person", class: "semantic", ttl: null, budget: 3, eviction: "recency" }],
});

/** A handle over the same database that remembers nothing: another process, as far as the plane's memory goes. */
function another(db: Db): Db {
  return {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql),
    transaction: (fn, options) => db.transaction(fn, options),
    close: () => undefined,
  };
}

interface Side {
  base: Db;
  deps: PlaneDeps;
  store: Adapter;
  survey: FakeSurvey | undefined;
  ring: DigestKeyring;
}
function open(backend: Backend, marked: boolean): Side {
  const base = backend.migrated();
  const survey: FakeSurvey | undefined = marked ? { stamps: new Map(), reads: [] } : undefined;
  const store = createFakeAdapter(survey === undefined ? {} : { survey });
  const ring = keepDigestKey(base, { newKey: () => new Uint8Array(32).fill(7) });
  let n = 0;
  const deps = {
    db: base,
    adapter: store,
    policy: POLICY,
    digest: ring,
    newId: () => id(900_000 + ++n),
  };
  return { base, deps, store, survey, ring };
}

type Op =
  | { op: "write"; n: number; team: boolean; word: number; ttl: boolean }
  | { op: "grant"; n: number; add: boolean }
  | {
      op: "store";
      n: number;
      word: number;
      as: "same" | "edited" | "low" | "claims" | "moved" | "model";
    }
  | { op: "gone"; n: number }
  | { op: "tries"; n: number; promote: boolean }
  | { op: "doubt"; n: number }
  | { op: "adopt"; full: boolean }
  | {
      op: "read";
      who: keyof typeof READERS;
      words: number[];
      before: boolean;
      byId: number | null;
    }
  | { op: "retain" }
  | { op: "erase" }
  | { op: "process" }
  | { op: "damage"; how: "head" | "part" | "lost" | "text" };

const n = fc.integer({ min: 1, max: 9 });
const word = fc.integer({ min: 0, max: 2 });
const arbOp: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      op: fc.constant("write" as const),
      n,
      team: fc.boolean(),
      word,
      ttl: fc.integer({ min: 0, max: 4 }).map((x) => x === 0),
    }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("grant" as const), n, add: fc.boolean() }) },
  {
    weight: 6,
    arbitrary: fc.record({
      op: fc.constant("store" as const),
      n,
      word,
      as: fc.constantFrom("same", "edited", "edited", "low", "claims", "moved", "model"),
    }),
  },
  { weight: 2, arbitrary: fc.record({ op: fc.constant("gone" as const), n }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("doubt" as const), n }) },
  {
    weight: 2,
    arbitrary: fc.record({ op: fc.constant("tries" as const), n, promote: fc.boolean() }),
  },
  {
    weight: 8,
    arbitrary: fc.record({
      op: fc.constant("adopt" as const),
      full: fc.integer({ min: 0, max: 5 }).map((x) => x === 0),
    }),
  },
  {
    weight: 6,
    arbitrary: fc.record({
      op: fc.constant("read" as const),
      who: fc.constantFrom("omar" as const, "sam" as const, "eve" as const),
      words: fc.array(word, { maxLength: 2 }),
      before: fc.boolean(),
      byId: fc.option(n, { freq: 5 }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("retain" as const) }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant("process" as const) }) },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant("damage" as const),
      how: fc.constantFrom("head" as const, "part" as const, "lost" as const, "text" as const),
    }),
  },
);

/** A history: records to begin with, then steps, with an offboarding somewhere in some. */
const arbHistory: fc.Arbitrary<Op[]> = fc
  .tuple(
    fc.array(arbOp, { minLength: 20, maxLength: 45, size: "max" }),
    fc.option(fc.nat({ max: 44 }), { freq: 3 }),
  )
  .map(([ops, erase]) => {
    const begin: Op[] = [1, 2, 3, 4].map((k) => ({ op: "store", n: k, word: k % 3, as: "edited" }));
    const all: Op[] = [...begin, { op: "adopt", full: false }, ...ops];
    if (erase !== null) all.splice(Math.min(erase + 5, all.length), 0, { op: "erase" });
    return all;
  });

const clock = (step: number) =>
  new Date(Date.parse("2026-10-25T12:00:00Z") + step * 60_000).toISOString();

/** What a history met, so the test is not true of nothing. */
interface Seen {
  skipped: number;
  allowed: number;
  denied: number;
  refused: number;
  retired: number;
  evicted: number;
  erased: number;
  hits: number;
  damaged: number;
}

/** The record under `n` a store edit puts there: what the store holds, else a new one. */
async function edited(side: Side, o: Extract<Op, { op: "store" }>): Promise<MemoryItem> {
  const key = id(o.n);
  const held = await side.store.read({ adapter: side.store.name, key });
  const base = held ?? item(o.n, { scope: OMAR, content: `${WORDS[o.word]} note` });
  if (o.as === "same") return base;
  const next = { ...base, content: `${WORDS[o.word]} edited ${o.n}` } as MemoryItem;
  if (o.as === "low") return { ...next, confidence: 0.1 };
  if (o.as === "claims") return { ...next, grants: [{ to: "person:eve", mode: "read" }] };
  if (o.as === "moved") return { ...base, scope: base.scope === OMAR ? TEAM : OMAR };
  if (o.as === "model") return { ...next, provenance: { ...next.provenance, kind: "model" } };
  return next;
}

async function step(side: Side, o: Op, at: string, adoptedView: boolean): Promise<unknown> {
  const { deps, store } = side;
  const plane = createPlane(deps);
  const failed = (e: unknown) => ({ error: (e as Error).name });
  const adopt = async (full: boolean) => {
    if (side.survey === undefined) return { report: await adoptBefore(deps, omar, OMAR, at) };
    let view: StoreView | undefined;
    const report = await adoptStoreItems(deps, omar, OMAR, at, {
      ...(full ? { check: { kind: "whole" } } : { check: { kind: "none" } }),
      onView: (v) => {
        view = v;
      },
    });
    return { report, view };
  };
  switch (o.op) {
    case "write": {
      const held = (await store.read({ adapter: store.name, key: id(o.n) })) as
        | MemoryItem
        | undefined;
      const { event } = await plane.write(
        omar,
        item(o.n, {
          scope: o.team ? TEAM : OMAR,
          content: `${WORDS[o.word]} note ${o.n}`,
          version: (held?.version ?? 0) + 1,
          ...(o.ttl ? { ttl: 300, valid_from: at } : {}),
        }),
        at,
      );
      return event.decision;
    }
    case "grant":
      return changeGrants(
        deps,
        omar,
        id(o.n),
        { [o.add ? "add" : "remove"]: [{ to: "person:eve", mode: "read" }] },
        at,
      ).then((r) => r.decision, failed);
    case "store":
      return void (await store.write(await edited(side, o)));
    case "gone":
      return store.delete({ adapter: store.name, key: id(o.n) });
    case "tries": {
      const mine = item(o.n, { scope: OMAR, owner: "person:eve", content: "another's words" });
      const r = o.promote
        ? await plane.promote(READERS.eve, id(o.n), "org", at)
        : await plane.write(READERS.eve, mine, at);
      expect(r.event.decision).toBe("deny");
      return r.event.reason;
    }
    case "doubt":
      return void side.survey?.stamps.delete(id(o.n));
    case "adopt":
      return (await adopt(o.full)).report;
    case "read": {
      const view = o.before ? (await adopt(false)).view : undefined;
      const reader = READERS[o.who];
      const query = {
        at,
        text: o.words.map((w) => WORDS[w]).join(" "),
        ...(view === undefined || !adoptedView ? {} : { store: view }),
      };
      const r =
        o.byId === null
          ? await plane.read(reader, query)
          : await plane.readById(reader, id(o.byId), { at });
      return { items: r.items, explanations: r.explanations, filtered: r.filtered, event: r.event };
    }
    case "retain":
      return plane.retain(omar, OMAR, at);
    case "erase": {
      const r = await offboard(deps, omar, { person: OMAR, roles: [] }, at);
      return { decision: r.decision, erased: r.erased, not_reached: r.not_reached };
    }
    case "process":
      if (side.survey !== undefined) side.deps = { ...deps, db: another(side.base) };
      return undefined;
    case "damage": {
      if (side.survey === undefined) return undefined;
      const { base } = side;
      if (o.how === "head") base.exec("DELETE FROM store_marks WHERE part = -1");
      if (o.how === "lost")
        base.exec(
          "DELETE FROM store_marks WHERE part = (SELECT max(part) FROM store_marks WHERE part >= 0)",
        );
      if (o.how === "part")
        base.exec("UPDATE store_marks SET body = replace(body, '4', '6') WHERE part >= 0");
      if (o.how === "text") base.exec("UPDATE store_marks SET body = '{' WHERE part = -1");
      // Another process finds it so.
      side.deps = { ...deps, db: another(base) };
      return undefined;
    }
  }
}

async function run(backend: Backend, ops: readonly Op[], seen: Seen, views: boolean) {
  const before = open(backend, false);
  const after = open(backend, true);
  try {
    for (const [i, o] of ops.entries()) {
      const at = clock(i);
      const asWas = await step(before, o, at, views);
      const now = await step(after, o, at, views);
      expect(now, `step ${i} ${JSON.stringify(o)}`).toEqual(asWas);
      expect(allEvents(after.base), `the log after step ${i} ${JSON.stringify(o)}`).toEqual(
        allEvents(before.base),
      );
      if (o.op === "adopt") {
        const r = now as AdoptReport;
        const read = after.survey?.reads.splice(0).flat().length ?? 0;
        const held = after.survey?.stamps.size ?? 0;
        if (!o.full && held > 0 && read < held) seen.skipped++;
        seen.allowed += r.allowed;
        seen.denied += r.denied;
        seen.refused += r.refused;
        // Every record is in one count, and each refusal is named (fewer than the report's fifty here).
        expect(r.allowed + r.denied + r.unchanged + r.refused).toBeLessThanOrEqual(r.listed);
        expect(r.refusals).toHaveLength(r.refused);
        expect(Object.values(r.refused_by_rule).reduce((n, m) => n + m, 0)).toBe(r.refused);
        seen.retired += r.retired;
      }
      if (o.op === "read" && o.words.length > 0)
        seen.hits += (now as { items: unknown[] }).items.length;
      if (o.op === "erase") seen.erased++;
      if (o.op === "damage") seen.damaged++;
    }
    seen.evicted += allEvents(before.base).filter((e) => e.op === "evict").length;
  } finally {
    before.base.close();
    after.base.close();
  }
}

forEachBackend((backend) => {
  describe(`an adoption over marks is the adoption it was, on ${backend.name}`, () => {
    for (const views of [true, false]) {
      const name = `over random histories, reads ${views ? "given the adoption's view" : "that look at the store themselves"}`;
      test(name, async () => {
        const seen: Seen = {
          skipped: 0,
          allowed: 0,
          denied: 0,
          refused: 0,
          retired: 0,
          evicted: 0,
          erased: 0,
          hits: 0,
          damaged: 0,
        };
        await fc.assert(
          fc.asyncProperty(arbHistory, (ops) => run(backend, ops, seen, views)),
          { numRuns: backend.runs(RUNS), seed: seedFor(`${backend.name} ${name}`) },
        );
        for (const [what, count] of Object.entries(seen))
          expect(count, `${what}: ${JSON.stringify(seen)}`).toBeGreaterThan(0);
      }, 900_000);
    }
  });
});
