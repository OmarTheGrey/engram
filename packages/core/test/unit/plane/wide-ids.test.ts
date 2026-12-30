// Card GV72: an ordinary id outside the basic plane, an emoji or a rare Han
// character, is written as two code units. The holders a grant may name
// someone by are the prefixes of their id, and cutting between the two units
// makes half a character, which Postgres takes in no JSON text: every guard
// and read of such a person failed there. The prefixes are of whole
// characters. Asked through every read that seeks grants, on each backend,
// with a grant to the id and one to a pattern that ends at such a character.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { grantHolders } from "../../../src/items.ts";
import { type Actor, createPlane } from "../../../src/plane.ts";
import { grantMatches } from "../../../src/policy/evaluate.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const actor = (who: string, ...more: string[]): Actor => ({
  id: who,
  level: "person",
  memberships: more,
  source: "user",
});
/** Each id, a prefix a pattern names it by, and another id that shares its first code unit. */
const WIDE: [string, string, string, string][] = [
  ["an emoji", "person:\u{1f600}", "person:\u{1f600}", "person:\u{1f601}"],
  ["an emoji inside", "person:mo\u{1f600}na", "person:mo\u{1f600}", "person:mo\u{1f601}na"],
  ["a rare Han character", "person:\u{20bb7}\u91ce", "person:\u{20bb7}", "person:\u{20bb8}\u91ce"],
  [
    "joined emoji",
    "person:\u{1f469}\u200d\u{1f52c}",
    "person:\u{1f469}\u200d",
    "person:\u{1f468}\u200d\u{1f52c}",
  ],
  ["a combining mark", "person:e\u0301lise", "person:e", "person:o\u0301lise"],
];

test("a person's holders are the prefixes of whole characters of their id", () => {
  for (const [, who] of WIDE) {
    const holders = grantHolders(testPolicy(), actor(who));
    expect(holders.every((h) => h.isWellFormed())).toBe(true);
    expect(holders).toHaveLength([...who].length + 2);
  }
  // A plain id keeps exactly the holders it had, in their order.
  expect(grantHolders(testPolicy(), actor("a:bc"))).toEqual([
    "a:bc",
    "*",
    "a*",
    "a:*",
    "a:b*",
    "a:bc*",
  ]);
  // A pattern cut inside a character, which an older log may hold, names no one.
  expect(grantMatches("person:\ud83d*", "person:\u{1f600}")).toBe(false);
  expect(grantMatches("person:\u{1f600}*", "person:\u{1f600}na")).toBe(true);
});

forEachBackend((backend) => {
  describe(`an id outside the basic plane, on ${backend.name}`, () => {
    for (const index of [true, false])
      for (const [name, who, prefix, near] of WIDE)
        test(`${name}${index ? ", on the text index" : ""}: read, guarded and granted as any other`, async () => {
          const db = backend.open();
          migrate(db);
          let n = 0;
          const plane = createPlane({
            db,
            adapter: createFakeAdapter({ search: false }),
            policy: testPolicy(),
            newId: () => id(900_000 + ++n),
            ...(index ? { retrieval: { pipeline: "index" as const } } : {}),
          });
          const writer = actor("person:w", "team:x", "team:far");
          const put = async (k: number, scope: string, to?: string, owner = writer) => {
            const grants =
              to === undefined
                ? []
                : [{ to, class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" }];
            const over = { owner: owner.id, scope, grants, content: "amber" };
            const { event } = await plane.write(owner, item(k, over as Partial<MemoryItem>), AT);
            expect(event.decision, event.reason).toBe("allow");
          };
          const wide = actor(who, "team:x");
          await put(1, "team:far", who);
          await put(2, "team:far", `${prefix}*`);
          await put(3, "team:x", undefined, wide);
          await put(4, "team:far", near);
          await put(5, "team:far", "person:other");

          const mine = [id(1), id(2), id(3)];
          const all = [1, 2, 3, 4, 5].map(id);
          const ids = (r: { items: readonly MemoryItem[] }) => r.items.map((i) => i.id).sort();
          const ask = { question: "amber", k: 20, at: AT };
          expect(ids(await plane.guard(wide, ask))).toEqual(mine);
          expect(ids(await plane.read(wide, { text: "amber", at: AT }))).toEqual(mine);
          for (const one of all)
            expect(ids(await plane.readById(wide, one, { at: AT }))).toEqual(
              mine.includes(one) ? [one] : [],
            );
          expect(ids(await plane.guard(wide, { ...ask, candidates: all }))).toEqual(mine);
          // In an audience, and viewed as, by one who reads all of it.
          expect(ids(await plane.guard(writer, { ...ask, audience: [wide] }))).toEqual(mine);
          const viewed = await plane.viewAs(writer, { actor: wide, question: "amber", at: AT });
          expect(viewed.rows.map((r) => r.item.id).sort()).toEqual(mine);
          expect((await plane.listScopes(wide, AT)).scopes.map((s) => s.scope)).toEqual([
            "team:far",
            "team:x",
          ]);
          expect(JSON.stringify(await plane.whoCanReadItem(writer, id(1), AT))).toContain(who);
          // Once the log holds a withhold, the grants are sought by it too.
          const owner = actor("person:w", "person:w", "team:x", "team:far");
          expect((await plane.withhold(owner, { facet: "tone" }, AT)).decision).toBe("allow");
          expect(ids(await plane.guard(wide, ask))).toEqual(mine);
          expect(ids(await plane.read(wide, { text: "amber", at: AT }))).toEqual(mine);
        }, 60_000);
  });
});
