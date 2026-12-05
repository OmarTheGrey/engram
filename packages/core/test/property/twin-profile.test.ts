// Card TW6: the twin profile read (src/twin/profile.ts) over generated
// person scopes, through the real Plane under the twin profile. Two
// properties:
//
// 1. Non-interference for a colleague: Sam's profile of Dana, at any budget,
//    is the same answer (but for the read's id) whether Dana's scope holds
//    only the items granted to Sam or those and any number of others, and
//    it names no item not granted to Sam.
// 2. The owner's accounting: every item of Dana's scope that the read
//    returns is either listed once, under the facet its record names (or by
//    class when it is no fact) and the standing its kind gives, or left out
//    with a reason; the budget's count is the number left out by it, and
//    what is listed fits the budget.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { createPlane } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import type { Grant, MemoryItem } from "../../src/schema.ts";
import { FACETS } from "../../src/twin/facets.ts";
import { STANDING_OF, type TwinProfile, twinProfile } from "../../src/twin/profile.ts";
import { seedFor } from "../generators.ts";

const RUNS = 60;
const PROFILE = new URL("../../../pi-package/profiles/twin.yaml", import.meta.url);
const POLICY = parsePolicy(readFileSync(PROFILE, "utf8"), "twin.yaml");
const AT = "2026-12-05T10:00:00Z";
const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const DANA: Actor = { id: "person:dana", level: "person", memberships: ["person:dana"] };
const SAM: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };
const TO_SAM: Grant = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "2027-03-01T00:00:00Z",
};

type Kind = "user" | "import" | "document" | "tool" | "model";
interface Seed {
  kind: Kind;
  cls: "semantic" | "episodic";
  content: MemoryItem["content"];
  validFrom: string;
  granted: boolean;
}

const arbContent: fc.Arbitrary<MemoryItem["content"]> = fc.oneof(
  fc.record({
    facet: fc.constantFrom(...FACETS),
    key: fc.constantFrom("name", "work_skills", "current", "register", "title"),
    value: fc.oneof(
      fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim().length > 0),
      fc.array(fc.constantFrom("Go", "SQL", "Rust"), { minLength: 1, maxLength: 3 }),
    ),
  }),
  fc.record({
    facet: fc.constantFrom("hobbies", "salary"),
    key: fc.constant("x"),
    value: fc.constant("y"),
  }),
  fc.string({ minLength: 1, maxLength: 40 }),
);

const arbSeed: fc.Arbitrary<Seed> = fc
  .record({
    kind: fc.constantFrom<Kind>("user", "import", "document", "tool", "model"),
    cls: fc.constantFrom<"semantic" | "episodic">("semantic", "semantic", "episodic"),
    content: arbContent,
    validFrom: fc.constantFrom(
      "2026-10-01T00:00:00Z",
      "2026-11-01T00:00:00Z",
      "2026-11-15T00:00:00Z",
    ),
    granted: fc.boolean(),
  })
  // Model content carries no grant (ADR 0021, decision D4), and a grant is for semantic items here.
  .map((s) => ({ ...s, granted: s.granted && s.kind !== "model" && s.cls === "semantic" }));

function itemOf(s: Seed, n: number): MemoryItem {
  return {
    id: ID(n),
    class: s.cls,
    scope: "person:dana",
    owner: DANA.id,
    content: s.content,
    provenance: { kind: s.kind, ref: "gen", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: s.validFrom,
    valid_to: null,
    ttl: null,
    grants: s.granted ? [TO_SAM] : [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/** A twin plane holding `seeds` at their indexes' ids, each written by Dana as its kind. */
async function planeWith(seeds: [Seed, number][]) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: POLICY,
    newId: () => ID(900_000 + ++n),
  });
  for (const [s, i] of seeds) {
    const w = await plane.write({ ...DANA, source: s.kind }, itemOf(s, i + 1), AT);
    if (w.event.decision !== "allow") throw new Error(`fixture write denied: ${w.event.reason}`);
  }
  return plane;
}

const listedIds = (p: TwinProfile) =>
  [
    ...Object.values(p.facets).flatMap((f) => [...f.confirmed, ...f.guessed, ...f.external]),
    ...Object.values(p.unfaceted).flat(),
  ].map((e) => e.item_id);

const arbBudget = fc.option(fc.integer({ min: 1, max: 400 }), { nil: undefined });

describe("twin profile: properties", () => {
  const NI = "a colleague's profile is the same whether ungranted items exist or not";
  test(NI, async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(arbSeed, { maxLength: 10 }), arbBudget, async (seeds, budget) => {
        const indexed = seeds.map((s, i) => [s, i] as [Seed, number]);
        const options = { at: AT, ...(budget === undefined ? {} : { budget }) };
        const full = await twinProfile(await planeWith(indexed), SAM, "person:dana", options);
        const granted = indexed.filter(([s]) => s.granted);
        const only = await twinProfile(await planeWith(granted), SAM, "person:dana", options);
        expect({ ...full, read_id: "" }).toEqual({ ...only, read_id: "" });
        const allowed = new Set(granted.map(([, i]) => ID(i + 1)));
        for (const id of listedIds(full)) expect(allowed.has(id)).toBe(true);
        expect(full.budget.omitted).toBeNull();
        expect(full.budget.left_out).toBeNull();
      }),
      { numRuns: RUNS, seed: seedFor(NI) },
    );
  });

  const ACC =
    "the owner's profile lists or leaves out every item, each where its record and kind put it";
  test(ACC, async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(arbSeed, { maxLength: 10 }), arbBudget, async (seeds, budget) => {
        const indexed = seeds.map((s, i) => [s, i] as [Seed, number]);
        const p = await twinProfile(await planeWith(indexed), DANA, "person:dana", {
          at: AT,
          ...(budget === undefined ? {} : { budget }),
        });
        const listed = listedIds(p);
        const left = (p.budget.left_out ?? []).map((l) => l.item_id);
        expect([...listed, ...left].sort()).toEqual(indexed.map(([, i]) => ID(i + 1)).sort());
        expect(new Set(listed).size).toBe(listed.length);
        expect(p.budget.omitted).toBe(left.length);
        expect(p.budget.used).toBeLessThanOrEqual(p.budget.limit);
        for (const [s, i] of indexed) {
          const id = ID(i + 1);
          if (!listed.includes(id)) continue;
          const record = s.content as { facet?: string };
          const isFact =
            s.cls === "semantic" &&
            typeof s.content === "object" &&
            (FACETS as readonly string[]).includes(String(record.facet));
          const standing = STANDING_OF[s.kind];
          if (isFact) {
            const section = p.facets[record.facet as (typeof FACETS)[number]][standing];
            expect(section.map((e) => e.item_id)).toContain(id);
          } else expect(p.unfaceted[s.cls].map((e) => e.item_id)).toContain(id);
        }
      }),
      { numRuns: RUNS, seed: seedFor(ACC) },
    );
  });
});
