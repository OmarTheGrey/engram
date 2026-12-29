// Card GV59d2: two principals a database cannot tell apart, at the approval
// queue (card GV59d1's one-in-sql.test.ts is the same of the guard). A lone
// surrogate in a parameter or a column is U+FFFD to a database, so
// `person:a\ud83d` and `person:a\ufffd` are one value in SQL. Whose an item
// is, who wrote it, whom a grant names, who may approve and who asked are
// decided on the true record, in JavaScript: every answer and every event is
// that of the code before the card (test/helpers/approvals-before), which
// read no column. On SQLite and embedded Postgres, sealed and not, each of
// the two in either part.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { currentItems } from "../../../src/events.ts";
import { itemEvents } from "../../../src/plane/item-events.ts";
import { withholdLookup } from "../../../src/plane/withheld.ts";
import { type Actor, createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { visibleEvents } from "../../../src/visible.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import * as before from "../../helpers/approvals-before/approvals.ts";
import { promote as promoteBefore } from "../../helpers/approvals-before/promote.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const actor = (who: string, more: string[] = ["team:x"]): Actor => ({
  id: who,
  level: "person",
  memberships: [who, ...more],
  source: "user",
});
const LONE = "person:a\ud83d";
const MARK = "person:a\ufffd";
const WRITER = actor("person:w");
const DANA = actor("person:dana");
const POLICY: Policy = (() => {
  const base = testPolicy({
    sensitivity: {
      categories: ["general"],
      clearance: [{ reader: "person", reach: { general: "private" } }],
    },
  });
  return { ...base, write: base.write.map((r) => ({ ...r, requires_review: true })) };
})();

function open(backend: Backend, shred: boolean, old: boolean) {
  const db = backend.open();
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter({ search: false }),
    policy: shred ? { ...POLICY, erasure: { mode: "shred" } } : POLICY,
    newId: () => id(900_000 + ++n),
    ...(shred ? { keyProvider: fakeKeyProvider({ seed: "approvals-one-in-sql" }) } : {}),
  };
  const plane = createPlane(deps);
  return {
    deps,
    plane,
    list: (a: Actor) => (old ? before.approvals(deps, a, AT) : plane.approvals(a, AT)),
    approve: (a: Actor, k: number) =>
      old
        ? promoteBefore(deps, a, id(k), "team:x", AT, { review: true })
        : plane.promote(a, id(k), "team:x", AT, { review: true }),
  };
}

forEachBackend((backend) => {
  describe("two principals that are one in SQL", () => {
    for (const [name, one, other] of [
      ["the lone surrogate's part, and U+FFFD beside it", LONE, MARK],
      ["U+FFFD's part, and the lone surrogate beside it", MARK, LONE],
    ] as const)
      for (const shred of [false, true])
        test(`${name}${shred ? ", sealed" : ""}: the queue and its acts tell them apart`, async () => {
          const said: string[][] = [];
          for (const old of [false, true]) {
            const log = open(backend, shred, old);
            const out: string[] = [];
            const tell = async (what: string, call: Promise<unknown>) =>
              out.push(`${what}: ${JSON.stringify(await call)}`);
            const put = async (by: Actor, k: number, over: Record<string, unknown>) => {
              const it = item(k, { scope: "team:x", owner: by.id, ...over } as Partial<MemoryItem>);
              const { event } = await log.plane.write(by, it, AT);
              expect(event.decision, event.reason).toBe("allow");
            };
            const [mine, theirs] = [actor(one), actor(other)];
            // The writer's item, rewritten by one: an author of it, who may not approve it.
            await put(WRITER, 1, { content: "first" });
            await put(mine, 1, { content: "second", version: 2, owner: WRITER.id });
            // One's own, above the clearance either has of another's, and one that has left the team.
            const label = { sensitivity: "sensitive", category: "general", schema_version: 2 };
            await put(mine, 2, label);
            await put(mine, 3, label);
            const far = actor(one, ["team:x", "team:far"]);
            await put(far, 3, { ...label, scope: "team:far" });
            // One the writer grants to one alone, where neither is a member.
            const grants = [
              { to: one, class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" },
            ];
            await put(actor(WRITER.id, ["team:far"]), 4, { scope: "team:far", grants });
            await tell("one asks", log.plane.askPerson(mine, DANA.id, "which team owns it?", AT));
            await tell("the other asks", log.plane.askPerson(theirs, DANA.id, "and when?", AT));
            for (const who of [mine, theirs, WRITER, DANA]) await tell("list", log.list(who));
            for (const k of [2, 3, 4, 1])
              for (const who of [mine, theirs]) await tell(`approve ${k}`, log.approve(who, k));
            for (const who of [mine, theirs]) await tell("list", log.list(who));
            said.push([...out, ...log.plane.events().map((e) => JSON.stringify(e))]);
            if (old) continue;
            const own = await log.plane.approvals(theirs, AT);
            expect(new Set(own.map((r) => r.item_id))).toEqual(new Set([id(1)]));
            // One item's timeline is the whole one's events of it, for each of them.
            const events = log.plane.events();
            const items = new Map(currentItems(log.deps.db).map((i) => [i.id, i]));
            const view = {
              policy: log.deps.policy,
              at: AT,
              current: (x: string) => items.get(x),
              withheld: withholdLookup(log.deps.db, AT, log.deps.policy),
            };
            for (const who of [mine, theirs]) {
              const seen = visibleEvents(who, events, view);
              for (const k of [1, 2, 3, 4])
                expect(itemEvents(log.deps, who, id(k), AT)).toEqual(
                  seen.filter((e) => e.item_id === id(k)),
                );
            }
          }
          expect(said[0]).toEqual(said[1]);
        });
  });
});
