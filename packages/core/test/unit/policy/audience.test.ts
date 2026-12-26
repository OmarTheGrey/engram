// Card GV34: whether every member of an audience may read an item is counted
// from the item's live grants by binary searches (policy/audience.ts
// coverOf), never by asking each member. Here that count is held to the
// definition, the read filter's own readableAt asked of each member, over
// random audiences (ids that are prefixes of each other, ids held as several
// actors, levels that read different scopes) and random grants (exact,
// patterns inside patterns, of another class, expired). Pure: no log.
import * as fc from "fast-check";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { audienceReach } from "../../../src/policy/audience.ts";
import { readableAt } from "../../../src/policy/evaluate.ts";
import type { Grant } from "../../../src/schema.ts";
import { AT, item, testPolicy } from "../plane/helpers.ts";

const SCOPES = ["team:a", "team:b", "team:c", "person:m"] as const;
/** Ids that share prefixes, one the prefix of the next, with characters either side of a letter. */
const IDS = [
  "person:m",
  "person:m-1",
  "person:m1",
  "person:m10",
  "person:m2",
  "person:n",
  "agent:m",
] as const;
const TARGETS = [
  ...IDS,
  "person:*",
  "person:m*",
  "person:m1*",
  "person:m10*",
  "person:m-*",
  "agent:*",
  "person:absent",
] as const;

const arbActor: fc.Arbitrary<Actor> = fc.record({
  id: fc.constantFrom(...IDS),
  level: fc.constantFrom("person" as const, "team" as const),
  memberships: fc.subarray([...SCOPES]),
});
const arbGrant: fc.Arbitrary<Grant> = fc.record({
  to: fc.constantFrom(...TARGETS),
  class: fc.constantFrom("semantic" as const, "semantic" as const, "episodic" as const),
  mode: fc.constant("read" as const),
  expires: fc.constantFrom("2027-06-01T00:00:00Z", "2027-06-01T00:00:00Z", "2026-10-02T00:00:00Z"),
});
const asker: Actor = { id: "person:asker", level: "person", memberships: [...SCOPES] };

test("an audience admits an item exactly when each member may read it, however it is granted", () => {
  let admitted = 0;
  let byGrant = 0;
  let refused = 0;
  fc.assert(
    fc.property(
      fc.array(arbActor, { minLength: 1, maxLength: 8 }),
      fc.array(
        fc.record({
          scope: fc.constantFrom(...SCOPES),
          grants: fc.array(arbGrant, { maxLength: 5 }),
        }),
        { minLength: 1, maxLength: 4 },
      ),
      fc.boolean(),
      (members, items, honour) => {
        const base = testPolicy();
        const policy = honour ? base : { ...base, read: { ...base.read, honour_grants: false } };
        // One audience asked about several items, as a guard asks it.
        const audience = audienceReach(policy, asker, members);
        for (const [n, over] of items.entries()) {
          const it = item(n + 1, { ...over, owner: "person:w" });
          const expected = members.every((m) => readableAt(policy, m, it, AT));
          expect(audience.admits(it, AT)).toBe(expected);
          if (!expected) refused++;
          else if (audience.readsAll(it.scope)) admitted++;
          else byGrant++;
        }
      },
    ),
    { numRuns: 3000, seed: 34 },
  );
  // Vacuity guards.
  expect(admitted, "items in a scope every member reads").toBeGreaterThan(50);
  expect(byGrant, "items a member reads by a grant alone").toBeGreaterThan(50);
  expect(refused, "items a member may not read").toBeGreaterThan(50);
});
