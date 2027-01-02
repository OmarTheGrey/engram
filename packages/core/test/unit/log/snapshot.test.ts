// Card GV19's unit tests, on SQLite and embedded Postgres: what the property
// (test/property/snapshot.test.ts) does not pin. A log never cut keeps no
// snapshot, opens as before and rebuilds from every event; the cut's
// boundary commits to its snapshot's digest and the chain verifies with it;
// an offboarding's residue check reads the snapshot table, decompressed, and
// finds nothing of the erased person once the erasure dropped it (and finds
// the canary while a snapshot holds it, so the check can fail); at most
// SNAPSHOTS_KEPT are kept; a rebuild moves the reach epoch's generation
// (card GV52, row 9); and the final sigma is folded (card GV52, row 40),
// migration 20 re-indexing what an earlier tokeniser left. From the review
// of card GV19: a cut over a projection edited by hand, or above the size a
// snapshot holds, saves none and says why; an open that sees the head behind
// outside the lock but not under it rebuilds nothing; and a snapshot with no
// epoch row keeps the generation.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import type { Db } from "../../../src/db/db.ts";
import { MIGRATIONS, migrate } from "../../../src/db/migrate.ts";
import { appendEvent, openProjection, rebuild } from "../../../src/events.ts";
import { chainVersion, keepChain } from "../../../src/log/chain.ts";
import { rollupReads } from "../../../src/log/rollup.ts";
import {
  captureProjection,
  decodeSnapshot,
  restoreProjection,
  SNAPSHOTS_KEPT,
  snapshotChars,
  snapshotRows,
} from "../../../src/log/snapshot.ts";
import { verifyChain } from "../../../src/log/verify.ts";
import {
  clearTextIndex,
  fetchIndexed,
  partitionOf,
  postingOf,
  wordTerms,
} from "../../../src/plane/text-index.ts";
import { createPlane, offboard, type PlaneDeps } from "../../../src/plane.ts";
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

const rollup = (db: Db, maxSnapshotChars?: number) =>
  rollupReads(db, {
    at: AT,
    signer,
    verify: ed25519Check,
    write: () => undefined,
    ...(maxSnapshotChars === undefined ? {} : { maxSnapshotChars }),
  });

const count = (db: Db, sql: string) => Number(db.prepare(sql).get()?.n ?? 0);

forEachBackend((backend) => {
  describe("the snapshot at open", () => {
    test("a log never cut keeps no snapshot, opens as before and rebuilds from every event", async () => {
      const db = backend.migrated();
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
      const db = backend.migrated();
      const s = system(db);
      await s.plane.write(DANA, dana(2, { scope: "role:lead" }), AT);
      await s.plane.read(DANA, { at: AT });
      const r = rollup(db);
      expect(r.n).toBe(1);
      expect(r.snapshot?.n).toBe(1);
      expect(r.snapshot?.items).toBe(1);
      const [snap] = snapshotRows(db);
      const boundary = db.prepare("SELECT data FROM chain WHERE pos = ?").get(snap?.pos ?? -1);
      expect(JSON.parse(String(boundary?.data)).projection).toBe(snap?.digest);
      expect(verifyChain(db).first_break).toBeNull();
      db.close();
    });

    test("at most SNAPSHOTS_KEPT snapshots are kept, the latest last", async () => {
      const db = backend.migrated();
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
      const db = backend.migrated();
      const s = system(db);
      await s.plane.write(DANA, dana(20, { scope: "person:dana", content: `${CANARY} plan` }), AT);
      await s.plane.read(DANA, { at: AT });
      expect(rollup(db).snapshot).not.toBeNull();
      const needles = [{ key: "canary", text: CANARY }];
      // While a snapshot holds the canary, the check finds it there: it can fail.
      const [snap] = snapshotRows(db);
      const body = String(
        db.prepare("SELECT body FROM projection_snapshots WHERE n = ?").get(snap?.n ?? -1)?.body,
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
      const db = backend.migrated();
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

    test("a cut over a projection edited by hand saves no snapshot and says why; a rebuild gives the planted grant nothing", async () => {
      const db = backend.migrated();
      const s = system(db);
      await s.plane.write(DANA, dana(50, { scope: "person:dana", content: "gamma plan" }), AT);
      await s.plane.read(DANA, { at: AT });
      expect(rollup(db).snapshot?.n, "a clean cut saves one").toBe(1);
      // Someone with database access plants a grant to Lee, in the body and the index.
      const target = item(50).id;
      const body = JSON.parse(
        String(db.prepare("SELECT body FROM items WHERE id = ?").get(target)?.body),
      );
      const g = { to: LEE.id, class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" };
      db.prepare("UPDATE items SET body = ? WHERE id = ?").run(
        JSON.stringify({ ...body, grants: [g] }),
        target,
      );
      db.prepare(
        "INSERT INTO item_grants (item_id, pos, holder, class, expires) VALUES (?, 0, ?, ?, ?)",
      ).run(target, g.to, g.class, g.expires);
      expect(
        (await s.plane.readById(LEE, target, { at: AT })).items,
        "the plant works",
      ).toHaveLength(1);
      await s.plane.read(DANA, { at: AT, text: "zzzz" });
      const r = rollup(db);
      expect(r.n).toBe(2);
      expect(r.snapshot).toBeNull();
      expect(r.snapshot_skipped).toContain(`items ${target}, body`);
      // The boundary names no projection, and the chain verifies without it.
      const boundary = db
        .prepare("SELECT data FROM chain WHERE pos = ?")
        .get(r.checkpoint?.size ? r.checkpoint.size - 1 : -1);
      expect(JSON.parse(String(boundary?.data)).projection).toBeUndefined();
      expect(verifyChain(db).first_break).toBeNull();
      expect(snapshotRows(db).map((x) => x.n)).toEqual([1]);
      // The default rebuild loads the clean snapshot and its tail: Lee reads nothing.
      const rb = rebuild(db);
      expect(rb.snapshot?.n).toBe(1);
      expect((await s.plane.readById(LEE, target, { at: AT })).items).toEqual([]);
      expect((await s.plane.readById(DANA, target, { at: AT })).items).toHaveLength(1);
      db.close();
    });

    test("a snapshot above the size it holds is not saved, and the cut says why", async () => {
      const db = backend.migrated();
      const s = system(db);
      await s.plane.write(DANA, dana(60, { scope: "role:lead" }), AT);
      await s.plane.read(DANA, { at: AT });
      const r = rollup(db, 64);
      expect(r.n).toBe(1);
      expect(r.snapshot).toBeNull();
      expect(r.snapshot_skipped).toMatch(/characters of JSON, above the 64 a snapshot holds/);
      expect(snapshotRows(db)).toEqual([]);
      expect(rebuild(db).from).toBe("events");
      db.close();
    });

    test("the size counted is never under the JSON's length, and at most five over it (card GV53)", async () => {
      // Card GV19's final review: a fixed frame of 256 undercounted a payload
      // whose head and ids are longer (3041 against 3062).
      const db = backend.migrated();
      const s = system(db);
      const empty = captureProjection(db);
      await s.plane.write(DANA, dana(80, { scope: "role:lead" }), AT);
      await s.plane.write(DANA, dana(81, { scope: "role:lead" }), AT);
      await s.plane.read(DANA, { at: AT });
      for (const payload of [empty, captureProjection(db)]) {
        const exact = JSON.stringify(payload).length;
        expect(snapshotChars(payload)).toBeGreaterThanOrEqual(exact);
        expect(snapshotChars(payload)).toBeLessThanOrEqual(exact + 5);
      }
      db.close();
    });

    test("an open that sees the head behind outside the lock, but not under it, rebuilds nothing", async () => {
      const db = backend.migrated();
      const s = system(db);
      await s.plane.write(DANA, dana(70, { scope: "role:lead" }), AT);
      await s.plane.read(DANA, { at: AT });
      expect(rollup(db).snapshot).not.toBeNull();
      const gen = () => Number(db.prepare("SELECT gen FROM reach_epoch WHERE k = 0").get()?.gen);
      const before = gen();
      // The first read of the last seq straddles another process's append (it
      // sees one more event than the head names); every later read is true.
      let first = true;
      const racy = new Proxy(db, {
        get(target, key) {
          if (key === "prepare")
            return (sql: string) => {
              if (first && sql === "SELECT coalesce(max(seq), -1) AS seq FROM events") {
                first = false;
                const last = Number(target.prepare(sql).get()?.seq);
                return { get: () => ({ seq: last + 1 }) };
              }
              return target.prepare(sql);
            };
          const v = Reflect.get(target, key);
          return typeof v === "function" ? v.bind(target) : v;
        },
      }) as Db;
      expect(openProjection(racy)).toBeNull();
      expect(first, "the straddling read was made").toBe(false);
      expect(gen(), "the generation did not move").toBe(before);
      db.close();
    });

    test("a snapshot with no epoch row keeps the generation when restored", async () => {
      const db = backend.migrated();
      const s = system(db);
      await s.plane.write(DANA, dana(80, { scope: "role:lead" }), AT);
      await s.plane.read(DANA, { at: AT });
      expect(rollup(db).snapshot).not.toBeNull();
      const [snap] = snapshotRows(db);
      const payload = decodeSnapshot(
        String(
          db.prepare("SELECT body FROM projection_snapshots WHERE n = ?").get(snap?.n ?? -1)?.body,
        ),
      );
      db.exec("UPDATE reach_epoch SET gen = 5 WHERE k = 0");
      db.transaction(() => {
        db.exec("DELETE FROM items; DELETE FROM item_grants; DELETE FROM item_counts;");
        db.exec("DELETE FROM read_counts; DELETE FROM projection_head;");
        clearTextIndex(db);
        restoreProjection(db, { ...payload, epoch: null });
      });
      expect(Number(db.prepare("SELECT gen FROM reach_epoch WHERE k = 0").get()?.gen)).toBe(5);
      db.close();
    });
    test("the final sigma is folded, and migration 20 re-indexes an item an earlier tokeniser indexed", async () => {
      expect(wordTerms("ΟΔΟΣ")).toEqual(["οδοσ"]);
      expect(wordTerms("οδος")).toEqual(["οδοσ"]);
      expect(wordTerms("οδοσ")).toEqual(["οδοσ"]);
      // Σ before a digit lower-cased to the final form; the fold makes it one word.
      expect(wordTerms("ΟΔΟΣ1")).toEqual(wordTerms("οδοσ1"));

      const db = backend.open();
      // Every migration but 20 (card GV10's fix pass: this code's projection
      // writes item_counts as migration 21 keys it, so 21 is applied first).
      migrate(
        db,
        MIGRATIONS.filter((m) => m.id !== 20),
      );
      // Appended as the log stood before migration 20, without a plane over it.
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
      const old = postingOf(partitionOf(it), "οδος");
      if (db.dialect === "postgres") db.exec(`UPDATE item_text SET posting = '${old}'`);
      else {
        const n = Number(db.prepare("SELECT n FROM item_text_rows").get()?.n);
        db.prepare("DELETE FROM item_text WHERE rowid = ?").run(n);
        db.prepare("INSERT INTO item_text (rowid, terms) VALUES (?, ?)").run(n, old);
      }
      expect(
        fetchIndexed(db, [partitionOf(it)], wordTerms("οδος"), 10, { at: AT, validAt: AT }),
      ).toEqual([]);
      expect(migrate(db)).toEqual([20]);
      expect(
        fetchIndexed(db, [partitionOf(it)], wordTerms("οδος"), 10, { at: AT, validAt: AT }).map(
          (f) => f.id,
        ),
      ).toEqual([item(40).id]);
      expect(count(db, "SELECT count(*) AS n FROM projection_snapshots")).toBe(0);
      db.close();
    });
  });
});
