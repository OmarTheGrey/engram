// Card GV53 (card GV10's final review, point 3): card GV3's oracle reach
// (test-only, projection-seam.ts) knows nothing of clearance, so items.ts
// reachOf keeps it to what the clearance names. Its items were filtered, but
// its contents and hashes were passed through, so an item above the reader's
// clearance could still be read by id through the oracle's reach. Now all
// four of its reads keep it out.
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { reachOf } from "../../src/items.ts";
import { type ClearSql, clearPartition } from "../../src/policy/clearance.ts";
import { PROJECTION_OVERRIDES, type Reach } from "../../src/projection-seam.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { testPolicy } from "./plane/helpers.ts";

const eve: Actor = { id: "person:eve", level: "person", memberships: ["team:ops"], source: "user" };

const shaped = (id: string, sensitivity: string | undefined): MemoryItem =>
  ({
    id,
    scope: "team:ops",
    owner: "person:dan",
    class: "semantic",
    status: "active",
    content: `content of ${id}`,
    ...(sensitivity === undefined ? {} : { sensitivity }),
  }) as unknown as MemoryItem;

describe("the oracle reach under clearance (card GV10's final review, point 3)", () => {
  test("an item above clearance is out of items, contents and hashOf alike; one within it is in all three", () => {
    const low = shaped("00000000-0000-7000-8000-000000000001", undefined);
    const high = shaped("00000000-0000-7000-8000-000000000002", "sensitive");
    const oracle: Reach = {
      items: [low, high],
      contents: (ids) =>
        new Map(
          ids.flatMap((id) =>
            [low, high].filter((i) => i.id === id).map((i) => [id, i.content] as const),
          ),
        ),
      hashOf: (id) => (id === low.id || id === high.id ? `hash of ${id}` : undefined),
      now: () => {
        throw new Error("not asked here");
      },
    };
    const db = openSqlite(":memory:");
    PROJECTION_OVERRIDES.set(db, { reach: () => oracle });
    const clear: ClearSql = { owner: eve.id, partitions: [clearPartition(low)] };
    const reach = reachOf(db, testPolicy(), eve, clear);
    expect(reach.items.map((i) => i.id)).toEqual([low.id]);
    expect([...reach.contents([low.id, high.id]).keys()]).toEqual([low.id]);
    expect(reach.hashOf(low.id)).toBe(`hash of ${low.id}`);
    expect(reach.hashOf(high.id)).toBeUndefined();
    // Without clearance the oracle's reach is its own, whole.
    const whole = reachOf(db, testPolicy(), eve);
    expect(whole).toBe(oracle);
    db.close();
  });
});
