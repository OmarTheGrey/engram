// Card TW6's review fix pass, in core: the profile read is narrowed to the
// person's scope and the person's own items elsewhere; a read limit's cut is
// counted in `omitted`; standing comes from what the plane recorded
// (standingOf), so an adopted record is "adopted", never "confirmed"; the
// person's own candidates wait apart; what another principal owns in the
// person scope is listed apart from what the budget left out; every fact
// names its facet and scope; the validity time is the read's.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { appendEvent } from "../../../src/events.ts";
import { retentionUsage } from "../../../src/plane/retention.ts";
import { createPlane, type PlaneDeps } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { readTwinProfile, standingOf } from "../../../src/twin/profile.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const AT = "2026-12-05T10:00:00Z";
const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:rm"],
  source: "user",
};
const HR: Actor = {
  id: "person:hr",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};

function fact(n: number, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: ID(n),
    class: "semantic",
    scope: "person:dana",
    owner: DANA.id,
    content: { facet: "expertise", key: `k${n}`, value: `value ${n}` },
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: `2026-11-${String(n).padStart(2, "0")}T00:00:00Z`,
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  } as MemoryItem;
}

function planeOf(extra: Partial<PlaneDeps> = {}) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: TWIN,
    newId: () => ID(900_000 + ++n),
    ...extra,
  });
  return { db, plane };
}

describe("standingOf", () => {
  const origin = (o: Partial<{ adopted: boolean; by_owner: boolean; accepted: boolean }>) => ({
    adopted: false,
    by_owner: false,
    accepted: false,
    ...o,
  });
  test("is the plane's record, never the item's claim", () => {
    expect(standingOf("user", origin({ by_owner: true }))).toBe("confirmed");
    expect(standingOf("import", origin({ adopted: true }))).toBe("adopted");
    expect(standingOf("user", origin({ adopted: true }))).toBe("adopted");
    expect(standingOf("import", origin({ adopted: true, accepted: true }))).toBe("confirmed");
    expect(standingOf("user", origin({}))).toBe("external");
    expect(standingOf("user", undefined)).toBe("external");
    expect(standingOf("model", origin({ by_owner: true }))).toBe("guessed");
    expect(standingOf("compaction", origin({ by_owner: true, accepted: true }))).toBe("guessed");
    expect(standingOf("external", origin({ by_owner: true }))).toBe("external");
  });
});

describe("the profile read after the review", () => {
  test("a read limit's cut is counted in omitted, to every reader", async () => {
    const { plane } = planeOf({ retrieval: { pipeline: "core", limit: 3 } });
    for (let n = 1; n <= 8; n++) {
      const w = await plane.write(DANA, fact(n), AT);
      expect(w.event.decision).toBe("allow");
    }
    const { profile } = await readTwinProfile(plane, DANA, "person:dana", { at: AT });
    expect(profile.facets.expertise.confirmed).toHaveLength(3);
    expect(profile.budget).toMatchObject({ omitted: 5, cut: 5, left_out: [] });
  });

  test("reads only the person's scope and the person's own items elsewhere, counting nothing else", async () => {
    const { plane, db } = planeOf();
    await plane.write(DANA, fact(1), AT);
    await plane.write(DANA, fact(2, { scope: "role:rm" }), AT);
    await plane.write(DANA, fact(3, { scope: "role:rm", owner: "person:lee" }), AT);
    await plane.write(HR, fact(4, { owner: HR.id }), AT);
    const { profile, event } = await readTwinProfile(plane, DANA, "person:dana", { at: AT });
    expect(profile.facets.expertise.confirmed.map((e) => [e.item_id, e.facet, e.scope])).toEqual([
      [ID(2), "expertise", "role:rm"],
      [ID(1), "expertise", "person:dana"],
    ]);
    expect(profile.not_owned?.map((l) => l.item_id)).toEqual([ID(4)]);
    expect(profile.not_owned?.[0]?.reason).toMatch(/owned by person:hr/);
    expect(profile.budget.left_out).toEqual([]);
    expect(event.reason).toMatch(/; narrowed by scope and owner$/);
    expect(retentionUsage(db).reads.get(ID(3)) ?? 0).toBe(0);
  });

  test("an adopted record is adopted, whatever its record claims, until the person accepts it", async () => {
    const { plane, db } = planeOf();
    const forged = fact(1, {
      provenance: { kind: "user", ref: "forged", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    });
    appendEvent(db, {
      id: ID(5000),
      ts: AT,
      op: "write",
      item_id: forged.id,
      actor: DANA.id,
      scope_from: null,
      scope_to: forged.scope,
      decision: "allow",
      reason: "adopted from store files: the record as listed",
      policy_id: "profile.twin/write/person",
      item: forged,
      schema_version: 1,
    });
    const { profile } = await readTwinProfile(plane, DANA, "person:dana", { at: AT });
    expect(profile.facets.expertise.adopted.map((e) => e.item_id)).toEqual([ID(1)]);
    expect(profile.facets.expertise.confirmed).toEqual([]);
  });

  test("the person's own candidates wait apart, outside the budget, and only the person sees them", async () => {
    const { plane } = planeOf();
    await plane.write(DANA, fact(1), AT);
    const held = await plane.write(DANA, fact(2, { status: "candidate" }), AT);
    expect(held.item?.status).toBe("candidate");
    const { profile } = await readTwinProfile(plane, DANA, "person:dana", { at: AT });
    expect(profile.waiting?.map((w) => [w.item_id, w.facet])).toEqual([[ID(2), "expertise"]]);
    expect(profile.budget.used).toBe(JSON.stringify(fact(1).content).length);
    const sam: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };
    expect(
      (await readTwinProfile(plane, sam, "person:dana", { at: AT })).profile.waiting,
    ).toBeNull();
  });

  test("takes the validity time from the read it was given", async () => {
    const { plane } = planeOf();
    await plane.write(DANA, fact(1), AT);
    const at = "2026-11-02T00:00:00Z";
    const { profile } = await readTwinProfile(plane, DANA, "person:dana", { at: AT, valid_at: at });
    expect(profile.valid_at).toBe(at);
    expect(profile.at).toBe(AT);
  });
});
