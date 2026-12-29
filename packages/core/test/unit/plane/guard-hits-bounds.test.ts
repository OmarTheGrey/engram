// Card GV59d1: the two bounds on how a guard matches the items its asker is
// granted outside its scopes (plane/hits.ts), at sizes the random comparison
// (test/property/guard-hits.test.ts) does not draw. On SQLite and embedded
// Postgres:
//
// 1. A deadline bounds how many are matched, and a guard that leaves some out
//    says it is cut; with time enough, or no deadline, it matches them all.
// 2. A question of more words than are sought in the stored bodies finds what
//    the guard before the card found.
// 3. A withhold ends at its instant, to the fraction of a second, for a member
//    of its person's scope and for one granted the item alike.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { appendEvent } from "../../../src/events.ts";
import { GRANTS_EXAMINED_MIN, grantsExamined } from "../../../src/plane/hits.ts";
import { type Actor, createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { guard as guardBefore } from "../../helpers/guard-before/guard.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const ASKER: Actor = {
  id: "person:a",
  level: "person",
  memberships: ["person:a", "team:x"],
  source: "user",
};
const granted = (n: number, content: string): MemoryItem =>
  item(n, {
    owner: "person:w",
    scope: "team:far",
    content,
    grants: [{ to: ASKER.id, class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" }],
  });

/** A log of `items` and what a plane over it is made of; the timer never moves. */
function world(backend: Backend, items: readonly MemoryItem[]): PlaneDeps {
  const db = backend.open();
  migrate(db);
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
  let n = 0;
  return {
    db,
    adapter: createFakeAdapter({ search: false }),
    policy: testPolicy(),
    newId: () => id(900_000 + ++n),
    retrieval: { pipeline: "index" },
    timer: () => 0,
  };
}

test("the bound is a hundred a millisecond left, in doublings, never below the least", () => {
  expect([0, 5, 9.99, 10, 50, 1000].map(grantsExamined)).toEqual([
    500, 500, 500, 1000, 4000, 64_000,
  ]);
  expect(GRANTS_EXAMINED_MIN).toBe(500);
});

forEachBackend((backend) => {
  describe(`how many granted items a guard matches, on ${backend.name}`, () => {
    test("a deadline leaves some out and says so; with time enough none is", async () => {
      const last = GRANTS_EXAMINED_MIN + 100;
      const plane = createPlane(
        world(
          backend,
          Array.from({ length: last }, (_, i) =>
            granted(i + 1, i + 1 === last ? "the amber note" : `other note ${i}`),
          ),
        ),
      );
      const ask = { question: "amber", at: AT };
      const cut = await plane.guard(ASKER, { ...ask, deadline_ms: 5 });
      expect(cut.items).toEqual([]);
      expect(cut.complete).toBe(false);
      expect(cut.cut).toMatchObject({ rule: "engram/guard/deadline", stage: "fetch" });
      for (const more of [{ deadline_ms: 1000 }, {}]) {
        const all = await plane.guard(ASKER, { ...ask, ...more });
        expect(all.items.map((i) => i.id)).toEqual([id(last)]);
        expect([all.complete, all.cut]).toEqual([true, null]);
      }
    });

    test("a question of sixteen words, and one of seventeen, find what the guard before found", async () => {
      const deps = world(backend, [
        granted(1, "the amber note"),
        granted(2, "un café à midi"),
        granted(3, "nothing here"),
      ]);
      const plane = createPlane(deps);
      const words = Array.from({ length: 15 }, (_, i) => `word${i}`);
      for (const [more, found] of [
        [["amber"], 1],
        [["cafe"], 1],
        [["amber", "cafe"], 2],
      ] as const) {
        const question = [...words, ...more].join(" ");
        const now = await plane.guard(ASKER, { question, at: AT });
        const before = await guardBefore(deps, ASKER, { question, at: AT });
        expect(now.items.length).toBe(found);
        expect([now.items, now.explanations, now.filtered]).toEqual([
          before.items,
          before.explanations,
          before.filtered,
        ]);
      }
    });

    test("a withhold ends at its instant, for a member and for a grantee", async () => {
      const DANA: Actor = {
        id: "person:dana",
        level: "person",
        memberships: ["person:dana"],
        source: "user",
      };
      const of = (n: number, facet: string) =>
        ({
          ...granted(n, ""),
          owner: DANA.id,
          scope: DANA.id,
          content: { facet, key: "k", value: "amber" },
        }) as MemoryItem;
      const deps = world(backend, [of(1, "projects"), of(2, "tone")]);
      const plane = createPlane(deps);
      const until = "2026-10-05T12:00:00.5Z";
      const set = "2026-10-03T00:00:00Z";
      for (const what of [{ facet: "projects" }, { item_id: id(2) }])
        expect((await plane.withhold(DANA, { ...what, until }, set)).decision).toBe("allow");
      const member = { ...ASKER, memberships: [...ASKER.memberships, DANA.id] };
      for (const [at, found] of [
        ["2026-10-05T11:59:59Z", 0],
        ["2026-10-05T12:00:00Z", 0],
        ["2026-10-05T12:00:00.49Z", 0],
        ["2026-10-05T12:00:00.500Z", 2],
        ["2026-10-05T12:00:01Z", 2],
      ] as const)
        for (const reader of [ASKER, member]) {
          const now = await plane.guard(reader, { question: "amber", at });
          const before = await guardBefore(deps, reader, { question: "amber", at });
          expect(now.items.length, at).toBe(found);
          expect([now.items, now.explanations]).toEqual([before.items, before.explanations]);
        }
    });
  });
});
