// Card TW8, step 5 (the Twin plan's rule 10: what a card stores about a
// person is erased with the person). Card TW40 created the register of
// person-keyed side tables (side-tables.ts) and the offboarding's sweep over
// it. Card TW8 keeps no table of its own (ADR 0067): a confirmation's link is
// read from the statement's event, which the offboarding redacts with the
// person's items. So after Dana confirms a guess, declares an opt-out and is
// offboarded, no row of any registered table names her, no confirmation of
// hers is left to read, the deletion report counts what each table lost,
// and Sam's confirmation and rows stay. Real Plane over the fake adapter,
// under the twin profile, on SQLite and embedded Postgres.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { confirmationsOf } from "../../../src/plane/confirm.ts";
import { markReviewFirst } from "../../../src/plane/hold.ts";
import { offboard } from "../../../src/plane/offboard.ts";
import { type Actor, createPlane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { PERSON_TABLES } from "../../../src/side-tables.ts";
import { forEachBackend } from "../../db/backends.ts";
import { id } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
/** Card TW18's fix pass (review item 4): an owner's route, so review-first marks may be set. */
const ROUTED: Policy = {
  ...TWIN,
  id: "profile.twin+holds",
  approval: { routes: [{ scope: "person", approvers: ["owner"] }] },
};
const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const sam: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const T0 = "2026-12-01T09:00:00Z";
const T1 = "2026-12-01T10:00:00Z";
const T2 = "2026-12-01T11:00:00Z";

const guess = (n: number, owner: string): MemoryItem =>
  ({
    id: id(n),
    class: "semantic",
    scope: owner,
    owner,
    content: `${owner} prefers short meetings, guess ${n}.`,
    provenance: {
      kind: "model",
      ref: "session/1",
      hash: `sha256:${"0".repeat(64)}`,
      actor: owner,
      model: "scripted/agent",
    },
    confidence: 0.7,
    valid_from: "2026-11-30T09:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

forEachBackend((backend) => {
  describe(`card TW8 on ${backend.name}: a confirmation goes with its person`, () => {
    test("after Dana confirms a guess and is offboarded, nothing names her: no registered row, no confirmation; Sam's stay", async () => {
      const db = backend.migrated();
      try {
        migrate(db);
        let n = 0;
        const deps = {
          db,
          adapter: createFakeAdapter(),
          policy: ROUTED,
          newId: () => id(900_000 + ++n),
        };
        const plane = createPlane(deps);
        await plane.write({ ...dana, source: "model" }, guess(1, dana.id), T0);
        await plane.write({ ...sam, source: "model" }, guess(2, sam.id), T0);
        expect((await plane.confirm(dana, id(1), T1)).decision).toBe("allow");
        expect((await plane.confirm(sam, id(2), T1)).decision).toBe("allow");
        await plane.declareConsent(dana, { scope: dana.id, topic: "salary" }, T1);
        // Card TW19's review, finding 7: her voice lock goes with her too.
        expect((await plane.lockVoice(dana, T1, { locked: true })).decision).toBe("allow");
        // Card TW18's fix pass (review item 4): a review-first mark of hers, and
        // Sam's mark naming her as an asker, go with her on every backend.
        expect((await markReviewFirst(deps, dana, { facet: "expertise" }, T1)).decision).toBe(
          "allow",
        );
        expect((await markReviewFirst(deps, sam, { asker: dana.id }, T1)).decision).toBe("allow");
        const naming = (who: string) =>
          PERSON_TABLES.flatMap((t) =>
            db
              .prepare(`SELECT * FROM ${t.table}`)
              .all()
              .filter((row) => Object.values(row).some((v) => String(v).includes(who))),
          );
        expect(naming(dana.id)).toHaveLength(4);
        expect(confirmationsOf(db, dana.id)).toHaveLength(1);

        const report = await offboard(deps, dana, { person: dana.id, roles: [] }, T2);
        expect(report.decision, report.reason).toBe("allow");
        expect(naming(dana.id)).toEqual([]);
        expect(report.erased.side_table_rows).toEqual({
          consent_opt_outs: 1,
          withholds: 0,
          voice_locks: 1,
          review_marks: 2,
        });
        // Her statement's event is redacted: no link of hers is left to read.
        expect(confirmationsOf(db, dana.id)).toEqual([]);
        // Sam's confirmation stays, read from his statement's event.
        expect(confirmationsOf(db, sam.id).map((l) => l.proposal_id)).toEqual([id(2)]);
      } finally {
        db.close();
      }
    });
  });
});
