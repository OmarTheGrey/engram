// Card TW12's acceptance test: grant a facet, one act, many grants (ADR 0063,
// decision 11: "grant a facet" is one governed act that makes many grants,
// each its own event, and no standing rule shares future items). Through the
// real Plane under the twin profile with a fixed clock:
//
// - Dana's `expertise` facet holds two facts of her own (`user`), one fact of
//   her own import she accepted, one guess her agent wrote (`model`), one
//   import she has not accepted (a candidate) and one fact she granted to Sam
//   already; a fact of another facet, and a colleague's expertise fact, are
//   not hers to grant by this facet;
// - the plan names the three it will grant and the three it cannot, each
//   with the rule the plane would decide it under, and appends no event;
// - the act makes one `engram/grant/change` event per planned item, and Sam
//   then reads exactly those three and the one granted before;
// - a fact added to the facet after the act is not granted;
// - an item rewritten between the plan and the act is refused by version,
//   one deny event of its own, and the other planned items are granted.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { createPlane, type Plane, type PlaneDeps } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import { type Importer, importedWrite } from "../../../src/portable.ts";
import type { Grant, MemoryItem } from "../../../src/schema.ts";
import { grantFacet, planFacetGrant } from "../../../src/twin/grant-facet.ts";
import { writeFact } from "../../../src/twin/slots.ts";

const PROFILE = new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url);
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const OCT = "2026-10-01T09:00:00Z";
const NOV = "2026-11-01T09:00:00Z";
const PLAN_AT = "2026-12-06T10:00:00Z";
const ACT_AT = "2026-12-06T10:05:00Z";
const AFTER = "2026-12-07T10:00:00Z";

const DANA: Actor & Importer = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead"],
  source: "user",
};
/** Dana's agent: the same principal, source model (ADR 0060). */
const AGENT: Actor = { ...DANA, source: "model" };
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const KIM: Actor = {
  id: "person:kim",
  level: "person",
  memberships: ["person:kim"],
  source: "user",
};

const TO_SAM: Grant = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "2027-03-01T00:00:00Z",
};

const fact = (key: string, value: string) => ({ facet: "expertise" as const, key, value });

function twin(): { plane: Plane; deps: PlaneDeps } {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: parsePolicy(readFileSync(PROFILE, "utf8"), "twin.yaml"),
    newId: () => ID(++n),
  };
  return { plane: createPlane(deps), deps };
}

const landed = (r: {
  item: MemoryItem | null;
  event: { decision: string; reason: string } | null;
}) => {
  expect(r.event?.decision, r.event?.reason).toBe("allow");
  expect(r.item).not.toBeNull();
  return r.item as MemoryItem;
};

/** Dana imports her own row (card TW1: a person's import is `import`), a candidate in her scope. */
async function imported(plane: Plane, n: number, key: string, value: string) {
  const { actor, item } = importedWrite(
    DANA,
    {
      class: "semantic",
      content: fact(key, value),
      confidence: 0.8,
      valid_from: OCT,
      valid_to: null,
      ttl: null,
      status: "active",
      provenance: { kind: "user" },
      ref: "engram-bundle:test",
    },
    { id: ID(900 + n), scope: DANA.id, lineage: [] },
  );
  const w = await plane.write(actor, item, NOV);
  expect(w.item?.status, w.event.reason).toBe("candidate");
  return w.item as MemoryItem;
}

/** Dana's expertise facet as the card's acceptance names it, and what lies beside it. */
async function danaExpertise() {
  const env = twin();
  const { plane, deps } = env;
  const languages = landed(
    await writeFact(deps, DANA, { fact: fact("languages", "TypeScript and Go") }, OCT),
  );
  const databases = landed(
    await writeFact(deps, DANA, { fact: fact("databases", "Postgres") }, OCT),
  );
  const accepted = await imported(plane, 1, "tools", "Grafana");
  const promoted = await plane.promote(DANA, accepted.id, DANA.id, NOV, { review: true });
  expect(promoted.decision, promoted.event.reason).toBe("allow");
  const guess = landed(await writeFact(deps, AGENT, { fact: fact("domains", "billing") }, NOV));
  expect(guess.provenance.kind).toBe("model");
  const candidate = await imported(plane, 2, "certifications", "CKA");
  const shared = landed(await writeFact(deps, DANA, { fact: fact("teaching", "onboarding") }, NOV));
  const g = await plane.changeGrants(DANA, shared.id, { add: [TO_SAM] }, NOV);
  expect(g.decision, g.event.reason).toBe("allow");
  // Beside the facet: another facet of Dana's, and Kim's own expertise.
  const other = landed(
    await writeFact(
      deps,
      DANA,
      { fact: { facet: "preferences", key: "meetings", value: "mornings" } },
      NOV,
    ),
  );
  const kims = landed(await writeFact(deps, KIM, { fact: fact("languages", "Rust") }, NOV));
  return { ...env, languages, databases, accepted, guess, candidate, shared, other, kims };
}

const samReads = async (plane: Plane, at: string) =>
  (await plane.read(SAM, { at })).items.map((i) => i.id).sort();

const plannedOf = (plan: ReturnType<typeof planFacetGrant>) =>
  plan.will.map(({ item_id, version }) => ({ item_id, version }));

describe("card TW12: grant a facet, one act, many grants", () => {
  test("the plan names every item it will grant and every one it cannot, each with its rule, and appends nothing", async () => {
    const { plane, deps, languages, databases, accepted, guess, candidate, shared } =
      await danaExpertise();
    const log = plane.events().length;
    const plan = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, PLAN_AT);
    expect(plane.events()).toHaveLength(log);

    expect(plan.person).toBe(DANA.id);
    expect(plan.facet).toBe("expertise");
    expect(plan.will.map((e) => e.item_id).sort()).toEqual(
      [languages.id, databases.id, accepted.id].sort(),
    );
    for (const e of plan.will) expect(e.policy_id).toBe("engram/grant/change");
    expect(Object.fromEntries(plan.cannot.map((e) => [e.item_id, e.policy_id]))).toEqual({
      [guess.id]: "engram/write/grant",
      [candidate.id]: "engram/grant/candidate",
      [shared.id]: "engram/grant/unchanged",
    });
    for (const e of [...plan.will, ...plan.cannot]) {
      expect(e.reason.length).toBeGreaterThan(0);
      expect(e.version).toBeGreaterThan(0);
      expect(e.key.length).toBeGreaterThan(0);
    }
    expect(plan.counts).toEqual({
      will: 3,
      cannot: 3,
      by_rule: {
        "engram/grant/candidate": 1,
        "engram/grant/unchanged": 1,
        "engram/write/grant": 1,
      },
    });
    expect(plan.digest).toMatch(/^[0-9a-f]{16}$/);
  });

  test("the act makes one grant event per planned item, and Sam reads exactly those and the one granted before", async () => {
    const { plane, deps, languages, databases, accepted, shared, guess, candidate, other, kims } =
      await danaExpertise();
    expect(await samReads(plane, ACT_AT)).toEqual([shared.id]);
    const plan = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, PLAN_AT);
    const log = plane.events().length;
    const done = await grantFacet(
      plane,
      deps,
      DANA,
      { facet: "expertise", add: [TO_SAM], planned: plannedOf(plan) },
      ACT_AT,
    );
    const events = plane.events().slice(log);
    expect(events).toHaveLength(3);
    for (const e of events) {
      expect(e.op).toBe("update");
      expect(e.decision).toBe("allow");
      expect(e.policy_id).toBe("engram/grant/change");
      expect(e.actor).toBe(DANA.id);
    }
    expect(events.map((e) => e.item_id).sort()).toEqual(
      [languages.id, databases.id, accepted.id].sort(),
    );
    expect(done.entries.map((e) => e.outcome)).toEqual(["granted", "granted", "granted"]);
    expect(done.counts).toMatchObject({ granted: 3, refused: 0, failed: 0, not_attempted: 0 });
    // The act's summary says what it skipped and why: the plan's cannot list.
    expect(Object.fromEntries(done.skipped.map((e) => [e.item_id, e.policy_id]))).toEqual({
      [guess.id]: "engram/write/grant",
      [candidate.id]: "engram/grant/candidate",
      [shared.id]: "engram/grant/unchanged",
    });
    expect(done.not_planned).toEqual([]);

    const reads = await samReads(plane, ACT_AT);
    expect(reads).toEqual([languages.id, databases.id, accepted.id, shared.id].sort());
    expect(reads).not.toContain(guess.id);
    expect(reads).not.toContain(candidate.id);
    expect(reads).not.toContain(other.id);
    expect(reads).not.toContain(kims.id);
  });

  test("a fact added to the facet after the act is not granted: nothing joins by itself", async () => {
    const { plane, deps } = await danaExpertise();
    const plan = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, PLAN_AT);
    await grantFacet(
      plane,
      deps,
      DANA,
      { facet: "expertise", add: [TO_SAM], planned: plannedOf(plan) },
      ACT_AT,
    );
    const before = await samReads(plane, AFTER);
    const later = landed(await writeFact(deps, DANA, { fact: fact("frameworks", "React") }, AFTER));
    expect(later.grants).toEqual([]);
    const after = await samReads(plane, AFTER);
    expect(after).toEqual(before);
    expect(after).not.toContain(later.id);
    // A new plan lists it, for a new act of Dana's own.
    const again = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, AFTER);
    expect(again.will.map((e) => e.item_id)).toEqual([later.id]);
  });

  test("an item rewritten between the plan and the act is refused by version, and the others are granted", async () => {
    const { plane, deps, languages, databases, accepted } = await danaExpertise();
    const plan = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, PLAN_AT);
    // Dana rewrites the databases fact under its id between the two: text
    // she has not seen in the plan, which the act must not grant unseen.
    const rewritten = await plane.write(
      DANA,
      {
        ...databases,
        content: fact("databases", "Postgres and MySQL"),
        version: databases.version + 1,
        store_ref: null,
      } as MemoryItem,
      PLAN_AT,
    );
    expect(rewritten.event.decision, rewritten.event.reason).toBe("allow");
    expect(rewritten.item?.version).toBe(databases.version + 1);

    const log = plane.events().length;
    const done = await grantFacet(
      plane,
      deps,
      DANA,
      { facet: "expertise", add: [TO_SAM], planned: plannedOf(plan) },
      ACT_AT,
    );
    const events = plane.events().slice(log);
    expect(events).toHaveLength(3);
    const byItem = Object.fromEntries(events.map((e) => [e.item_id, e]));
    expect(byItem[databases.id]?.decision).toBe("deny");
    expect(byItem[databases.id]?.policy_id).toBe("engram/grant/stale");
    expect(byItem[databases.id]?.reason).toContain(`version ${databases.version + 1}`);
    expect(byItem[languages.id]?.policy_id).toBe("engram/grant/change");
    expect(byItem[accepted.id]?.policy_id).toBe("engram/grant/change");
    const refused = done.entries.find((e) => e.item_id === databases.id);
    expect(refused?.outcome).toBe("refused");
    expect(refused?.policy_id).toBe("engram/grant/stale");
    expect(done.counts).toMatchObject({ granted: 2, refused: 1 });
    // Sam never reads the rewritten text through this act.
    expect(await samReads(plane, ACT_AT)).not.toContain(databases.id);
  });
});
