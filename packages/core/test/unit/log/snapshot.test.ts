// Card GV19's unit tests, on SQLite and embedded Postgres: what the property
// (test/property/snapshot.test.ts) does not pin. A log never cut keeps no
// snapshot, opens as before and rebuilds from every event; the cut's
// boundary commits to its snapshot's digest and the chain verifies with it;
// an offboarding's residue check reads the snapshot table, decompressed, and
// finds nothing of the erased person once the erasure dropped it (and finds
// the canary while a snapshot holds it, so the check can fail); at most
// SNAPSHOTS_KEPT are kept; a rebuild moves the reach epoch's generation
// (card GV52, row 9); and the final sigma is folded (card GV52, row 40),
// migration 19 re-indexing what an earlier tokeniser left.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import type { Db } from "../../../src/db/db.ts";
import { MIGRATIONS, migrate } from "../../../src/db/migrate.ts";
import { appendEvent, openProjection, rebuild } from "../../../src/events.ts";
import { chainVersion, keepChain } from "../../../src/log/chain.ts";
import { rollupReads } from "../../../src/log/rollup.ts";
import {
  decodeSnapshot,
  SNAPSHOTS_KEPT,
  snapshotRows,
} from "../../../src/log/snapshot.ts";
import { verifyChain } from "../../../src/log/verify.ts";
import { createPlane, offboard, type PlaneDeps } from "../../../src/plane.ts";
import { fetchIndexed, postingOf, wordTerms } from "../../../src/plane/text-index.ts";
import { findResidue } from "../../../src/residue.ts";
import { forEachBackend } from "../../db/backends.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../plane/helpers.ts";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead"],
  source: "user",
};
const LEE: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee", "role:lead"],
  source: "user",
};
const CANARY = "canary-gv19-9f3e1c";
const signer = fixedSigner();

function system(db: Db, chained = true) {
  migrate(db);
  if (chained) keepChain(db, seededKeeper(7));
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: testPolicy(),
    newId: () => id(900_000 + ++n),
  };
  return { deps, plane: createPlane(deps) };
}

/** An item of Dana's, written by her. */
const dana = (n: number, over: Parameters<typeof item>[1] = {}) =>
  item(n, {
    owner: DANA.id,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"ab".repeat(32)}`, actor: DANA.id },
    ...over,
  });

const rollup = (db: Db) =>
  rollupReads(db, { at: AT, signer, verify: ed25519Check, write: () => undefined });

const count = (db: Db, sql: string) => Number(db.prepare(sql).get()?.n ?? 0);

forEachBackend((backend) => {
  describe("the snapshot at open", () => {
    test("a log never cut keeps no snapshot, opens as before and rebuilds from every event", async () => {
      const db = backend.open();
      const s = system(db);
      await s.plane.write(DANA, dana(1, { scope: "person:dana" }), AT);
      await s.plane.read(DANA, { at: AT });
      expect(snapshotRows(db)).toEqual([]);
      expect(openProjection(db)).toBeNull();
      const r = rebuild(db);
      expect(r.from).toBe("events");
      expect(r.snapshot).toBeNull();
      expect(r.refused).toEqual([]);
      expect(r.replayed).toBe(2);
      // No cut, no version entry: the chain stays at version 2.
      expect(chainVersion(db)).toBe(2);
      db.close();
    });

    test("the cut's boundary commits to the snapshot's digest, and the chain verifies with it", async () => {
      const db = backend.open();
      const s = system(db);
      await s.plane.write(DANA, dana(2, { scope: "role:lead" }), AT);
      await s.plane.read(DANA, { at: AT });
      const r = rollup(db);
      expect(r.n).toBe(1);
      expect(r.snapshot?.n).toBe(1);
      expect(r.snapshot?.items).toBe(1);
      const [snap] = snapshotRows(db);
      const boundary = db.prepare("SELECT data FROM chain WHERE pos = ?").get(snap?.pos);
      expect(JSON.parse(String(boundary?.data)).projection).toBe(snap?.digest);
      expect(verifyChain(db).first_break).toBeNull();
      db.close();
    });

    test("at most SNAPSHOTS_KEPT snapshots are kept, the latest last", async () => {
      const db = backend.open();
      const s = system(db);
      for (let k = 0; k < SNAPSHOTS_KEPT + 2; k++) {
        await s.plane.write(DANA, dana(10 + k, { scope: "role:lead" }), AT);
        await s.plane.read(DANA, { at: AT });
        expect(rollup(db).n).toBe(k + 1);
      }
      expect(snapshotRows(db).map((r) => r.n)).toEqual(
        Array.from({ length: SNAPSHOTS_KEPT }, (_, k) => SNAPSHOTS_KEPT + 2 - k),
      );
      db.close();
    });

    test("the residue check reads the snapshot table, and finds nothing of the erased person after the offboarding", async () => {
      const db = backend.open();
      const s = system(db);
      await s.plane.write(
        DANA,
        dana(20, { scope: "person:dana", content: `${CANARY} plan` }),
        AT,
      );
      await s.plane.read(DANA, { at: AT });
      expect(rollup(db).snapshot).not.toBeNull();
      const needles = [{ key: "canary", text: CANARY }];
      // While a snapshot holds the canary, the check finds it there: it can fail.
      const [snap] = snapshotRows(db);
      const body = String(
        db.prepare("SELECT body FROM projection_snapshots WHERE n = ?").get(snap?.n)?.body,
      );
      expect(JSON.stringify(decodeSnapshot(body))).toContain(CANARY);
      const before = await findResidue(s.deps, { person: DANA.id, needles });
      expect(before.hits.some((h) => h.table === "projection_snapshots")).toBe(true);
      const off = await offboard(
        s.deps,
        DANA,
        { person: DANA.id, roles: [{ scope: "role:lead", successor: LEE.id }] },
        AT,
      );
      expect(off.decision).toBe("allow");
      expect(snapshotRows(db)).toEqual([]);
      const after = await findResidue(s.deps, { person: DANA.id, needles });
      expect(after.hits.filter((h) => h.table === "projection_snapshots")).toEqual([]);
      expect(after.hits.filter((h) => h.retained === null && h.tier === "projection")).toEqual([]);
      db.close();
    });

    test("a rebuild moves the reach epoch's generation, and appends keep it", async () => {
      const db = backend.open();
      const s = system(db);
      await s.plane.write(DANA, dana(30, { scope: "role:lead" }), AT);
      const gen = () => Number(db.prepare("SELECT gen FROM reach_epoch WHERE k = 0").get()?.gen);
      expect(gen()).toBe(0);
      expect(rebuild(db).generation).toBe(1);
      expect(gen()).toBe(1);
      await s.plane.write(DANA, dana(31, { scope: "role:lead" }), AT);
      expect(gen()).toBe(1);
      rebuild(db, { snapshots: false });
      expect(gen()).toBe(2);
      db.close();
    });

    test("the final sigma is folded, and migration 19 re-indexes an item an earlier tokeniser indexed", async () => {
      expect(wordTerms("ΟΔΟΣ")).toEqual(["οδοσ"]);
      expect(wordTerms("οδος")).toEqual(["οδοσ"]);
      expect(wordTerms("οδοσ")).toEqual(["οδοσ"]);
      // Σ before a digit lower-cased to the final form; the fold makes it one word.
      expect(wordTerms("ΟΔΟΣ1")).toEqual(wordTerms("οδοσ1"));

      const db = backend.open();
      migrate(
        db,
        MIGRATIONS.filter((m) => m.id < 19),
      );
      // Appended as the log stood at migration 18, without a plane over it.
      const it = dana(40, { scope: "role:lead", content: "ΟΔΟΣ" });
      appendEvent(db, {
        id: id(950_001),
        ts: AT,
        op: "write",
        item_id: it.id,
        actor: DANA.id,
        scope_from: null,
        scope_to: "role:lead",
        decision: "allow",
        reason: "written before the fold",
        policy_id: "engram/write/allowed",
        item: it,
        schema_version: 1,
      });
      // The posting as the tokeniser before the fold wrote it: the final form.
      const old = postingOf("role:lead", "οδος");
      if (db.dialect === "postgres") db.exec(`UPDATE item_text SET posting = '${old}'`);
      else {
        const n = Number(db.prepare("SELECT n FROM item_text_rows").get()?.n);
        db.prepare("DELETE FROM item_text WHERE rowid = ?").run(n);
        db.prepare("INSERT INTO item_text (rowid, terms) VALUES (?, ?)").run(n, old);
      }
      expect(fetchIndexed(db, ["role:lead"], wordTerms("οδος"), 10)).toEqual([]);
      expect(migrate(db)).toEqual([19]);
      expect(fetchIndexed(db, ["role:lead"], wordTerms("οδος"), 10).map((f) => f.id)).toEqual([
        item(40).id,
      ]);
      expect(count(db, "SELECT count(*) AS n FROM projection_snapshots")).toBe(0);
      db.close();
    });
  });
});
