// Card GV59d1's counted budgets: what a guard on the text index asks of the
// log, by statements run, rows returned and bodies parsed, never by a clock.
// On SQLite and embedded Postgres, at two sizes ten times apart:
//
// 1. An asker's first guard, its next, and the one after a write (its own
//    scope's, or one it cannot reach) cost the same, whatever its scopes hold:
//    a fixed number of statements, and a row for each match, each item
//    returned and each partition it reads.
// 2. A match beyond those returned is one row and no body; an item granted to
//    the asker is one row and one body when it holds a word of the question,
//    and neither when it does not, its grant live or ended.
// 3. A withhold in force, another's or the asker's own, costs nothing.
// 4. Nor do the ids a returned item's lineage names, in reach but for a row
//    each, held out of reach or never held (hidden-work.test.ts holds the pair
//    of logs to it; this file first expected a statement more for a lineage,
//    which told an asker that one was hidden).
// 5. The planted regression: the guard as it was before the card
//    (test/helpers/guard-before), and one that reads every match whole, each
//    break the budget they are held to.
import { createFakeAdapter } from "@engram/adapters";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { countingDb } from "../../../bench/count.ts";
import type { Db } from "../../../src/db/db.ts";
import { appendEvent } from "../../../src/events.ts";
import { type Actor, createPlane, type GuardQuery, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { guard as guardBefore } from "../../helpers/guard-before/guard.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const work = vi.hoisted(() => ({ parsed: 0 }));
vi.mock("../../../src/crypto/sealed.ts", async (original) => {
  const m = await original<typeof import("../../../src/crypto/sealed.ts")>();
  return {
    ...m,
    parseItem: (...a: Parameters<typeof m.parseItem>) => {
      work.parsed++;
      return m.parseItem(...a);
    },
  };
});
beforeEach(() => {
  work.parsed = 0;
});

const WRITER = "person:w";
const ASKER: Actor = {
  id: "person:a",
  level: "person",
  memberships: ["person:a", "team:x", "team:y"],
  source: "user",
};
const K = 5;
const MATCHES = 12;
const GRANT = {
  to: ASKER.id,
  class: "semantic" as const,
  mode: "read" as const,
  expires: "2027-06-01T00:00:00Z",
};

/** The statements a guard runs when it returns K items, whatever the log holds: an explanation a statement, or on Postgres all in one (card GV59g). */
const statementsOn = (backend: Backend) => 14 + (backend.name === "postgres" ? 1 : K);
/** The rows it is returned beside its matches, the items it returns and the granted ones that match. */
const FIXED_ROWS = 8;

function plant(db: Db, items: readonly MemoryItem[]): void {
  db.transaction(() => {
    for (const it of items)
      appendEvent(db, {
        id: id(800_000 + Number(it.id.slice(-6))),
        ts: "2026-10-02T00:00:00Z",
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
}

interface Shape {
  /** Items in the asker's two teams that match nothing. */
  bulk: number;
  matches?: number;
  /** Items granted to the asker that match nothing, half of the grants ended. */
  granted?: number;
  /** Items granted to the asker that match. */
  grantedMatches?: number;
  /** Items of another person's scope granted to the asker; that person withholds one. */
  held?: number;
  lineage?: readonly string[];
}

/** A log of `s`, a guard over it by either path, and what one call of it costs. */
function world(backend: Backend, s: Shape) {
  const raw = backend.migrated();
  const items: MemoryItem[] = [];
  let n = 0;
  const add = (over: Partial<MemoryItem>) =>
    items.push(item(++n, { owner: WRITER, ...over } as Partial<MemoryItem>));
  for (let i = 0; i < (s.matches ?? MATCHES); i++)
    add({
      scope: i % 2 === 0 ? "team:x" : "team:y",
      content: `amber note ${i}`,
      lineage: [...(s.lineage ?? [])],
    });
  for (let i = 0; i < s.bulk; i++)
    add({ scope: i % 2 === 0 ? "team:x" : "team:y", content: `other note ${i}` });
  for (let i = 0; i < (s.granted ?? 0); i++)
    add({
      scope: "team:far",
      content: `other far note ${i}`,
      grants: [i % 2 === 0 ? GRANT : { ...GRANT, expires: "2026-10-03T00:00:00Z" }],
    });
  for (let i = 0; i < (s.grantedMatches ?? 0); i++)
    add({ scope: "team:far", content: `amber far note ${i}`, grants: [GRANT] });
  for (let i = 0; i < (s.held ?? 0); i++)
    add({ scope: "person:h", owner: "person:h", content: `other held ${i}`, grants: [GRANT] });
  plant(raw, items);
  const counted = countingDb(raw);
  let ids = 0;
  const deps: PlaneDeps = {
    db: counted.db,
    adapter: createFakeAdapter({ search: false }),
    policy: testPolicy(),
    newId: () => id(900_000 + ++ids),
    retrieval: { pipeline: "index" },
  };
  const plane = createPlane(deps);
  const query: GuardQuery = { question: "amber", k: K, at: AT };
  return {
    raw,
    plane,
    first: items.length + 1,
    async cost(how: "now" | "before" = "now") {
      counted.reset();
      work.parsed = 0;
      const g = await (how === "now" ? plane.guard(ASKER, query) : guardBefore(deps, ASKER, query));
      expect(g.items.length).toBe(Math.min(K, s.matches ?? MATCHES));
      const { statements, rows } = counted.counts();
      return { statements, rows, bodies: work.parsed };
    },
  };
}
type Cost = { statements: number; rows: number; bodies: number };

/** The budget: exact, so a statement or a row more fails it, and one fewer says to lower it. */
function budget(
  backend: Backend,
  cost: Cost,
  of: { matches?: number; granted?: number } = {},
): void {
  const granted = of.granted ?? 0;
  expect(cost).toEqual({
    statements: statementsOn(backend),
    rows: FIXED_ROWS + (of.matches ?? MATCHES) + K + granted,
    bodies: K + granted,
  });
}

/** An item written by another, in a team the asker reads or in one it does not. */
const written = (w: ReturnType<typeof world>, scope: string) =>
  plant(w.raw, [item(w.first, { scope, owner: WRITER, content: "other late note" })]);

forEachBackend((backend) => {
  const within = (cost: Cost, of?: { matches?: number; granted?: number }) =>
    budget(backend, cost, of);
  describe(`what a guard costs, on ${backend.name}`, () => {
    for (const bulk of [60, 600])
      test(`first, repeated and after a write, with ${bulk} items it does not match in reach`, async () => {
        const w = world(backend, { bulk });
        within(await w.cost());
        within(await w.cost());
        written(w, "team:nobody");
        within(await w.cost());
        w.raw.close();
        const own = world(backend, { bulk });
        await own.cost();
        written(own, "team:x");
        within(await own.cost());
        own.raw.close();
      }, 120_000);

    test("a match not returned is a row and no body; a granted item that matches a row and a body, another nothing", async () => {
      const many = world(backend, { bulk: 60, matches: 90 });
      within(await many.cost(), { matches: 90 });
      many.raw.close();
      const idle = world(backend, { bulk: 60, granted: 300 });
      within(await idle.cost());
      idle.raw.close();
      const granted = world(backend, { bulk: 60, granted: 300, grantedMatches: 30 });
      within(await granted.cost(), { granted: 30 });
      granted.raw.close();
    }, 120_000);

    test("a withhold in force costs nothing, another's or the asker's own", async () => {
      for (const bulk of [60, 600]) {
        const w = world(backend, { bulk, held: 4 });
        const set = await w.plane.withhold(
          { id: "person:h", level: "person", memberships: ["person:h"], source: "user" },
          { item_id: id(MATCHES + bulk + 1) },
          AT,
        );
        expect(set.event.decision, set.event.reason).toBe("allow");
        within(await w.cost());
        const own = Array.from({ length: bulk }, (_, i) =>
          item(700_000 + i, { scope: ASKER.id, owner: ASKER.id, content: `other own note ${i}` }),
        );
        plant(w.raw, own);
        for (const target of [{ item_id: id(700_000) }, { facet: "projects" }]) {
          const mine = await w.plane.withhold(ASKER, target, AT);
          expect(mine.event.decision, mine.event.reason).toBe("allow");
        }
        // One row more: the asker's scope now holds a class and status.
        const cost = await w.cost();
        within({ ...cost, rows: cost.rows - 1 });
        w.raw.close();
      }
    }, 120_000);

    test("a lineage's ids cost nothing, held out of reach or never held", async () => {
      const ids = [id(700_001), id(700_002), id(700_003)];
      const never = world(backend, { bulk: 60, lineage: ids });
      const cost = await never.cost();
      never.raw.close();
      within(cost);
      const hidden = world(backend, { bulk: 60, lineage: ids });
      plant(
        hidden.raw,
        [700_001, 700_002, 700_003].map((n) =>
          item(n, { scope: "team:nobody", owner: WRITER, content: "amber hidden" }),
        ),
      );
      expect(await hidden.cost()).toEqual(cost);
      hidden.raw.close();
    }, 120_000);

    test("planted: the guard before the card breaks each budget", async () => {
      const small = world(backend, { bulk: 60 });
      const large = world(backend, { bulk: 600 });
      // Its first guard and the one after a write read the reach; the next one
      // reads every match whole.
      const costs = [await small.cost("before"), await large.cost("before")] as [Cost, Cost];
      expect(costs[1].rows - costs[0].rows).toBe(540);
      for (const c of costs) expect(() => within(c)).toThrow();
      const again = await large.cost("before");
      expect(() => within(again)).toThrow();
      expect(again.bodies).toBe(MATCHES);
      written(large, "team:nobody");
      expect((await large.cost("before")).rows).toBeGreaterThan(600);
      small.raw.close();
      large.raw.close();
    }, 120_000);
  });
});
