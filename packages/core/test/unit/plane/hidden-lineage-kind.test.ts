// Card GV62: a write that names an item its writer may not read is answered as
// one that names an id the log never held, the same words or not. The kind,
// version and author of the words first held (card TW61) were read from any
// item in a scope the writer reads, a clearance or a withhold aside. SQLite and
// embedded Postgres.
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { itemById } from "../../../src/items.ts";
import { createPlane } from "../../../src/plane.ts";
import { forEachBackend } from "../../db/backends.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const TEAM = "team:platform";
const actor = (name: string, ...groups: string[]): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, TEAM, ...groups],
  source: "user",
});
const WORDS = "the physio is on mondays";
const policy = testPolicy({
  sensitivity: {
    categories: ["general", "health"],
    clearance: [
      { member: "role:hr", reach: { general: "sensitive", health: "sensitive" } },
      { reader: "person", reach: { general: "normal" } },
    ],
  },
});

forEachBackend((backend) => {
  test("the same words under a hidden lineage id tell nothing of the hidden item; under a readable one they keep its kind", async () => {
    const answers: string[] = [];
    for (const held of [true, false]) {
      const db = backend.open();
      migrate(db);
      let n = 0;
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy,
        newId: () => id(900_000 + ++n),
      });
      // A document's words, so a writer who may read them records them at that kind.
      if (held) {
        const w = await plane.write(
          { ...actor("omar", "role:hr"), source: "document" },
          item(1, {
            content: WORDS,
            sensitivity: "sensitive",
            category: "health",
            schema_version: 2,
          }),
          AT,
        );
        expect(w.event.decision, w.event.reason).toBe("allow");
      }
      const copy = (m: number, who: Actor) =>
        plane.write(who, item(m, { owner: who.id, content: WORDS, lineage: [id(1)] }), AT);
      const pat = await copy(2, actor("pat"));
      expect(pat.event.decision, pat.event.reason).toBe("allow");
      expect(itemById(db, id(2))?.provenance.kind).toBe("user");
      answers.push(`${pat.event.policy_id} ${pat.event.reason} ${JSON.stringify(pat.item)}`);
      if (held) {
        const hana = await copy(3, actor("hana", "role:hr"));
        expect(hana.event.decision, hana.event.reason).toBe("allow");
        expect(itemById(db, id(3))?.provenance.kind).toBe("document");
      }
      db.close();
    }
    expect(answers[0]).toBe(answers[1]);
  });
});
