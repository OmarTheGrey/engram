// The policy case runner decides a write as the plane does (card E2.20,
// review E2.20-5). Over generated policies, actors (every source, the import
// cap included, and none), items and times, a one-case suite run by
// runCaseSuite gives the decision and rule Plane.checkWrite gives on a fresh
// plane with no history, where nothing the log holds can refuse the write.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { type CaseSuite, runCaseSuite } from "../../src/policy/cases.ts";
import { loadPreset, PRESETS } from "../../src/policy/load.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { arbInstant, arbItem, arbPolicy, seedFor } from "../generators.ts";
import { fresh } from "../unit/plane/helpers.ts";

const KINDS = ["user", "document", "tool", "model", "import", "compaction", "external"] as const;
const SCOPES = ["person:omar", "role:lead", "team:platform", "org"] as const;
const RUNS = Number(process.env.ENGRAM_CEILING_RUNS ?? 300);

/**
 * A generated policy the loader would take: a level with no write rule or
 * read matrix row gets one that admits nothing, which decides as the default
 * deny does, but under the policy's own rule id. The runner refuses what the
 * loader refuses (review E2.20-9).
 */
function complete(policy: Policy): Policy {
  const levels = ["person", "role", "team", "org"] as const;
  return {
    ...policy,
    write: [
      ...policy.write,
      ...levels
        .filter((l) => !policy.write.some((r) => r.scope === l))
        .map((scope) => ({
          scope,
          allowed_sources: [],
          confidence_floor: 1,
          forbidden_classes: [],
          requires_review: false,
        })),
    ],
    read: {
      ...policy.read,
      matrix: [
        ...policy.read.matrix,
        ...levels
          .filter((l) => !policy.read.matrix.some((r) => r.reader === l))
          .map((reader) => ({ reader, may_read: [] })),
      ],
    },
  };
}

const arbCase = fc.record({
  policy: fc.oneof(
    { weight: 3, arbitrary: fc.constantFrom(...PRESETS).map(loadPreset) },
    { weight: 1, arbitrary: arbPolicy.map(complete) },
  ),
  actor: fc.record(
    {
      id: fc.constantFrom("person:omar", "agent:pi"),
      level: fc.constantFrom("person", "role", "team", "org"),
      memberships: fc.subarray([...SCOPES], { minLength: 1 }),
      // Mostly import, so the import cap's second judgement is reached often.
      source: fc.oneof(
        { weight: 2, arbitrary: fc.constant("import" as const) },
        { weight: 1, arbitrary: fc.constantFrom(...KINDS) },
      ),
    },
    { requiredKeys: ["id", "level", "memberships"] },
  ) as fc.Arbitrary<Actor>,
  item: arbItem(fc.constant("01890a5d-ac96-7000-8000-000000000001")),
  scope: fc.constantFrom(...SCOPES),
  kind: fc.oneof(
    { weight: 2, arbitrary: fc.constant("tool" as const) },
    { weight: 1, arbitrary: fc.constantFrom(...KINDS) },
  ),
  member: fc.constantFrom(true, true, true, false),
  confidence: fc.oneof(
    { weight: 3, arbitrary: fc.constant(0.95) },
    { weight: 1, arbitrary: fc.double({ min: 0, max: 1, noNaN: true }) },
  ),
  at: arbInstant,
});

describe("the case runner against Plane.checkWrite", () => {
  test("a one-case suite gets the decision and rule a fresh plane's checkWrite gives", async () => {
    let rejudged = 0;
    await fc.assert(
      fc.asyncProperty(arbCase, async (draw) => {
        const { policy, item, scope, kind, at } = draw;
        const actor: Actor =
          draw.member && !draw.actor.memberships.includes(scope)
            ? { ...draw.actor, memberships: [...draw.actor.memberships, scope] }
            : draw.actor;
        const written = {
          ...item,
          scope,
          confidence: draw.confidence,
          status: item.status === "retired" ? "active" : item.status,
          provenance: { ...item.provenance, kind },
        } as MemoryItem;
        const suite: CaseSuite = {
          suite: "generated",
          at,
          actors: { a: actor as CaseSuite["actors"][string] },
          items: { x: JSON.parse(JSON.stringify(written)) },
          cases: [{ name: "c", write: { as: "a", item: "x" }, expect: { decision: "allow" } }],
        };
        const [r] = runCaseSuite(policy, suite).results;
        const { plane } = fresh(policy);
        const check = await plane.checkWrite(actor, written, at);
        expect([r?.got.decision, r?.got.rule]).toEqual([check.decision, check.policy_id]);
        // The import cap's second judgement: a claim less trusted than import,
        // recorded at that kind, refused again at the attested import.
        if (
          actor.source === "import" &&
          kind === "tool" &&
          check.reason.includes("source import is not allowed")
        )
          rejudged++;
      }),
      { seed: seedFor("cases against checkWrite"), numRuns: RUNS },
    );
    // Not vacuous: the import cap's second judgement refused some draws.
    expect(rejudged).toBeGreaterThan(0);
  });
});
