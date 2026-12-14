// Card GV31's fix pass: two places card GV31's noninterference property found
// breaking card TW11's rule that an item a withhold keeps from a reader is
// answered as one never shared with it. Each test fails on the code before
// the fix (checkProcedure read the item with itemById; the subject access
// report counted a withheld granted item).
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { strictContentHash } from "../../../src/content-hash.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { REPLAY_THRESHOLD } from "../../../src/distill/validate.ts";
import { checkProcedure } from "../../../src/plane/procedures.ts";
import { createPlane } from "../../../src/plane.ts";
import { loadPreset } from "../../../src/policy/load.ts";
import { subjectAccessOf } from "../../../src/portable.ts";
import type { MemoryItem } from "../../../src/schema.ts";

const AT = "2026-12-14T09:00:00.000Z";
const ID = (n: number) => `01970000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const ANN: Actor = {
  id: "person:ann",
  level: "person",
  memberships: ["person:ann"],
  source: "user",
};
const BOB: Actor = {
  id: "person:bob",
  level: "person",
  memberships: ["person:bob"],
  source: "user",
};

function setup() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 100;
  const deps = {
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => ID(++n),
  };
  return { deps, plane: createPlane(deps) };
}

const granted = (
  id: string,
  content: MemoryItem["content"],
  cls: MemoryItem["class"],
): MemoryItem =>
  ({
    id,
    class: cls,
    scope: BOB.id,
    owner: BOB.id,
    content,
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: BOB.id },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00.000Z",
    valid_to: null,
    ttl: null,
    grants: [{ to: ANN.id, class: cls, mode: "read", expires: "2027-06-01T00:00:00.000Z" }],
    version: 1,
    lineage: [],
    status: cls === "procedural" ? "candidate" : "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

describe("an item a withhold keeps from the reader is answered as one never shared (card TW11)", () => {
  it("the procedure check of a withheld item answers as for an unknown id, naming no scope", async () => {
    const { deps, plane } = setup();
    const content = {
      body: "# Deploy\n\nUse when shipping.\n\n## Steps\n\n1. Deploy.\n",
      tools: [],
    };
    const item = granted(ID(1), content, "procedural");
    expect((await plane.write(BOB, item, AT)).event.decision).toBe("allow");
    expect((await plane.withhold(BOB, { item_id: item.id }, AT)).event.decision).toBe("allow");
    const replay = (id: string) => ({
      item_id: id,
      content_hash: strictContentHash(content),
      induced_from: [],
      threshold: REPLAY_THRESHOLD,
      outcomes: ["t1", "t2", "t3", "t4", "t5"].flatMap((task) =>
        [1, 2, 3].map((seed) => ({ task, seed, without: 0, with: 1 })),
      ),
    });
    const held = checkProcedure(deps, ANN, item.id, replay(item.id), AT);
    const unknown = checkProcedure(deps, ANN, ID(2), replay(ID(2)), AT);
    expect(held.decision.reason).toBe(
      `item ${item.id} is not one person:ann can access, so it cannot promote it`,
    );
    expect(held.decision.reason).not.toContain("person:bob");
    expect(held.decision.reason.replace(item.id, "<id>")).toBe(
      unknown.decision.reason.replace(ID(2), "<id>"),
    );
  });

  it("the subject access report does not count a withheld item granted to the subject", async () => {
    const { deps, plane } = setup();
    const item = granted(ID(3), "bob's deploy window", "semantic");
    expect((await plane.write(BOB, item, AT)).event.decision).toBe("allow");
    const before = await plane.export(ANN, AT);
    const shared = subjectAccessOf(deps.db, deps.policy, ANN, before.rows, AT);
    expect(shared.granted).toEqual({ shown: [item.id], withheld: 0 });
    expect((await plane.withhold(BOB, { item_id: item.id }, AT)).event.decision).toBe("allow");
    const after = await plane.export(ANN, AT);
    expect(subjectAccessOf(deps.db, deps.policy, ANN, after.rows, AT).granted).toEqual({
      shown: [],
      withheld: 0,
    });
  });
});
