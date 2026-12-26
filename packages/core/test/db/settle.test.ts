// Card GV21's third review, on embedded Postgres.
//
// A COMMIT whose answer never came may still be running on the server. The
// caller is told to look before it acts again; a look that did not wait for
// that commit found nothing, and the act made again on the strength of it stored
// the memory twice. So after a loss in doubt the handle's next call first takes
// the log's lock, which the commit holds until it ends: the look is of the log
// with the outcome, or the call fails and says to wait. The commit is held by an
// advisory lock another session keeps, not by a time, so the machine's load
// decides nothing.
//
// And a handle whose session was changed by a bare SET, which a loss closes,
// says that a commit was in doubt as any other handle does.
import { createFakeAdapter } from "@engram/adapters";
import { afterEach, describe, expect, test } from "vitest";
import { type Db, DbConnectionLostError } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { itemById } from "../../src/items.ts";
import { createPlane, GUARD_CONNECTION_LOST_ID } from "../../src/plane.ts";
import { loadPreset } from "../../src/policy/load.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { freshSchema, openInSchema, postgresUrl } from "./backends.ts";

const url = postgresUrl();
const AT = "2026-12-25T09:00:00Z";
const DANA = {
  id: "person:dana",
  level: "person" as const,
  memberships: ["person:dana"],
  source: "user" as const,
};
const HELD = 777_001;
const id = (n: number) => `01970000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const note = (n: number) =>
  ({
    id: id(n),
    class: "semantic",
    scope: DANA.id,
    owner: DANA.id,
    content: "the pager rotates on fridays",
    provenance: { kind: "user", ref: "gv21", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

const opened: Db[] = [];
afterEach(() => {
  for (const db of opened.splice(0))
    try {
      db.close();
    } catch {
      // closed by the test
    }
});
const keep = (db: Db) => {
  opened.push(db);
  return db;
};

/** A log and an administrator beside it; `trigger` runs at the COMMIT of the next event once armed. */
function deployment(trigger: string) {
  const schema = freshSchema();
  const direct = keep(openInSchema(url as string, schema));
  migrate(direct);
  direct.exec(`CREATE TABLE arm (k INTEGER);
CREATE FUNCTION at_commit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM arm;
  IF NOT FOUND THEN RETURN NULL; END IF;
  ${trigger}
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER at_commit AFTER INSERT ON events DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION at_commit();`);
  let n = 0;
  const plane = (db: Db) =>
    createPlane({
      db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
      timer: () => 0,
    });
  return { schema, direct, plane, arm: () => direct.exec("INSERT INTO arm VALUES (1)") };
}

/** Held until the other session lets its lock go, whatever cancels the statement meanwhile. */
const STALL = `LOOP
    BEGIN PERFORM pg_advisory_xact_lock(${HELD}); EXIT; EXCEPTION WHEN query_canceled THEN NULL; END;
  END LOOP;`;

describe.skipIf(url === undefined)(
  "a commit the server is still working on when its caller gives up",
  () => {
    test("is waited for: no look answers before it has ended, the look then finds it, and the act made again under its id is one memory", async () => {
      const { schema, direct, plane: over, arm } = deployment(STALL);
      const db = keep(
        openInSchema(url as string, schema, { timeoutMs: 2000, reconnectMs: 30_000 }),
      );
      const plane = over(db);
      const failure = (call: () => unknown) => {
        try {
          call();
        } catch (e) {
          return e as DbConnectionLostError;
        }
        throw new Error("it answered while the commit was still running");
      };
      direct.prepare(`SELECT pg_advisory_lock(${HELD})`).get();
      arm();
      const first = await plane.write(DANA, note(1), AT).catch((e: unknown) => e);
      expect(first).toBeInstanceOf(DbConnectionLostError);
      expect((first as DbConnectionLostError).in_doubt).toBe(true);
      // While it runs: the look, a read, and the act made again each say to wait.
      for (const look of [() => plane.events(), () => itemById(db, id(1))]) {
        const e = failure(look);
        expect(e).toBeInstanceOf(DbConnectionLostError);
        expect(e).toMatchObject({ waiting: true, in_doubt: false });
      }
      const again = await plane.write(DANA, note(1), AT).catch((e: unknown) => e);
      expect(again).toMatchObject({
        name: "DbConnectionLostError",
        waiting: true,
        in_doubt: false,
      });
      // A guard releases nothing meanwhile: what it would read may be behind that commit.
      const guarded = await plane.guard(DANA, { question: "pager", at: AT, deadline_ms: 200 });
      expect(guarded).toMatchObject({ items: [], policy_id: GUARD_CONNECTION_LOST_ID });
      // The server finishes it.
      direct.prepare(`SELECT pg_advisory_unlock(${HELD})`).get();
      const seen = plane.events().filter((e) => e.item_id === id(1));
      expect(seen.map((e) => e.decision)).toEqual(["allow"]);
      expect((await plane.write(DANA, note(1), AT)).item?.id).toBe(id(1));
      const same = direct
        .prepare("SELECT count(*) AS n FROM items WHERE status = 'active' AND body LIKE ?")
        .get("%the pager rotates on fridays%");
      expect(Number(same?.n)).toBe(1);
    }, 120_000);
  },
);

describe.skipIf(url === undefined)("a commit lost on a handle a bare SET changed", () => {
  test("is said to be in doubt, though the loss closes the handle", async () => {
    const {
      schema,
      direct,
      plane: over,
      arm,
    } = deployment("PERFORM pg_terminate_backend(pg_backend_pid());");
    const db = keep(openInSchema(url as string, schema));
    db.exec("SET application_name TO 'by hand'");
    arm();
    const lost = await over(db)
      .write(DANA, note(1), AT)
      .catch((e: unknown) => e);
    expect(lost).toMatchObject({ name: "DbConnectionLostError", in_doubt: true });
    expect((lost as Error).message).toMatch(/the Db is closed/);
    expect(db.ended?.()).toMatch(/connection to Postgres was lost/);
    expect(direct.prepare("SELECT 1 AS one").get()).toEqual({ one: 1 });
  }, 60_000);
});
