// Grants and memberships of any number, looked up and not compared one by one
// (card GV66): a request carries as many as its body holds. Each lookup gives
// what the comparison gave, and how often each grant is read is counted, so
// a busy machine can make it neither pass nor fail.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  evaluateGrantChange,
  evaluateWrite,
  GRANT_UNCHANGED_ID,
  HeldGrants,
  readableMemberships,
  readableScope,
  sameGrant,
  sameGrants,
} from "../../../src/index.ts";
import type { Actor } from "../../../src/plane.ts";
import type { Grant } from "../../../src/schema.ts";
import { item, testPolicy } from "../plane/helpers.ts";

const OWNER: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["team:platform", "person:omar"],
  source: "user",
};

const grant: fc.Arbitrary<Grant> = fc
  .record({
    to: fc.constantFrom("person:ali", "person:\ud800", "agent:a", "agent:a*"),
    class: fc.constantFrom(undefined, "semantic" as const, "episodic" as const),
    mode: fc.constantFrom("read" as const, "read_write" as const),
    expires: fc.constantFrom(
      undefined,
      "2027-06-01T00:00:00Z",
      "2027-06-01T00:00:00.000Z",
      "2027-06-01T00:00:00.0000000000000Z",
      "2027-06-01T00:00:00.00000000000001Z",
      "2027-06-01T00:00:00.10Z",
      "2027-06-01T00:00:00.1Z",
      "2027-06-01T00:00:10Z",
    ),
  })
  .map(({ class: of, expires, ...g }) => ({
    ...g,
    ...(of === undefined ? {} : { class: of }),
    ...(expires === undefined ? {} : { expires }),
  }));
const grants = fc.array(grant, { maxLength: 5 });

describe("a lookup gives what the comparison gave", () => {
  test("whether a grant is among others", () => {
    fc.assert(
      fc.property(grant, grants, (g, all) => {
        expect(new HeldGrants(all).has(g)).toBe(all.some((h) => sameGrant(g, h)));
      }),
      { seed: 66, numRuns: 20_000 },
    );
  });

  test("whether two lists hold the same grants, each as often", () => {
    const before = (a: readonly Grant[], b: readonly Grant[]) => {
      if (a.length !== b.length) return false;
      const left = [...b];
      for (const g of a) {
        const k = left.findIndex((h) => sameGrant(g, h));
        if (k === -1) return false;
        left.splice(k, 1);
      }
      return true;
    };
    fc.assert(
      fc.property(grants, grants, fc.boolean(), (a, b, alike) => {
        const other = alike ? [...a].reverse() : b;
        expect(sameGrants(a, other)).toBe(before(a, other));
      }),
      { seed: 66, numRuns: 20_000 },
    );
  });

  test("the scopes an actor may read, each once, in the order it names them", () => {
    const policy = testPolicy();
    const scopes = fc.constantFrom(
      "person:omar",
      "person:ali",
      "role:dev",
      "team:a",
      "team:b",
      "org",
    );
    fc.assert(
      fc.property(
        fc.array(scopes, { maxLength: 8 }),
        fc.constantFrom("person" as const, "role" as const, "team" as const, "org" as const),
        (memberships, level) => {
          const actor = { ...OWNER, memberships, level };
          expect(readableMemberships(policy, actor)).toEqual([
            ...new Set(memberships.filter((s) => readableScope(policy, actor, s))),
          ]);
        },
      ),
      { seed: 66, numRuns: 5_000 },
    );
  });
});

describe("each grant is read a few times, however many there are", () => {
  /** Grants that count how often their holder is read. */
  const counting = (n: number, reads: { n: number }): Grant[] =>
    Array.from({ length: n }, (_, i) => ({
      get to() {
        reads.n++;
        return `agent:a${i}`;
      },
      class: "semantic" as const,
      mode: "read" as const,
      expires: "2026-12-01T00:00:00Z",
    }));
  const AT = "2026-10-29T12:00:00Z";
  const count = (n: number, run: (all: Grant[]) => void) => {
    const reads = { n: 0 };
    run(counting(n, reads));
    return reads.n;
  };

  test.each([
    [
      "a change that adds them",
      (add: Grant[]) => {
        const d = evaluateGrantChange(
          testPolicy(),
          { ...OWNER, source: "user" },
          item(1).id,
          item(1),
          { add },
          AT,
        );
        expect(d.decision).toBe("allow");
      },
    ],
    [
      "a change that adds one twice",
      (add: Grant[]) => {
        const d = evaluateGrantChange(
          testPolicy(),
          { ...OWNER, source: "user" },
          item(1).id,
          item(1),
          { add: [...add, add[7] as Grant] },
          AT,
        );
        expect(d.policy_id).toBe(GRANT_UNCHANGED_ID);
      },
    ],
    [
      "a change that removes them",
      (remove: Grant[]) => {
        const held = item(1, { grants: remove });
        const d = evaluateGrantChange(
          testPolicy(),
          { ...OWNER, source: "user" },
          held.id,
          held,
          { remove },
          AT,
        );
        expect(d.grants).toEqual([]);
      },
    ],
    [
      "a first write that carries them",
      (all: Grant[]) => {
        const first = item(1, { grants: all });
        expect(evaluateWrite(testPolicy(), OWNER, first, undefined, new Map()).decision).toBe(
          "allow",
        );
      },
    ],
    [
      "a rewrite that adds one to them",
      (all: Grant[]) => {
        const held = item(1, { grants: all.slice(1) });
        const more = item(1, { grants: all, version: 2 });
        expect(evaluateWrite(testPolicy(), OWNER, more, held, new Map(), AT).decision).toBe(
          "allow",
        );
      },
    ],
    [
      "two lists compared",
      (all: Grant[]) => expect(sameGrants(all, [...all].reverse())).toBe(true),
    ],
  ])("%s", (_name, run) => {
    const [small, large] = [count(200, run), count(800, run)];
    expect(large).toBeLessThanOrEqual(4.1 * small);
    expect(large).toBeLessThanOrEqual(12 * 800);
  });
});
