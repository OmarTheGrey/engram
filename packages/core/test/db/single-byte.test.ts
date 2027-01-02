// Card GV59 (since #415; found by the residue check): a Postgres database in an
// encoding of single bytes, as Windows' initdb makes one unless it is told
// otherwise, holds a log whose text it has. A statement of the plane's own that
// sent a character such an encoding lacks, though neither the log nor the call
// held one, failed every promotion there. Held here with plain letters alone,
// the approval queue's tables complete and behind the log: a write, a read, a
// guard, an approval, a promotion, an export, a rebuild, the projection's check
// and an offboarding.
import { createFakeAdapter } from "@engram/adapters";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openPostgres } from "../../src/db/postgres.ts";
import { rebuild } from "../../src/events.ts";
import { verifyProjection } from "../../src/log/projection-verify.ts";
import { fillApprovals } from "../../src/plane/approval-fill.ts";
import { createPlane, offboard, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";
import { freshSchema } from "./backends.ts";
import { useServerOfItsOwn } from "./own-server.ts";

const person = (name: string): Actor => ({
  ...{ id: `person:${name}`, level: "person", source: "user" },
  memberships: [`person:${name}`, "team:x", "role:lead"],
});
const [DANA, SAM] = [person("dana"), person("sam")];
const POLICY: Policy = (() => {
  const base = testPolicy();
  return { ...base, write: base.write.map((r) => ({ ...r, requires_review: true })) };
})();

describe("a log in a WIN1252 database", () => {
  // A server of its own: dropping a database waits for the files of every
  // other test on the run's (own-server.ts), three minutes in a whole run.
  const server = useServerOfItsOwn();
  const name = `${freshSchema()}_win1252`;
  const admin = async (sql: string) => {
    const url = server.url();
    if (url === undefined) return;
    const client = postgres(url, { max: 1, onnotice: () => {} });
    await client.unsafe(sql);
    await client.end();
  };
  beforeAll(
    () =>
      admin(
        `CREATE DATABASE ${name} ENCODING 'WIN1252' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`,
      ),
    180_000,
  );
  afterAll(() => admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`), 180_000);

  test.skipIf(server.skip)(
    "takes every act on text it has",
    async () => {
      const place = new URL(server.url() as string);
      place.pathname = `/${name}`;
      const db: Db = openPostgres(place.href);
      try {
        expect(db.prepare("SHOW server_encoding").get()).toEqual({ server_encoding: "WIN1252" });
        migrate(db);
        let n = 0;
        const deps: PlaneDeps = {
          ...{ db, adapter: createFakeAdapter(), policy: POLICY },
          newId: () => id(900_000 + ++n),
          retrieval: { pipeline: "index" },
        };
        const plane = createPlane(deps);
        const put = async (k: number, over: Partial<MemoryItem>) => {
          const w = await plane.write(DANA, item(k, { owner: DANA.id, ...over }), AT);
          expect(w.event.decision, w.event.reason).toBe("allow");
        };
        for (const k of [1, 2, 3, 4])
          await put(k, { scope: "team:x", content: `amber words ${k % 3}` });
        await put(5, { scope: DANA.id, content: "amber of her own" });
        await put(6, { scope: "role:lead", content: "amber of the role" });
        const approve = async (k: number, decision: "allow" | "deny" = "allow") => {
          const r = await plane.promote(SAM, id(k), "team:x", AT, { review: true });
          expect(r.event.decision, r.event.reason).toBe(decision);
        };
        expect(await plane.approvals(SAM, AT)).toHaveLength(5);
        await approve(1);
        // The same with the queue's tables behind the log, by the scans.
        db.exec("UPDATE projection_head SET approvals = NULL WHERE k = 0");
        await approve(2);
        expect((await plane.approvals(SAM, AT)).map((r) => r.state)).toContain("approved");
        // Another active item holds these words.
        await approve(4, "deny");
        expect(fillApprovals(db).done).toBe(true);
        await approve(3);
        const active = [id(1), id(2), id(3)];
        expect((await plane.read(SAM, { at: AT })).items.map((i) => i.id).sort()).toEqual(active);
        expect((await plane.read(SAM, { text: "amber", at: AT })).items).toHaveLength(3);
        const guard = await plane.guard(SAM, { question: "which amber?", at: AT });
        expect(guard.items.map((i) => i.id).sort()).toEqual(active);
        expect((await plane.export(DANA, AT)).rows).toHaveLength(6);
        expect(verifyProjection(db).first).toBeNull();
        rebuild(db);
        expect(verifyProjection(db).first).toBeNull();
        const roles = [{ scope: "role:lead", successor: SAM.id }];
        const left = await offboard(deps, DANA, { person: DANA.id, roles }, AT);
        expect(left.erased.items).toEqual([id(5)]);
        expect(verifyProjection(db).first).toBeNull();
      } finally {
        db.close();
      }
    },
    60_000,
  );
});
