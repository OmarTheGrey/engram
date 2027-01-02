// Card GV59d2: two principals a database cannot tell apart, at the approval
// queue (card GV59d1's one-in-sql.test.ts is the same of the guard). A lone
// surrogate in a parameter or a column is U+FFFD to a database, so
// `person:a\ud83d` and `person:a\ufffd` are one value in SQL. Neither acts any
// more (card GV72); an older log holds what they did. Whose an item is, who
// wrote it, whom a grant names, who may approve, who asked and who confirmed
// are decided on the true record, in JavaScript: every answer and every event
// is that of the code before the card (test/helpers/approvals-before), which
// read no column. On SQLite and embedded Postgres, sealed and not, each of
// the two in either part.

import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { InvalidCallError } from "../../../src/actor.ts";
import { currentItems } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { verifyProjection } from "../../../src/log/projection-verify.ts";
import { approvalsReady } from "../../../src/plane/approval-events.ts";
import { fillApprovals } from "../../../src/plane/approval-fill.ts";
import { Evidence } from "../../../src/plane/evidence.ts";
import { itemEvents } from "../../../src/plane/item-events.ts";
import { withholdLookup } from "../../../src/plane/withheld.ts";
import { type Actor, createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { visibleEvents } from "../../../src/visible.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import * as before from "../../helpers/approvals-before/approvals.ts";
import { promote as promoteBefore } from "../../helpers/approvals-before/promote.ts";
import { namedBefore, writtenBefore } from "../../helpers/older-log.ts";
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
const SAM = actor("person:sam", ["team:x", "team:far"]);
/** Under which the two act, before the log is made an older one (helpers/older-log.ts). */
const STANDS = ["person:a-one-in", "person:a-two-in"] as const;
const POLICY: Policy = (() => {
  const base = testPolicy({
    // So a person may be asked (card TW16), and any member may review for the team.
    approval: {
      routes: [
        { scope: "person", approvers: ["owner"], expires_after: 604_800 },
        { scope: "team", approvers: ["person"], expires_after: 604_800 },
      ],
    },
    sensitivity: {
      categories: ["general"],
      clearance: [{ reader: "person", reach: { general: "private" } }],
    },
  });
  return { ...base, write: base.write.map((r) => ({ ...r, requires_review: true })) };
})();

function open(backend: Backend, shred: boolean, old: boolean) {
  const db = backend.migrated();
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
            const [mine, theirs] = STANDS.map((who) => actor(who)) as [Actor, Actor];
            // The writer's item, rewritten by one: an author of it, who may not approve it.
            await put(WRITER, 1, { content: "first" });
            await put(mine, 1, { content: "second", version: 2, owner: WRITER.id });
            // One's own, above the clearance either has of another's, and one that has left the team.
            const label = { sensitivity: "sensitive", category: "general", schema_version: 2 };
            await put(mine, 2, label);
            await put(mine, 3, label);
            const far = actor(mine.id, ["team:x", "team:far"]);
            await put(far, 3, { ...label, scope: "team:far" });
            // One the writer grants to one alone, where neither is a member.
            const grants = [
              { to: mine.id, class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" },
            ];
            await put(actor(WRITER.id, ["team:far"]), 4, { scope: "team:far", grants });
            // One of the other's, which one rewrote: written by both.
            await put(theirs, 5, { content: "third" });
            await put(mine, 5, { content: "fourth", version: 2, owner: theirs.id });
            await tell("one asks", log.plane.askPerson(mine, DANA.id, "which team owns it?", AT));
            await tell("the other asks", log.plane.askPerson(theirs, DANA.id, "and when?", AT));
            const { db } = log.deps;
            namedBefore(db, { [mine.id]: one, [theirs.id]: other });
            const people = [WRITER, DANA, SAM];
            for (const who of people) await tell("list", log.list(who));
            // Each of the two asked, and DANA is told by whom.
            const asked = (await log.list(DANA)).flatMap((r) => r.ask?.asker ?? []);
            expect(asked).toEqual([one, other]);
            for (const who of [one, other]) {
              await expect(log.list(actor(who))).rejects.toThrow(InvalidCallError);
              await expect((async () => log.approve(actor(who), 2))()).rejects.toThrow(
                InvalidCallError,
              );
            }
            // The same words, active, by each of the two: two confirmations of a third's.
            const words = { content: "said by two", scope: "team:x" };
            for (const [k, who] of [
              [6, one],
              [7, other],
            ] as const)
              writtenBefore(db, log.deps.newId, item(k, { ...words, owner: who }), who);
            await put(WRITER, 8, words);
            const confirmed = () =>
              new Evidence(log.deps, AT)
                .confirmations(itemById(db, id(8)) as MemoryItem)
                .filter((c) => c.status === "active")
                .map((c) => c.actor);
            expect(approvalsReady(db)).toBe(true);
            expect(confirmed()).toEqual([one, other]);
            const wrote = (k: number, who: string) =>
              new Evidence(log.deps, AT).authors({ id: id(k) }, who);
            for (const who of [one, other]) expect(wrote(5, who)).toEqual([who]);
            expect([wrote(6, one), wrote(6, other)]).toEqual([[one], []]);
            expect([wrote(7, one), wrote(7, other)]).toEqual([[], [other]]);
            expect(wrote(5, WRITER.id)).toEqual([]);
            // And while the tables are behind the log, by the scan; and once they are filled again.
            db.exec("UPDATE projection_head SET approvals = NULL WHERE k = 0");
            expect(confirmed()).toEqual([one, other]);
            const behind = await log.list(SAM);
            expect(fillApprovals(db, { rows: 3 }).done).toBe(true);
            expect(confirmed()).toEqual([one, other]);
            expect(await log.list(SAM)).toEqual(behind);
            expect(verifyProjection(db).first).toBeNull();
            for (const k of [2, 3, 4, 1, 5, 8])
              for (const who of [WRITER, SAM]) await tell(`approve ${k}`, log.approve(who, k));
            for (const who of people) await tell("list", log.list(who));
            said.push([...out, ...log.plane.events().map((e) => JSON.stringify(e))]);
            if (old) continue;
            // One item's timeline is the whole one's events of it, for each of them.
            const events = log.plane.events();
            const items = new Map(currentItems(log.deps.db).map((i) => [i.id, i]));
            const view = {
              policy: log.deps.policy,
              at: AT,
              current: (x: string) => items.get(x),
              withheld: withholdLookup(log.deps.db, AT, log.deps.policy),
            };
            for (const who of people) {
              const seen = visibleEvents(who, events, view);
              for (const k of [1, 2, 3, 4, 5, 6, 7, 8])
                expect(itemEvents(log.deps, who, id(k), AT)).toEqual(
                  seen.filter((e) => e.item_id === id(k)),
                );
            }
          }
          expect(said[0]).toEqual(said[1]);
        });
  });
});
