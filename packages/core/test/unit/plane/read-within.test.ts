// Card TW6's review fix pass: the narrowed read (ReadQuery.within). A read
// narrowed to scopes, an owner and classes returns, explains and counts for
// utility only the items it matches; it drops an item reached only through a
// grant the read filter does not admit before counting, so the reader's
// answer and read event are the same whether such items exist; its reason
// says it was narrowed, naming no value; and, when asked, it answers each
// returned item's origin from the log and the reader's own held candidates
// apart. Absent, the read is the one it always was.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { appendEvent } from "../../../src/events.ts";
import { retentionUsage } from "../../../src/plane/retention.ts";
import { createPlane, type Plane, readNarrowedBy } from "../../../src/plane.ts";
import { loadPreset, parsePolicy } from "../../../src/policy/load.ts";
import type { Grant, MemoryItem, Policy } from "../../../src/schema.ts";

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
const SAM: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };
const grant = (expires: string, cls: Grant["class"] = "semantic"): Grant => ({
  to: "person:sam",
  class: cls,
  mode: "read",
  expires,
});

function item(n: number, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: ID(n),
    class: "semantic",
    scope: "person:dana",
    owner: DANA.id,
    content: `note ${n}`,
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00Z",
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

function planeOf(policy: Policy = TWIN) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => ID(900_000 + ++n),
  });
  return { db, plane };
}

async function write(plane: Plane, it: MemoryItem, as: Actor = DANA, at = AT) {
  const w = await plane.write(as, it, at);
  expect(w.event.decision, w.event.reason).toBe("allow");
}

describe("a narrowed read", () => {
  test("keeps the items in its scopes or of its owner, of its classes, and says it was narrowed", async () => {
    const { plane } = planeOf();
    await write(plane, item(1));
    await write(plane, item(2, { scope: "role:rm" }));
    await write(plane, item(3, { scope: "role:rm", owner: "person:lee" }));
    await write(plane, item(4, { class: "episodic" }));
    const r = await plane.read(DANA, {
      at: AT,
      within: { scopes: ["person:dana"], owner: DANA.id, classes: ["semantic"] },
    });
    expect(r.items.map((i) => i.id).sort()).toEqual([ID(1), ID(2)]);
    expect(r.explanations.map((e) => e.item_id).sort()).toEqual([ID(1), ID(2)]);
    expect(r.event.item_ids?.sort()).toEqual([ID(1), ID(2)]);
    expect(r.event.reason).toMatch(/^returned 2 of 2 candidates; 0 filtered/);
    expect(r.event.reason).toMatch(/; narrowed by scope, owner and class$/);
    expect(readNarrowedBy(r.event)).toBe("scope, owner and class");
    // Absent, the same plane reads every item, with no clause.
    const all = await plane.read(DANA, { at: AT });
    expect(all.items).toHaveLength(4);
    expect(all.event.reason).not.toContain("narrowed");
    expect(readNarrowedBy(all.event)).toBeNull();
    expect(Object.keys(all)).toEqual(["items", "explanations", "filtered", "event"]);
  });

  test("counts only what it returned toward utility", async () => {
    const { plane, db } = planeOf();
    await write(plane, item(1));
    await write(plane, item(2, { scope: "role:rm" }));
    await plane.read(DANA, { at: AT, within: { scopes: ["person:dana"] } });
    const usage = retentionUsage(db);
    expect(usage.reads.get(ID(1))).toBe(1);
    expect(usage.reads.get(ID(2)) ?? 0).toBe(0);
  });

  test("drops a grant-reached item the filter does not admit before counting: the same answer whether it exists", async () => {
    const live = "2027-03-01T00:00:00Z";
    // The medium preset: its first write is not held to the grant rules, so a
    // grant of another class than its item's can be planted as a store's could.
    const read = async (extra: MemoryItem[]) => {
      const { plane } = planeOf(loadPreset("medium"));
      await write(plane, item(1, { grants: [grant(live)] }));
      for (const x of extra) await write(plane, x, DANA, "2026-11-01T00:00:00Z");
      return plane.read(SAM, { at: AT, within: { scopes: ["person:dana"], owner: DANA.id } });
    };
    const expired = item(2, { grants: [grant("2026-11-20T00:00:00Z")] });
    const wrongClass = item(4, { grants: [grant(live, "episodic")] });
    const none = await read([]);
    for (const extra of [[expired], [wrongClass], [expired, wrongClass]]) {
      const some = await read(extra);
      expect(some.filtered).toBe(0);
      expect(some.event.reason).toBe(none.event.reason);
      expect(some.items.map((i) => i.id)).toEqual([ID(1)]);
    }
    expect(none.event.reason).toMatch(/0 by a grant's class or expiry/);
    // A plain read keeps ADR 0047's counting: the expired grant is counted.
    const { plane } = planeOf(loadPreset("medium"));
    await write(plane, item(1, { grants: [grant(live)] }));
    await write(plane, expired, DANA, "2026-11-01T00:00:00Z");
    expect((await plane.read(SAM, { at: AT })).filtered).toBe(1);
  });

  test("answers each returned item's origin from the log, never from the item", async () => {
    const { plane, db } = planeOf();
    await write(plane, item(1));
    // An item another principal wrote into dana's scope, owned by dana.
    await write(plane, item(2), {
      id: "person:hr",
      level: "person",
      memberships: ["person:dana"],
      source: "user",
    });
    // An item whose first write was an adoption, forged as dana's own words.
    const forged = item(3, {
      provenance: {
        kind: "import",
        ref: "forged",
        hash: `sha256:${"0".repeat(64)}`,
        actor: DANA.id,
      },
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
    const r = await plane.read(DANA, {
      at: AT,
      within: { scopes: ["person:dana"], origins: true },
    });
    expect(r.origins).toMatchObject({
      [ID(1)]: { adopted: false, by_owner: true, accepted: false },
      [ID(2)]: { adopted: false, by_owner: false, accepted: false },
      [ID(3)]: { adopted: true, by_owner: false, accepted: false },
    });
    const plain = await plane.read(DANA, { at: AT, within: { scopes: ["person:dana"] } });
    expect(plain.origins).toBeUndefined();
  });

  test("shows the reader its own held candidates apart, and nobody else's", async () => {
    const { plane } = planeOf();
    await write(plane, item(1));
    await write(plane, item(2, { status: "candidate" }));
    const own = await plane.read(DANA, { at: AT, within: { scopes: ["person:dana"], held: true } });
    expect(own.items.map((i) => i.id)).toEqual([ID(1)]);
    expect(own.held?.map((i) => i.id)).toEqual([ID(2)]);
    expect(own.event.item_ids).toEqual([ID(1)]);
    const hr: Actor = { id: "person:hr", level: "person", memberships: ["person:dana"] };
    const other = await plane.read(hr, { at: AT, within: { scopes: ["person:dana"], held: true } });
    expect(other.held).toEqual([]);
  });

  test("narrowed to what the filter admits, it counts nothing else, in a readable scope too (card TW13)", async () => {
    const { plane } = planeOf();
    await write(plane, item(1));
    await write(plane, item(2, { status: "candidate" }));
    await write(plane, item(3, { scope: "role:rm", valid_from: "2027-01-01T00:00:00Z" }));
    // Without it, the reader's own candidate and a not yet valid role item are counted.
    const counted = await plane.read(DANA, { at: AT, within: { owner: DANA.id } });
    expect(counted.items.map((i) => i.id)).toEqual([ID(1)]);
    expect(counted.filtered).toBe(2);
    expect(counted.event.reason).toMatch(/^returned 1 of 3 candidates; 2 filtered/);
    const admitted = await plane.read(DANA, {
      at: AT,
      within: { owner: DANA.id, admitted: true },
    });
    expect(admitted.items.map((i) => i.id)).toEqual([ID(1)]);
    expect(admitted.filtered).toBe(0);
    expect(admitted.event.reason).toMatch(/^returned 1 of 1 candidates; 0 filtered/);
    expect(admitted.event.reason).toMatch(/; narrowed by owner and admitted$/);
    expect(readNarrowedBy(admitted.event)).toBe("owner and admitted");
  });

  test("refuses a narrowing that names nothing, or a value that is not a scope, owner or class", async () => {
    const { plane } = planeOf();
    for (const within of [
      {},
      { scopes: ["nope"] },
      { owner: "" },
      { scopes: ["org"], classes: ["fact"] },
      { scopes: ["org"], extra: 1 },
      // Card TW13: admitted is a boolean, and a held candidate is never admitted.
      { owner: DANA.id, admitted: "yes" },
      { owner: DANA.id, admitted: true, held: true },
      // Card TW13's review: the owner the log names needs an owner.
      { scopes: ["org"], logOwner: true },
      { owner: DANA.id, logOwner: 1 },
    ])
      await expect(plane.read(DANA, { at: AT, within: within as never })).rejects.toThrow(
        InvalidCallError,
      );
  });
});
