// Card TW12's rule over generated facets: a facet grant's plan is exactly the
// answer a lone grant change gives each item, and its act changes exactly the
// planned items still at their planned version, one event each, and nothing
// else. Generated worlds of Dana's facts (her own, her agent's guesses, her
// own words over a guess, her accepted and waiting imports, facts granted
// already, some in her role), each built twice from the same description so
// the plan on one and the lone changes on the other start from the same log;
// then some planned items are rewritten and a fact is filed after the plan.
// Coverage guards require grantable and refused items, every refusal rule the
// worlds can reach, and stale items.

import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { itemById } from "../../src/items.ts";
import { createPlane, type PlaneDeps } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import { type Importer, importedWrite } from "../../src/portable.ts";
import type { Grant, MemoryItem } from "../../src/schema.ts";
import { grantFacet, planFacetGrant } from "../../src/twin/grant-facet.ts";
import { writeFact } from "../../src/twin/slots.ts";
import { seedFor } from "../generators.ts";

const RUNS = 120;
const TWIN = parsePolicy(
  readFileSync(new URL("../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const OCT = "2026-10-01T09:00:00Z";
const NOV = "2026-11-01T09:00:00Z";
const PLAN_AT = "2026-12-06T10:00:00Z";
const ACT_AT = "2026-12-06T10:05:00Z";

const DANA: Actor & Importer = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead"],
  source: "user",
};
const AGENT: Actor = { ...DANA, source: "model" };
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const TO_SAM: Grant = {
  to: SAM.id,
  class: "semantic",
  mode: "read",
  expires: "2027-03-01T00:00:00Z",
};
const TO_KIM: Grant = { ...TO_SAM, to: "person:kim" };

type How = "user" | "role" | "guess" | "over-guess" | "accepted" | "waiting" | "granted";
interface World {
  facts: How[];
  grant: "sam" | "kim";
  remove: boolean;
  /** Indices of facts Dana rewrites between the plan and the act. */
  rewrite: number[];
  late: boolean;
}

const arbWorld: fc.Arbitrary<World> = fc
  .record({
    facts: fc.array(
      fc.constantFrom<How>(
        "user",
        "user",
        "role",
        "guess",
        "over-guess",
        "accepted",
        "waiting",
        "granted",
      ),
      { minLength: 1, maxLength: 6 },
    ),
    grant: fc.constantFrom<"sam" | "kim">("sam", "sam", "kim"),
    remove: fc.nat({ max: 3 }).map((x) => x === 0),
    rewrite: fc.array(fc.nat({ max: 5 }), { maxLength: 3 }),
    late: fc.boolean(),
  })
  .map((w) => ({ ...w, rewrite: [...new Set(w.rewrite)] }));

const fact = (i: number, value = `value ${i}`) => ({
  facet: "expertise" as const,
  key: `k${i}`,
  value,
});

async function build(w: World) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: TWIN,
    newId: () => `01970000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
  };
  const plane = createPlane(deps);
  const ids: string[] = [];
  const grant = w.grant === "sam" ? TO_SAM : TO_KIM;
  for (const [i, how] of w.facts.entries()) {
    if (how === "accepted" || how === "waiting") {
      const { actor, item } = importedWrite(
        DANA,
        {
          class: "semantic",
          content: fact(i),
          confidence: 0.8,
          valid_from: OCT,
          valid_to: null,
          ttl: null,
          status: "active",
          provenance: { kind: "user" },
          ref: "engram-bundle:test",
        },
        { id: deps.newId(), scope: DANA.id, lineage: [] },
      );
      const it = (await plane.write(actor, item, OCT)).item as MemoryItem;
      if (how === "accepted") await plane.promote(DANA, it.id, DANA.id, OCT, { review: true });
      ids.push(it.id);
      continue;
    }
    const by = how === "guess" || how === "over-guess" ? AGENT : DANA;
    const written = await writeFact(
      deps,
      by,
      { fact: fact(i), ...(how === "role" ? { scope: "role:lead" } : {}) },
      OCT,
    );
    const it = written.item as MemoryItem;
    if (how === "over-guess")
      await plane.write(
        DANA,
        {
          ...it,
          content: fact(i, `her words ${i}`),
          version: it.version + 1,
          store_ref: null,
        } as MemoryItem,
        NOV,
      );
    if (how === "granted") await plane.changeGrants(DANA, it.id, { add: [grant] }, NOV);
    ids.push(it.id);
  }
  return { plane, deps, ids, grant };
}

describe("a facet grant (card TW12)", () => {
  const NAME =
    "the plan is each item's lone grant change answer, and the act changes exactly the planned items still at their version";
  test(NAME, async () => {
    const seen: Record<string, number> = {};
    await fc.assert(
      fc.asyncProperty(arbWorld, async (w) => {
        const a = await build(w);
        const b = await build(w);
        try {
          const change = w.remove ? { remove: [a.grant] } : { add: [a.grant] };
          const request = { facet: "expertise" as const, ...change };
          const plan = planFacetGrant(a.deps, DANA, request, PLAN_AT);
          const entries = [...plan.will, ...plan.cannot];
          // Every fact of Dana's is in the plan once.
          expect(entries.map((e) => e.item_id).sort()).toEqual([...a.ids].sort());
          // Each entry's rule is what a lone grant change of that item decides.
          for (const e of entries) {
            const lone = await b.plane.changeGrants(DANA, e.item_id, change, PLAN_AT);
            expect(lone.event.policy_id, `${e.item_id}: ${lone.event.reason}`).toBe(e.policy_id);
            seen[e.policy_id] = (seen[e.policy_id] ?? 0) + 1;
          }

          // Between the plan and the act: Dana rewrites some items, and files one more.
          const moved = new Set<string>();
          for (const k of w.rewrite) {
            const id = a.ids[k];
            const it = id === undefined ? undefined : itemById(a.deps.db, id);
            if (it === undefined) continue;
            const r = await a.plane.write(
              DANA,
              {
                ...it,
                content: fact(k, `rewritten ${k}`),
                version: it.version + 1,
                store_ref: null,
              } as MemoryItem,
              PLAN_AT,
            );
            if (r.event.decision === "allow") moved.add(it.id);
          }
          const late = w.late
            ? ((await writeFact(a.deps, DANA, { fact: fact(99) }, PLAN_AT)).item as MemoryItem)
            : undefined;

          const before = a.plane.events().length;
          const planned = plan.will.map(({ item_id, version }) => ({ item_id, version }));
          if (planned.length === 0) return;
          const done = await grantFacet(a.plane, a.deps, DANA, { ...request, planned }, ACT_AT);
          const events = a.plane.events().slice(before);
          // One event per planned item, in the plan's order, and none for anything else.
          expect(events.map((e) => e.item_id)).toEqual(planned.map((p) => p.item_id));
          for (const [i, e] of events.entries()) {
            const p = planned[i] as { item_id: string; version: number };
            expect(e.op).toBe("update");
            expect(e.reason.length).toBeGreaterThan(0);
            if (moved.has(p.item_id)) {
              expect([e.decision, e.policy_id]).toEqual(["deny", "engram/grant/stale"]);
              seen.stale = (seen.stale ?? 0) + 1;
            } else {
              expect([e.decision, e.policy_id], e.reason).toEqual(["allow", "engram/grant/change"]);
              expect(e.item?.version).toBe(p.version + 1);
            }
          }
          expect(done.counts.granted + done.counts.refused).toBe(planned.length);
          if (late) {
            expect(itemById(a.deps.db, late.id)?.grants).toEqual([]);
            // A removal has nothing to remove from it; a grant would have granted it.
            expect(done.not_planned.map((e) => e.item_id)).toEqual(w.remove ? [] : [late.id]);
          }
          // Sam reads only items that carry a grant to him.
          for (const it of (await a.plane.read(SAM, { at: ACT_AT })).items)
            expect(it.grants.some((g) => g.to === SAM.id)).toBe(true);
        } finally {
          a.deps.db.close();
          b.deps.db.close();
        }
      }),
      { numRuns: RUNS, seed: seedFor(NAME) },
    );
    for (const rule of [
      "engram/grant/change",
      "engram/grant/candidate",
      "engram/grant/held-untrusted",
      "engram/grant/unchanged",
      "engram/write/grant",
      "stale",
    ])
      expect(
        (seen[rule] ?? 0) > 0,
        `the property needs ${rule}; it saw ${JSON.stringify(seen)}`,
      ).toBe(true);
  });
});
