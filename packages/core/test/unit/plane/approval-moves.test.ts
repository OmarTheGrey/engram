// Card GV59d2's review: the approval queue of an item that moved, by hand.
// Each answer is compared with the code before the card
// (test/helpers/approvals-before), on SQLite and embedded Postgres.
//
// 1. A request that was denied where its item went is not shown as approved
//    because another item, naming it as its source, was approved since.
// 2. An item its owner withholds by a facet, moved into the owner's own scope
//    while its request waited, is shown to no one else, sealed or not.
// 3. Text a database's JSON reader refuses (db/stored-json.ts), in a content,
//    a reference or a refusal's note, stops no list and no act.
// 4. The last approver of two on two handles: one approval lands, and none
//    after a refusal, a rewrite or an expiry the other handle made meanwhile.

import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { itemEvents } from "../../../src/plane/item-events.ts";
import { type Actor, createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import * as before from "../../helpers/approvals-before/approvals.ts";
import { writtenBefore } from "../../helpers/older-log.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const user = (name: string, ...more: string[]): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, "team:platform", ...more],
  source: "user",
});
const [OMAR, ADA, LEA] = [
  user("omar", "role:lead"),
  user("ada", "role:lead"),
  user("lea", "role:lead"),
];
const [DANA, BOB] = [user("dana"), user("bob")];
const POLICY: Policy = (() => {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((r) => ({ ...r, requires_review: r.scope === "team" })),
    approval: {
      routes: [{ scope: "team", approvers: ["role:lead", "person:bob"], expires_after: 1_000_000 }],
    },
  } as Policy;
})();

function planeOn(db: Db, from: number, shred = false) {
  let n = from;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: shred ? { ...POLICY, erasure: { mode: "shred" } } : POLICY,
    newId: () => id(++n),
    ...(shred ? { keyProvider: fakeKeyProvider({ seed: "gv59d2-moves" }) } : {}),
  };
  return { deps, plane: createPlane(deps) };
}
const allowed = async (act: Promise<{ event: { decision: string; reason: string } }>) => {
  const { event } = await act;
  expect(event.decision, event.reason).toBe("allow");
};

forEachBackend((backend) => {
  const opened = (shred = false) => {
    const db = backend.open();
    migrate(db);
    return { db, ...planeOn(db, 900_000, shred) };
  };

  test("a request denied where its item went is not told as approved", async () => {
    const { deps, plane } = opened();
    const write = (n: number, scope: string, version: number, over: Partial<MemoryItem> = {}) =>
      allowed(plane.write(OMAR, item(n, { scope, version, owner: OMAR.id, ...over } as never), AT));
    await write(1, "team:platform", 1);
    await write(1, "role:lead", 1);
    await write(1, "role:lead", 2, { content: "rewritten" });
    await write(2, "team:platform", 1, { lineage: [id(1)], content: "another" });
    await allowed(plane.promote(ADA, id(2), "team:platform", AT, { review: true }));
    for (const reader of [BOB, ADA, OMAR]) {
      const list = await plane.approvals(reader, AT);
      expect(list).toEqual(await before.approvals(deps, reader, AT));
      expect(await plane.approvals(reader, AT, [id(1)])).toEqual(
        list.filter((r) => r.item_id === id(1)),
      );
    }
    expect((await plane.approvals(BOB, AT))[0]).toMatchObject({ item_id: id(1), state: "denied" });
  });

  for (const shred of [false, true])
    for (const version of [1, 2])
      test(`an item withheld by its facet and moved home is shown to no one else (version ${version}${shred ? ", sealed" : ""})`, async () => {
        const { deps, plane } = opened(shred);
        const content = { facet: "tone", key: "register", value: "formal" };
        const at = (scope: string, v: number) =>
          allowed(plane.write(DANA, item(1, { scope, owner: DANA.id, content, version: v }), AT));
        await at("team:platform", 1);
        await allowed(plane.withhold(DANA, { facet: "tone" }, AT) as never);
        await at(DANA.id, version);
        for (const reader of [BOB, ADA, user("sam", DANA.id)]) {
          expect(await plane.approvals(reader, AT)).toEqual([]);
          expect(await plane.approvals(reader, AT, [id(1)])).toEqual([]);
          expect(await before.approvals(deps, reader, AT)).toEqual([]);
        }
        expect(await plane.approvals(DANA, AT)).toEqual(await before.approvals(deps, DANA, AT));
        expect(await plane.approvals(DANA, AT)).toHaveLength(1);
      });

  for (const shred of [false, true])
    test(`text a JSON reader refuses stops no list and no act${shred ? ", under shred" : ""}`, async () => {
      const { deps, plane } = opened(shred);
      // Content nested so deep only an older log holds (card GV72).
      const put = async (it: MemoryItem) => {
        if (typeof it.content === "string") await allowed(plane.write(DANA, it, AT));
        else writtenBefore(deps.db, deps.newId, { ...it, status: "candidate" }, DANA.id);
      };
      // Past the thousand levels SQLite reads, and no deeper than the event's own schema can be checked.
      let deep: unknown = "end";
      for (let k = 0; k < 1_005; k++) deep = { in: deep };
      const odd = [
        ...[
          "\ud83d",
          "\udc00 alone",
          "a\u0000b",
          "C:\\users\\u0000",
          "\\",
          '\\"status":"candidate"',
        ],
        { deep },
      ] as MemoryItem["content"][];
      await allowed(plane.withhold(DANA, { facet: "tone" }, AT) as never);
      for (const [i, text] of odd.entries()) {
        const n = 10 * (i + 1);
        const own = { owner: DANA.id, scope: "team:platform" };
        const note = typeof text === "string" ? text : "deep";
        await put(item(n, { ...own, content: text }));
        const ref = `doc/${note}`;
        const provenance = { ...item(1).provenance, ref };
        await allowed(plane.write(DANA, item(n + 1, { ...own, provenance }), AT));
        await allowed(plane.write(DANA, item(n + 2, { ...own, lineage: [id(n)] }), AT));
        await allowed(plane.refuse(BOB, id(n + 1), `no: ${note}`, AT) as never);
        await allowed(plane.promote(BOB, id(n + 2), "team:platform", AT, { review: true }));
        // And one that leaves the team with its request open.
        await put(item(n + 3, { ...own, content: text }));
        await put(item(n + 3, { ...own, scope: DANA.id, content: text }));
      }
      for (const reader of [BOB, DANA, user("sam", DANA.id)]) {
        const list = await plane.approvals(reader, AT);
        expect(list).toEqual(await before.approvals(deps, reader, AT));
        expect(new Set(list.map((r) => r.state))).toEqual(
          new Set(["approved", "denied", "pending"]),
        );
        for (const n of [10, 11, 13]) itemEvents(deps, reader, id(n), AT);
      }
    }, 60_000);

  describe("two handles at one request", () => {
    const LATE = "2027-01-25T12:00:00Z";
    const acts: Record<string, (p: ReturnType<typeof planeOn>["plane"]) => Promise<unknown>> = {
      approves: (p) =>
        p.promote(LEA, id(1), "team:platform", AT, { review: true, reviewedVersion: 1 }),
      refuses: (p) => p.refuse(LEA, id(1), "no", AT),
      rewrites: (p) =>
        p.write(OMAR, item(1, { scope: "team:platform", version: 2, content: "other" }), AT),
      expires: (p) => p.expireRequests(LEA, "team:platform", LATE),
    };
    for (const [what, act] of Object.entries(acts))
      test(`an approval decided before the other handle ${what} it is refused`, async () => {
        const [a, b] = backend.pair();
        migrate(a);
        const [first, second] = [planeOn(a, 900_000), planeOn(b, 950_000)];
        const store = first.deps.adapter;
        second.deps.adapter = store;
        let meanwhile: (() => Promise<unknown>) | undefined;
        first.deps.adapter = {
          ...store,
          write: async (i: MemoryItem) => {
            const ref = await store.write(i);
            const now = meanwhile;
            meanwhile = undefined;
            await now?.();
            return ref;
          },
        };
        await allowed(first.plane.write(OMAR, item(1, { scope: "team:platform" }), AT));
        meanwhile = () => act(second.plane);
        const mine = { review: true, reviewedVersion: 1 };
        const r = await first.plane.promote(ADA, id(1), "team:platform", AT, mine);
        expect(r.decision, r.event.reason).toBe("deny");
        const landed = first.plane
          .events()
          .filter((e) => e.op === "promote" && e.decision === "allow");
        expect(landed).toHaveLength(what === "approves" ? 1 : 0);
        a.close();
        b.close();
      });
  });
});
