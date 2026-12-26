// Card GV62: a close never changes whose words they are, whatever label it
// states: a label says who reads the words. The plane and the oracle read it
// so. SQLite and embedded Postgres.
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { itemById } from "../../../src/items.ts";
import { isClose } from "../../../src/oracle.ts";
import { createPlane } from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const AGENT: Actor = { ...DANA, source: "model" };
const HIGH = { sensitivity: "sensitive", category: "health", schema_version: 2 } as const;

forEachBackend((backend) => {
  test("an agent's close of a person's item keeps them its author, with no label, the same, or a higher one stated", async () => {
    for (const [held, stated] of [
      [HIGH, {}],
      [HIGH, HIGH],
      [{}, { sensitivity: "private", schema_version: 2 }],
    ] as const) {
      const db = backend.open();
      migrate(db);
      let n = 0;
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy(),
        newId: () => id(900_000 + ++n),
      });
      await plane.write(DANA, item(1, { scope: DANA.id, owner: DANA.id, ...held }), AT);
      const before = itemById(db, id(1)) as MemoryItem;
      const { sensitivity: _s, category: _c, ...bare } = before;
      const close = {
        ...bare,
        schema_version: 1,
        ...stated,
        version: 2,
        store_ref: null,
        valid_to: "2026-10-20T00:00:00Z",
      } as MemoryItem;
      const w = await plane.write(AGENT, close, AT);
      expect(w.event.decision, w.event.reason).toBe("allow");
      const after = itemById(db, id(1)) as MemoryItem;
      expect(after.valid_to).toBe("2026-10-20T00:00:00Z");
      expect(after.provenance, JSON.stringify(stated)).toEqual(before.provenance);
      expect(isClose(before, after)).toBe(true);
      // The words changed too: that is a rewrite, and the agent's.
      const rewrite = {
        ...after,
        version: 3,
        content: "other",
        valid_to: "2026-10-19T00:00:00Z",
        store_ref: null,
      };
      await plane.write(AGENT, rewrite as MemoryItem, AT);
      expect(itemById(db, id(1))?.provenance.kind).toBe("model");
      db.close();
    }
  });
});
