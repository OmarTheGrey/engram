// Card TW6: the twin profile read (src/twin/profile.ts) over generated
// person scopes, through the real Plane under the twin profile. Two
// properties:
//
// 1. Non-interference for a colleague: Sam's profile of Dana with its read
//    (readTwinProfile: the profile, the read event as Sam is shown it and the
//    filtered count), at any budget, and the events Sam may see, are the
//    same (but for event ids and seqs) whether Dana's scope holds only the
//    items granted to Sam or those and any number of others: ungranted ones,
//    ones whose grant to Sam has expired, and ones whose grant to Sam is of
//    another class (card TW6's review fix pass); and it names no item not
//    granted to Sam.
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
import { appendEvent, currentItems } from "../../src/events.ts";
import { accessTime } from "../../src/plane/read.ts";
import { createPlane } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import type { Grant, MemoryItem } from "../../src/schema.ts";
import { FACETS } from "../../src/twin/facets.ts";
import { readTwinProfile, type TwinProfile, twinProfile } from "../../src/twin/profile.ts";
import { visibleEvents } from "../../src/visible.ts";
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
  /** How the item is granted to Sam: live (admitted), expired, of another class, or not at all. */
  grant: "live" | "expired" | "wrong-class" | "none";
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
    grant: fc.constantFrom<Seed["grant"]>("live", "expired", "wrong-class", "none", "none"),
  })
  // Model content carries no grant (ADR 0021, decision D4), and a grant is for semantic items here.
  .map((s) => ({
    ...s,
    grant: s.kind === "model" || s.cls !== "semantic" ? ("none" as const) : s.grant,
  }));

/** When the fixture's items are written: before the expired grants end. */
const WRITTEN = "2026-11-16T00:00:00Z";
const GRANTS: Record<Seed["grant"], Grant[]> = {
  live: [TO_SAM],
  expired: [{ ...TO_SAM, expires: "2026-11-20T00:00:00Z" }],
  "wrong-class": [{ ...TO_SAM, class: "episodic" }],
  none: [],
};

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
    grants: GRANTS[s.grant],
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
    const it = itemOf(s, i + 1);
    if (s.grant === "wrong-class") {
      // The twin profile refuses a grant of another class at the write, so it
      // is planted as a log edited elsewhere would hold it.
      appendEvent(db, {
        id: ID(800_000 + i),
        ts: WRITTEN,
        op: "write",
        item_id: it.id,
        actor: DANA.id,
        scope_from: null,
        scope_to: it.scope,
        decision: "allow",
        reason: "planted",
        policy_id: "profile.twin/write/person",
        item: it,
        schema_version: 1,
      });
      continue;
    }
    const w = await plane.write({ ...DANA, source: s.kind }, it, WRITTEN);
    if (w.event.decision !== "allow") throw new Error(`fixture write denied: ${w.event.reason}`);
  }
  return { plane, db };
}

/** An answer with its event ids and seqs replaced by their order of appearance. */
function blind(value: unknown): unknown {
  const seen = new Map<string, string>();
  return JSON.parse(
    JSON.stringify(value)
      .replace(/"seq":\d+/g, '"seq":0')
      .replace(/01980000-0000-7000-8000-0000009\d{5}/g, (id) => {
        if (!seen.has(id)) seen.set(id, `<event ${seen.size}>`);
        return seen.get(id) as string;
      }),
  );
}

/** Sam's profile of Dana with its read, and the events Sam may see after it. */
async function samSees(seeds: [Seed, number][], budget: number | undefined) {
  const { plane, db } = await planeWith(seeds);
  const read = await readTwinProfile(plane, SAM, "person:dana", {
    at: AT,
    ...(budget === undefined ? {} : { budget }),
  });
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  const events = visibleEvents(SAM, plane.events(), {
    policy: POLICY,
    at: accessTime(db, AT),
    current: (id) => items.get(id),
  });
  return blind({ read, events });
}

const listedIds = (p: TwinProfile) =>
  [
    ...Object.values(p.facets).flatMap((f) => [
      ...f.confirmed,
      ...f.adopted,
      ...f.guessed,
      ...f.external,
    ]),
    ...Object.values(p.unfaceted).flat(),
  ].map((e) => e.item_id);

const arbBudget = fc.option(fc.integer({ min: 1, max: 400 }), { nil: undefined });

describe("twin profile: properties", () => {
  const NI =
    "a colleague's profile, its read and the events it sees are the same whether ungranted, expired or wrong-class items exist";
  test(NI, async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(arbSeed, { maxLength: 10 }), arbBudget, async (seeds, budget) => {
        const indexed = seeds.map((s, i) => [s, i] as [Seed, number]);
        const granted = indexed.filter(([s]) => s.grant === "live");
        const full = await samSees(indexed, budget);
        const only = await samSees(granted, budget);
        expect(full).toEqual(only);
        const p = (full as { read: { profile: TwinProfile } }).read.profile;
        const allowed = new Set(granted.map(([, i]) => ID(i + 1)));
        for (const id of listedIds(p)) expect(allowed.has(id)).toBe(true);
        expect(p.budget.left_out).toBeNull();
        expect(p.not_owned).toBeNull();
        expect(p.waiting).toBeNull();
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
        const p = await twinProfile((await planeWith(indexed)).plane, DANA, "person:dana", {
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
          // Every item was written by Dana through the plane: her own words but a model's.
          const standing = s.kind === "model" ? "guessed" : "confirmed";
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
