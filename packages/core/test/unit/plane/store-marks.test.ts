// Card GV59d3 (ADR 0077): what the plane remembers of a store, counted and
// attacked. The work of a read over a store nobody changed does not grow with
// the store; a mark is ended by an event, a stamp, damage, a rebuild and an
// erasure; two handles never put older marks over newer; no name is kept; and
// an edit its stamp does not show is bounded, counted, and never brings back
// or shows an erased person's words. That the events are the ones they were is
// test/property/store-pass.test.ts.
import { createFakeAdapter, type FakeSurvey } from "@engram/adapters";
import { describe, expect, it } from "vitest";
import { countingDb } from "../../../bench/count.ts";
import type { Actor } from "../../../src/actor.ts";
import type { Adapter } from "../../../src/adapter.ts";
import { keepDigestKey } from "../../../src/crypto/digest-key.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { allEvents, rebuild } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { type AdoptOptions, adoptStoreItems, rememberStore } from "../../../src/plane/adopt.ts";
import { syncBeforeRead } from "../../../src/plane/before-read.ts";
import { offboard } from "../../../src/plane/offboard.ts";
import {
  missedEdits,
  PARTS,
  type StoreView,
  WHOLE_AFTER_MS,
  type WholeCheck,
} from "../../../src/plane/store-marks.ts";
import { createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const OMAR = "person:omar";
const omar: Actor = { id: OMAR, level: "person", memberships: [OMAR], source: "user" };
const later = (minutes: number) => new Date(Date.parse(AT) + minutes * 60_000).toISOString();
const POLICY = testPolicy({
  write: testPolicy().write.map((r) => ({
    ...r,
    allowed_sources: ["user", "document", "model", "import"],
  })),
});

const another = (db: Db): Db => ({
  dialect: db.dialect,
  exec: (sql) => db.exec(sql),
  prepare: (sql) => db.prepare(sql),
  transaction: (fn, options) => db.transaction(fn, options),
  close: () => undefined,
});

/** A log over a store of `n` records found in it, each adopted, with nothing left to remember. */
async function world(backend: Backend, n: number, db: Db = backend.migrated()) {
  migrate(db);
  const digest = keepDigestKey(db, { newKey: () => new Uint8Array(32).fill(7) });
  const survey: FakeSurvey = { stamps: new Map(), reads: [] };
  const store = createFakeAdapter({ survey });
  for (let i = 1; i <= n; i++)
    await store.write(item(i, { scope: OMAR, content: `memory ${i} of amber` }));
  let k = 0;
  const deps: PlaneDeps = {
    db,
    adapter: store,
    policy: POLICY,
    digest,
    newId: () => id(900_000 + ++k),
  };
  const adopt = (options: AdoptOptions = { check: { kind: "none" } }, on: Db = db, at = AT) =>
    adoptStoreItems({ ...deps, db: on }, omar, OMAR, at, options);
  await adopt();
  survey.reads.length = 0;
  return { db, deps, store, survey, adopt };
}
const ref = (n: number) => ({ adapter: "fake", key: id(n) });
const heads = (db: Db) =>
  db
    .prepare("SELECT body FROM store_marks WHERE part = -1")
    .all()
    .map((r) => JSON.parse(String(r.body)) as { h: number; units: number });

/** The marks' rows: every one but the count of erasures. */
const rowsOf = (db: Db) =>
  db
    .prepare("SELECT store, part, body FROM store_marks WHERE part >= -1 ORDER BY store, part")
    .all();

/** `adapter` whose first read of its survey's units stops until `release`; `reached` resolves when it has read. */
function halting(inner: Adapter) {
  let release = (): void => undefined;
  const held = new Promise<void>((done) => {
    release = done;
  });
  let at = (): void => undefined;
  const reached = new Promise<void>((done) => {
    at = done;
  });
  const survey = inner.survey?.bind(inner) as NonNullable<Adapter["survey"]>;
  const adapter: Adapter = {
    ...inner,
    survey: async () => {
      const s = await survey();
      return (
        s && {
          ...s,
          read: async (keys: readonly string[]) => {
            const read = await s.read(keys);
            at();
            await held;
            return read;
          },
        }
      );
    },
  };
  return { adapter, reached, release: () => release() };
}

const BOB = "person:bob";
const bob: Actor = { id: BOB, level: "person", memberships: [BOB], source: "user" };

/** Edits a record in the store and leaves its stamp as it was: what a stamp cannot show. */
async function unseen(w: Awaited<ReturnType<typeof world>>, n: number, over: Partial<MemoryItem>) {
  const stamp = w.survey.stamps.get(id(n)) as string;
  const held = (await w.store.read(ref(n))) as MemoryItem;
  await w.store.write({ ...held, ...over } as MemoryItem);
  w.survey.stamps.set(id(n), stamp);
}

forEachBackend((backend) => {
  describe(`the marks of a store, on ${backend.name}`, () => {
    it("costs an unchanged store no record read and the same few statements at two sizes", async () => {
      const cost = async (n: number) => {
        const w = await world(backend, n);
        const c = countingDb(w.db);
        await w.adopt(undefined, c.db);
        // The first on this handle loads the marks; the next finds them held.
        w.survey.reads.length = 0;
        c.reset();
        const report = await w.adopt(undefined, c.db);
        expect(report).toMatchObject({ listed: n, unchanged: n, allowed: 0, retired: 0 });
        expect(w.survey.reads).toEqual([]);
        return c.counts();
      };
      const small = await cost(20);
      expect(await cost(300)).toEqual(small);
      expect(small.statements).toBeLessThan(15);
    });

    // ADR 0077, "What a reader can tell": while the folder is unchanged,
    // nothing the owner's scope holds, how many items, whose words, what is
    // retired or refused in it, is a statement, a row or a record read more to
    // a reader who may not see it.
    it("costs a reader outside the scope the same whatever the scope holds, over an unchanged folder", async () => {
      const eve: Actor = {
        id: "person:eve",
        level: "person",
        memberships: ["person:eve"],
        source: "user",
      };
      const cost = async (n: number, more: boolean) => {
        const w = await world(backend, n);
        if (more) {
          const plane = createPlane(w.deps);
          for (let i = 1; i <= 6; i++)
            await plane.write(
              omar,
              item(i, { scope: OMAR, content: `basil ${i}`, version: 2 }),
              AT,
            );
          // One the gate refuses, one gone from the store, one granted to someone else.
          await w.store.write(item(7, { scope: OMAR, content: "low", confidence: 0.1 }));
          await w.store.delete(ref(8));
          await w.adopt();
          await w.adopt();
        }
        const c = countingDb(w.db);
        const deps = { ...w.deps, db: c.db };
        const plane = createPlane(deps);
        const ask = async (text: string) => {
          const { forReader, view } = await syncBeforeRead(plane, {
            reader: eve,
            now: AT,
            store: { deps, scope: OMAR, owner: omar },
            check: { kind: "none" },
          });
          const r = await plane.read(eve, {
            at: AT,
            text,
            ...(view === undefined ? {} : { store: view }),
          });
          return { forReader, items: r.items, filtered: r.filtered };
        };
        await ask("amber");
        w.survey.reads.length = 0;
        c.reset();
        const answers = [await ask("amber"), await ask("basil"), await ask("nothing")];
        return { answers, counts: c.counts(), reads: w.survey.reads };
      };
      const few = await cost(12, false);
      expect(few.reads).toEqual([]);
      expect(await cost(150, false)).toEqual(few);
      expect(await cost(12, true)).toEqual(few);
    });

    it("reads one record when one changed, and gives the read its text without reading more", async () => {
      const w = await world(backend, 80);
      await w.store.write(item(7, { scope: OMAR, content: "basil instead" }));
      let view: StoreView | undefined;
      const report = await w.adopt({ check: { kind: "none" }, onView: (v) => (view = v) });
      expect(report).toMatchObject({ listed: 80, allowed: 1, unchanged: 79 });
      expect(w.survey.reads).toEqual([[id(7)]]);
      const plane = createPlane(w.deps);
      const query = { at: AT, text: "basil", ...(view === undefined ? {} : { store: view }) };
      const { items } = await plane.read(omar, query);
      expect(items.map((i) => i.id)).toEqual([id(7)]);
      expect(w.survey.reads).toHaveLength(1);
    });

    it("matches a record the store holds in another scope than the plane does by the store's scope", async () => {
      const w = await world(backend, 3);
      const team = "team:platform";
      const both: Actor = { ...omar, memberships: [OMAR, team] };
      const sam: Actor = { ...omar, id: "person:sam", memberships: ["person:sam", team] };
      const plane = createPlane(w.deps);
      await plane.write(both, item(9, { scope: team, content: "cedar plan" }), AT);
      expect((await plane.read(sam, { at: AT, text: "cedar" })).items).toHaveLength(1);
      // Moved in the store alone: its own search no longer finds it among the team's.
      const held = (await w.store.read(ref(9))) as MemoryItem;
      await w.store.write({ ...held, scope: OMAR } as MemoryItem);
      const { survey: _none, ...plain } = w.store;
      const as = createPlane({ ...w.deps, adapter: plain });
      const before = await as.read(sam, { at: AT, text: "cedar" });
      const now = await plane.read(sam, { at: AT, text: "cedar" });
      expect(now.items).toEqual(before.items);
      expect(now.items).toEqual([]);
    });

    it("carries a view from the adoption before a read to the read", async () => {
      const w = await world(backend, 10);
      const plane = createPlane(w.deps);
      const store = { deps: w.deps, scope: OMAR, owner: omar };
      const synced = await syncBeforeRead(plane, {
        reader: omar,
        now: AT,
        store,
        check: { kind: "none" },
      });
      expect(synced.view).toBeDefined();
      const { items } = await plane.read(omar, {
        at: AT,
        text: "amber",
        ...(synced.view === undefined ? {} : { store: synced.view }),
      });
      expect(items).toHaveLength(10);
      expect(w.survey.reads).toEqual([]);
    });

    it("is another process's too, and a first look at the marks reads no record", async () => {
      const w = await world(backend, 40);
      expect(await w.adopt(undefined, another(w.db))).toMatchObject({ listed: 40, unchanged: 40 });
      expect(w.survey.reads).toEqual([]);
    });

    it("sees on one handle what another handle's events changed", async () => {
      const w = await world(backend, 12);
      const other = another(w.db);
      await w.adopt(undefined, other);
      w.survey.reads.length = 0;
      // Another process writes the item through the plane, then the store's
      // stamp is put back: only the event says the mark is over.
      const stamp = w.survey.stamps.get(id(3)) as string;
      await createPlane(w.deps).write(
        omar,
        item(3, { scope: OMAR, content: "cedar", version: 2 }),
        later(1),
      );
      w.survey.stamps.set(id(3), stamp);
      await w.adopt(undefined, other, later(2));
      expect(w.survey.reads).toEqual([[id(3)]]);
    });

    it("never puts older marks over newer: a slower pass saves nothing", async () => {
      const w = await world(backend, 12);
      // The slow pass has loaded the marks and read the edit it saw; it stands
      // there while the store changes again and a quick pass saves what it found.
      const { adapter, reached, release } = halting(w.store);
      await w.store.write(item(2, { scope: OMAR, content: "first edit" }));
      const slow = adoptStoreItems({ ...w.deps, db: another(w.db), adapter }, omar, OMAR, AT, {
        check: { kind: "none" },
      });
      await reached;
      await w.store.write(item(5, { scope: OMAR, content: "second edit" }));
      await w.adopt(undefined, another(w.db), later(1));
      const newest = rowsOf(w.db);
      release();
      await slow;
      expect(rowsOf(w.db)).toEqual(newest);
      expect(await w.adopt(undefined, another(w.db), later(2))).toMatchObject({
        listed: 12,
        unchanged: 12,
      });
    });

    it("reads the store whole when its marks are lost, damaged, or of a log rebuilt since", async () => {
      const w = await world(backend, 15);
      const damage: [string, () => void][] = [
        ["the head", () => w.db.exec("DELETE FROM store_marks WHERE part = -1")],
        ["every row", () => w.db.exec("DELETE FROM store_marks")],
        [
          "one part",
          () =>
            w.db.exec("DELETE FROM store_marks WHERE part = (SELECT max(part) FROM store_marks)"),
        ],
        [
          "a part's text",
          () => w.db.exec("UPDATE store_marks SET body = replace(body, '0', '1') WHERE part >= 0"),
        ],
        [
          "a part from before the last save",
          () => {
            // The oldest version of the part an edit just changed, beside the newest head.
            w.db.exec(
              "UPDATE store_marks SET body = (SELECT o.body FROM older o WHERE o.part = store_marks.part) WHERE part IN (SELECT part FROM older)",
            );
          },
        ],
        ["the head's text", () => w.db.exec("UPDATE store_marks SET body = '[]' WHERE part = -1")],
        ["the projection, rebuilt", () => void rebuild(w.db)],
      ];
      w.db.exec("CREATE TABLE older AS SELECT part, body FROM store_marks WHERE part >= 0");
      await w.store.write((await w.store.read(ref(3))) as MemoryItem);
      await w.adopt();
      for (const [what, harm] of damage) {
        harm();
        w.survey.reads.length = 0;
        const before = allEvents(w.db);
        const report = await w.adopt(undefined, another(w.db));
        expect(report, what).toMatchObject({ listed: 15, unchanged: 15 });
        expect(w.survey.reads[0], what).toHaveLength(15);
        expect(allEvents(w.db), what).toEqual(before);
        // And what it learned is kept again.
        w.survey.reads.length = 0;
        await w.adopt(undefined, another(w.db));
        expect(w.survey.reads, what).toEqual([]);
      }
    });

    it("keeps no name, path, content or scope's words in the table, only digests, stamps and ids", async () => {
      const w = await world(backend, 5);
      const rows = rowsOf(w.db);
      const text = JSON.stringify(rows);
      // Nor a stamp as the store gave it, which may be a digest of the bytes.
      for (const stamp of w.survey.stamps.values()) expect(text).not.toContain(`"${stamp}"`);
      expect(text).not.toContain("amber");
      expect(text).not.toContain("fake");
      expect(text).not.toContain(OMAR);
      expect(rows.every((r) => /^[0-9a-f]{32}$/.test(String(r.store)))).toBe(true);
    });

    it("offers nothing on a log with no digest key, or to a store with no survey", async () => {
      const w = await world(backend, 4);
      w.db.exec("DELETE FROM store_marks");
      const { survey: _none, ...plain } = w.store;
      await adoptStoreItems({ ...w.deps, adapter: plain }, omar, OMAR, AT);
      expect(heads(w.db)).toEqual([]);
    });

    it("bounds an edit its stamp does not show, adopts it as an edit, and counts it", async () => {
      const w = await world(backend, 200);
      await unseen(w, 9, { content: "changed behind its stamp" });
      expect(await w.adopt()).toMatchObject({ allowed: 0, unchanged: 200 });
      // A one-shot command reads the part read longest ago first: every part in PARTS runs at most.
      let runs = 0;
      let found = 0;
      while (found === 0 && runs < PARTS) {
        runs++;
        const report = await w.adopt({ check: { kind: "oldest", units: 20 } }, w.db, later(runs));
        found += report.allowed;
      }
      expect(found).toBe(1);
      expect(runs).toBeLessThanOrEqual(Math.ceil(200 / 20) + 1);
      expect(missedEdits(w.db)).toBe(1);
      const { items } = await createPlane(w.deps).read(omar, { at: later(runs), text: "behind" });
      expect(items.map((i) => i.id)).toEqual([id(9)]);
    });

    it("checks nothing again that its bytes vouch for, but by a full check, and keeps no digest of them", async () => {
      const w = await world(backend, 100);
      const survey = w.store.survey?.bind(w.store) as NonNullable<typeof w.store.survey>;
      const adapter = {
        ...w.store,
        survey: async () => {
          const s = await survey();
          return s && { ...s, certain: true as const };
        },
      };
      const deps = { ...w.deps, adapter };
      const adopt = (check: AdoptOptions["check"], minute: number) =>
        adoptStoreItems(deps, omar, OMAR, later(minute), check === undefined ? {} : { check });
      await adopt(undefined, 1);
      w.survey.reads.length = 0;
      await adopt(undefined, 2);
      await adopt({ kind: "older", ms: 0 }, 60);
      expect(w.survey.reads).toEqual([]);
      const text = JSON.stringify(w.db.prepare("SELECT body FROM store_marks").all());
      expect(text).not.toContain(w.survey.stamps.get(id(1)));
      await adopt({ kind: "whole" }, 61);
      expect(w.survey.reads[0]).toHaveLength(100);
    });

    it("finds it at once by a full check, and by age on a server's clock", async () => {
      const w = await world(backend, 100);
      await unseen(w, 9, { content: "one" });
      expect(await w.adopt({ check: { kind: "whole" } })).toMatchObject({ allowed: 1 });
      await unseen(w, 9, { content: "two" });
      const older = { check: { kind: "older" as const, ms: 9 * 60_000 } };
      expect(await w.adopt(older, w.db, later(8))).toMatchObject({ allowed: 0 });
      expect(await w.adopt(older, w.db, later(9))).toMatchObject({ allowed: 1 });
      // A clock put back is no excuse.
      await unseen(w, 9, { content: "three" });
      expect(await w.adopt(older, w.db, later(-60))).toMatchObject({ allowed: 1 });
      expect(missedEdits(w.db)).toBe(3);
    });

    // The review: a new shape of the marks must not reset what doctor reports.
    it("keeps the count of unseen edits an older shape of the marks held", async () => {
      const w = await world(backend, 30);
      await unseen(w, 9, { content: "one" });
      await w.adopt({ check: { kind: "whole" } });
      expect(missedEdits(w.db)).toBe(1);
      const head = { ...heads(w.db)[0], v: 1 };
      w.db.prepare("UPDATE store_marks SET body = ? WHERE part = -1").run(JSON.stringify(head));
      expect(missedEdits(w.db)).toBe(1);
      w.survey.reads.length = 0;
      const on = another(w.db);
      expect(await w.adopt(undefined, on)).toMatchObject({ unchanged: 30 });
      // Its marks are not believed: read whole once, and then kept in this shape.
      expect(w.survey.reads.flat()).toHaveLength(30);
      expect(missedEdits(w.db)).toBe(1);
      await unseen(w, 10, { content: "two" });
      await w.adopt({ check: { kind: "whole" } }, on);
      expect(missedEdits(w.db)).toBe(2);
    });

    // The review: it was read and judged at every read, for good.
    it("leaves alone a record put back after its retraction and then refused, telling it each time", async () => {
      const w = await world(backend, 5);
      const back = (await w.store.read(ref(3))) as MemoryItem;
      await w.store.delete(ref(3));
      expect(await w.adopt()).toMatchObject({ retired: 1 });
      await w.store.write(back);
      const strict = testPolicy({
        write: POLICY.write.map((r) => ({ ...r, confidence_floor: 0.95 })),
      });
      const adopt = () =>
        adoptStoreItems({ ...w.deps, policy: strict }, omar, OMAR, AT, { check: { kind: "none" } });
      expect(await adopt()).toMatchObject({ denied: 1 });
      await adopt();
      w.survey.reads.length = 0;
      const quiet = await adopt();
      expect(quiet).toMatchObject({ denied: 0, unchanged: 4, refused: 1 });
      expect(quiet.refusals).toMatchObject([{ item_id: id(3), policy_id: "test/write/person" }]);
      expect(w.survey.reads).toEqual([]);
    });

    it("counts no edit whose stamp moved, and no item the plane changed", async () => {
      const w = await world(backend, 30);
      await w.store.write(item(4, { scope: OMAR, content: "edited in the open" }));
      await createPlane(w.deps).write(
        omar,
        item(5, { scope: OMAR, content: "through the plane", version: 2 }),
        AT,
      );
      await w.adopt({ check: { kind: "whole" } });
      await w.adopt({ check: { kind: "whole" } });
      expect(missedEdits(w.db)).toBe(0);
    });

    it("forgets everything at an erasure, on every handle, and no unseen edit brings the words back", async () => {
      const w = await world(backend, 20);
      const other = another(w.db);
      await w.adopt(undefined, other);
      // An edit nobody has noticed yet, of an item about to be erased.
      await unseen(w, 6, { content: "the words to be erased" });
      const gone = await offboard(w.deps, omar, { person: OMAR, roles: [] }, later(1));
      expect(gone.decision).toBe("allow");
      expect(rowsOf(w.db)).toEqual([]);
      for (const db of [w.db, other]) {
        const deps = { ...w.deps, db };
        await w.adopt({ check: { kind: "whole" } }, db, later(2));
        const { items } = await createPlane(deps).read(omar, { at: later(2), text: "words" });
        expect(items).toEqual([]);
      }
      expect(JSON.stringify(allEvents(w.db))).not.toContain("words to be erased");
      const projected = w.db.prepare("SELECT body FROM items").all();
      expect(JSON.stringify(projected)).not.toContain("words to be erased");
    });

    // The review of card GV59d3, finding 1: with no marks to save over, a pass
    // that had read bob's records saved them after his erasure ended.
    it("saves nothing it read before an erasure that ended meanwhile, whether or not it had marks", async () => {
      for (const marked of [false, true]) {
        const w = await world(backend, 12);
        const plane = createPlane(w.deps);
        for (let i = 101; i <= 103; i++)
          await plane.write(bob, item(i, { scope: BOB, owner: BOB, content: `bob ${i}` }), AT);
        if (marked) await w.adopt();
        else w.db.exec("DELETE FROM store_marks");
        const { adapter, reached, release } = halting(w.store);
        const slow = adoptStoreItems({ ...w.deps, db: another(w.db), adapter }, omar, OMAR, AT, {
          check: { kind: "whole" },
        });
        await reached;
        const gone = await offboard(w.deps, bob, { person: BOB, roles: [] }, later(1));
        expect(gone.decision).toBe("allow");
        release();
        expect(await slow).toMatchObject({ listed: 12, unchanged: 12 });
        expect(rowsOf(w.db), `marked: ${marked}`).toEqual([]);
        // The next pass begins after it, and keeps what it finds.
        await w.adopt(undefined, another(w.db), later(2));
        const kept = JSON.stringify(rowsOf(w.db));
        expect(kept).toContain(id(1));
        for (let i = 101; i <= 103; i++) expect(kept).not.toContain(id(i));
      }
    });

    it("drops at the erasure's report what a pass kept while it ran", async () => {
      const w = await world(backend, 5);
      const plane = createPlane(w.deps);
      await plane.write(bob, item(101, { scope: BOB, owner: BOB, content: "bob" }), AT);
      let during = -1;
      // An offboarding lists the store after the erasure and before its report.
      const adapter: Adapter = {
        ...w.store,
        list: async (scope) => {
          if (during < 0 && allEvents(w.db).some((e) => e.policy_id === "engram/offboard/erase")) {
            await w.adopt(undefined, another(w.db), later(1));
            during = rowsOf(w.db).length;
          }
          return w.store.list(scope);
        },
      };
      await offboard({ ...w.deps, adapter }, bob, { person: BOB, roles: [] }, later(1));
      expect(during).toBeGreaterThan(0);
      expect(rowsOf(w.db)).toEqual([]);
    });

    // A receipt vouches for a log's bytes only while nothing was written since.
    it("writes nothing after an erasure for a pass nobody waits on, until the log is used", async () => {
      const w = await world(backend, 9);
      const plane = createPlane(w.deps);
      await plane.write(bob, item(101, { scope: BOB, owner: BOB, content: "bob" }), AT);
      await offboard(w.deps, bob, { person: BOB, roles: [] }, later(1));
      const all = () => w.db.prepare("SELECT * FROM store_marks ORDER BY store, part").all();
      const left = all();
      const idle = (minute: number, ms = 9 * 60_000) =>
        w.adopt({ check: { kind: "older", ms }, idle: true }, w.db, later(minute));
      w.survey.reads.length = 0;
      expect(await idle(2)).toMatchObject({ listed: 9, unchanged: 9 });
      expect(w.survey.reads[0]).toHaveLength(9);
      // The next ones have what it learned, and a recheck falls due, all without a write.
      w.survey.reads.length = 0;
      await idle(3);
      expect(w.survey.reads).toEqual([]);
      await idle(30);
      expect(w.survey.reads[0]).toHaveLength(9);
      expect(all()).toEqual(left);
      // Another erasure ends what is held in memory too.
      await offboard(w.deps, bob, { person: BOB, roles: [] }, later(31));
      const after = all();
      w.survey.reads.length = 0;
      await idle(32);
      expect(w.survey.reads[0]).toHaveLength(9);
      expect(all()).toEqual(after);
      // A read someone waits for saves it, with nothing read again.
      w.survey.reads.length = 0;
      await w.adopt({ check: { kind: "none" } }, w.db, later(33));
      expect(w.survey.reads).toEqual([]);
      expect(rowsOf(w.db).length).toBeGreaterThan(0);
      expect(await w.adopt(undefined, another(w.db), later(34))).toMatchObject({ unchanged: 9 });
      expect(w.survey.reads).toEqual([]);
    });

    it("makes the marks anew for a reclaim and does nothing else, and leaves what an adoption would act on", async () => {
      const w = await world(backend, 7);
      await w.store.write(item(8, { scope: OMAR, content: "new in the store" }));
      w.db.exec("DELETE FROM store_marks");
      const before = allEvents(w.db);
      expect(await rememberStore(w.deps, omar, OMAR, later(1))).toBe(true);
      expect(allEvents(w.db)).toEqual(before);
      expect(itemById(w.db, id(8))).toBeUndefined();
      // The next adoption reads the one record left to judge, and no other.
      w.survey.reads.length = 0;
      expect(await w.adopt(undefined, another(w.db), later(2))).toMatchObject({
        allowed: 1,
        unchanged: 7,
      });
      expect(w.survey.reads).toEqual([[id(8)]]);
      // A memory gone from the store is the next adoption's to find, so nothing is kept.
      await w.store.delete(ref(3));
      w.db.exec("DELETE FROM store_marks");
      expect(await rememberStore(w.deps, omar, OMAR, later(3))).toBe(false);
      expect(rowsOf(w.db)).toEqual([]);
      expect(await w.adopt(undefined, w.db, later(4))).toMatchObject({ retired: 1 });
    });

    it("dates a reading in the same row, as wide as before, and waits with it after an erasure", async () => {
      const w = await world(backend, 200);
      const widths = () => rowsOf(w.db).map((r) => String(r.body).length);
      await offboard(w.deps, bob, { person: BOB, roles: [] }, later(1));
      await rememberStore(w.deps, omar, OMAR, later(2));
      const kept = rowsOf(w.db);
      const width = widths();
      // Nobody waits for this one: the dates stay on the handle.
      await w.adopt({ check: { kind: "older", ms: 0 }, idle: true }, w.db, later(30));
      expect(rowsOf(w.db)).toEqual(kept);
      w.survey.reads.length = 0;
      await w.adopt({ check: { kind: "older", ms: 9 * 60_000 }, idle: true }, w.db, later(31));
      expect(w.survey.reads).toEqual([]);
      // A command's own share is written: one row changes, and no row's width.
      await w.adopt({ check: { kind: "oldest", units: 20 } }, w.db, later(32));
      const now = rowsOf(w.db);
      expect(now.filter((r, n) => r.body !== kept[n]?.body).map((r) => Number(r.part))).toEqual([
        -1,
      ]);
      expect(widths()).toEqual(width);
      // Whatever the numbers in it: a longer date or count moves no page.
      const head = now.find((r) => Number(r.part) === -1);
      expect(String(head?.body)).toHaveLength(14_000);
      expect(String(head?.body).trimEnd().length).toBeLessThan(13_500);
    });

    it("saves for such a pass once anything was recorded since the erasure", async () => {
      const w = await world(backend, 4);
      await offboard(w.deps, bob, { person: BOB, roles: [] }, later(1));
      await createPlane(w.deps).read(omar, { at: later(2) });
      await w.adopt({ check: { kind: "none" }, idle: true }, w.db, later(3));
      expect(rowsOf(w.db).length).toBeGreaterThan(0);
    });

    it("keeps nothing of a scope while it is being erased", async () => {
      const w = await world(backend, 6);
      let during: unknown[] | undefined;
      const adapter: Adapter = {
        ...w.store,
        delete: async (r) => {
          if (during === undefined) {
            w.db.exec("DELETE FROM store_marks");
            await w.adopt(undefined, another(w.db), later(1));
            during = rowsOf(w.db);
          }
          return w.store.delete(r);
        },
      };
      await offboard({ ...w.deps, adapter }, omar, { person: OMAR, roles: [] }, later(1));
      expect(during).toEqual([]);
    });

    it("tries again, at every pass, to delete an erased record the store would not delete, and never remembers it", async () => {
      const w = await world(backend, 4);
      const record = (await w.store.read(ref(2))) as MemoryItem;
      let stuck = true;
      let tries = 0;
      const refusing = async <T>(then: () => Promise<T>): Promise<T> => {
        tries++;
        if (stuck) throw new Error("the disk is read only");
        return then();
      };
      const adapter: Adapter = {
        ...w.store,
        delete: (r) => refusing(() => w.store.delete(r)),
        ...(w.store.deleteIf === undefined
          ? {}
          : {
              deleteIf: (r, digest) =>
                refusing(() => (w.store.deleteIf as NonNullable<Adapter["deleteIf"]>)(r, digest)),
            }),
      };
      const deps = { ...w.deps, adapter };
      await offboard(w.deps, omar, { person: OMAR, roles: [] }, later(1));
      // Its record comes back, as a folder restored from a copy brings it.
      await w.store.write(record);
      const pass = (minute: number) =>
        adoptStoreItems(deps, omar, OMAR, later(minute), { check: { kind: "none" } });
      for (const minute of [2, 3, 4]) {
        tries = 0;
        await pass(minute);
        expect(tries, `pass at ${minute}`).toBeGreaterThan(0);
        expect(JSON.stringify(rowsOf(w.db))).not.toContain(id(2));
      }
      stuck = false;
      await pass(5);
      expect(await w.store.read(ref(2))).toBeUndefined();
    });

    it("refuses a retired model item's words that come back under another id, as a listing does", async () => {
      const comeBack = async (marked: boolean) => {
        const w = await world(backend, 6);
        const agent: Actor = { ...omar, source: "model" };
        const plane = createPlane(w.deps);
        await plane.write(agent, item(50, { scope: OMAR, content: "guessed by a model" }), AT);
        await w.store.delete(ref(50));
        await w.adopt();
        await w.adopt();
        expect(itemById(w.db, id(50))?.status).toBe("retired");
        await w.store.write(item(51, { scope: OMAR, content: "guessed by a model" }));
        const { survey: _none, ...plain } = w.store;
        const deps = marked ? w.deps : { ...w.deps, adapter: plain };
        w.survey.reads.length = 0;
        await adoptStoreItems(deps, omar, OMAR, later(1), { check: { kind: "none" } });
        if (marked) expect(w.survey.reads).toEqual([[id(51)]]);
        expect(itemById(w.db, id(51))).toBeUndefined();
        const last = allEvents(w.db).filter((e) => e.item_id === id(51));
        return last.map((e) => [e.decision, e.policy_id, e.reason]);
      };
      const refused = await comeBack(true);
      expect(refused).toHaveLength(1);
      expect(refused[0]?.[0]).toBe("deny");
      expect(refused).toEqual(await comeBack(false));
    });

    // Finding 8: a file copied under another name.
    it("reads every unit that holds an id it reads, so the report counts as a listing's does", async () => {
      const run = async (marked: boolean) => {
        const w = await world(backend, 3);
        const units = new Map<string, MemoryItem>();
        for (let i = 1; i <= 3; i++)
          units.set(`${i}.md`, (await w.store.read(ref(i))) as MemoryItem);
        const copy = { ...(units.get("2.md") as MemoryItem), content: "the copy's own words" };
        units.set("9.md", copy as MemoryItem);
        const reads: string[][] = [];
        const { survey: _none, ...plain } = w.store;
        const adapter: Adapter = {
          ...plain,
          list: async (scope) => [...units.values()].filter((i) => i.scope === scope),
          ...(marked
            ? {
                survey: async () => ({
                  basis: "copies",
                  units: [...units].map(([key, i]) => ({ key, stamp: JSON.stringify(i.content) })),
                  read: async (keys: readonly string[]) => {
                    reads.push([...keys]);
                    return {
                      units: keys.map((key) => {
                        const i = units.get(key) as MemoryItem;
                        return { key, stamp: JSON.stringify(i.content), items: [i] };
                      }),
                      diagnostics: [],
                    };
                  },
                }),
              }
            : {}),
        };
        w.db.exec("DELETE FROM store_marks");
        const deps = { ...w.deps, adapter };
        const pass = (minute: number) =>
          adoptStoreItems(deps, omar, OMAR, later(minute), { check: { kind: "none" } });
        const out = [await pass(1), await pass(2)];
        reads.length = 0;
        units.set("9.md", { ...copy, content: "and changed" } as MemoryItem);
        out.push(await pass(3));
        if (marked) expect(reads.flat().sort()).toEqual(["2.md", "9.md"]);
        units.delete("9.md");
        out.push(await pass(4), await pass(5));
        return { out, events: allEvents(w.db).map((e) => [e.op, e.item_id, e.decision, e.reason]) };
      };
      expect(await run(true)).toEqual(await run(false));
    });

    // Finding 2.
    it("is not starved by a clock that was ahead: what it dated in the future is read first", async () => {
      const w = await world(backend, 200);
      const year = 365 * 24 * 60;
      const some = { check: { kind: "oldest" as const, units: 20 } };
      await w.adopt(some, w.db, later(year));
      const ahead = new Set(w.survey.reads.flat());
      expect(ahead.size).toBeGreaterThanOrEqual(20);
      const n = Number([...ahead][0]?.slice(-12));
      await unseen(w, n, { content: "changed while the clock was wrong" });
      expect(await w.adopt(some, w.db, later(1))).toMatchObject({ allowed: 1 });
    });

    it("checks the store whole a day after some of it was last read, and says so before it reads", async () => {
      const w = await world(backend, 300);
      const said: WholeCheck[] = [];
      const daily = (hour: number) => {
        w.survey.reads.length = 0;
        return w.adopt(
          {
            check: { kind: "oldest", units: 10, wholeAfterMs: WHOLE_AFTER_MS },
            onWhole: (whole) => {
              expect(w.survey.reads).toEqual([]);
              said.push(whole);
            },
          },
          w.db,
          later(hour * 60),
        );
      };
      await daily(23);
      expect(said).toEqual([]);
      expect(w.survey.reads.flat().length).toBeLessThan(300);
      await unseen(w, 9, { content: "changed behind its stamp" });
      await daily(24);
      expect(said).toEqual([{ units: 300, why: "due" }]);
      expect(itemById(w.db, id(9))?.content).toBe("changed behind its stamp");
      // A day from then, not from the first.
      await daily(47);
      expect(said).toHaveLength(1);
      // A clock ahead of the last reading of it makes it due as well.
      await daily(1);
      expect(said).toHaveLength(2);
      w.db.exec("DELETE FROM store_marks");
      await daily(48);
      expect(said.at(-1)).toEqual({ units: 300, why: "first" });
    });

    // Finding 9: a long check is not lost to a read that saved meanwhile.
    it("keeps what a whole check found when a quick pass saved while it ran", async () => {
      const w = await world(backend, 60);
      await unseen(w, 9, { content: "changed behind its stamp" });
      const { adapter, reached, release } = halting(w.store);
      const older = { check: { kind: "older" as const, ms: 10 * 60_000 } };
      const slow = adoptStoreItems(
        { ...w.deps, db: another(w.db), adapter },
        omar,
        OMAR,
        later(10),
        older,
      );
      await reached;
      await w.store.write(item(5, { scope: OMAR, content: "edited in the open" }));
      await w.adopt(undefined, another(w.db), later(11));
      release();
      expect(await slow).toMatchObject({ allowed: 1 });
      expect(missedEdits(w.db)).toBe(1);
      // Neither the check nor the quick pass's reading is made again.
      w.survey.reads.length = 0;
      const next = await w.adopt(older, another(w.db), later(12));
      expect(next).toMatchObject({ listed: 60, unchanged: 60 });
      expect(w.survey.reads).toEqual([]);
      expect(itemById(w.db, id(5))?.content).toBe("edited in the open");
      expect(itemById(w.db, id(9))?.content).toBe("changed behind its stamp");
    });

    it("shows no word of a retired item for an edit its stamp hides", async () => {
      const w = await world(backend, 8);
      await createPlane(w.deps).write(
        omar,
        item(2, { scope: OMAR, content: "retired words", version: 2, ttl: 60, valid_from: AT }),
        AT,
      );
      await createPlane(w.deps).retain(omar, OMAR, later(5));
      await w.adopt(undefined, w.db, later(5));
      await unseen(w, 2, { content: "retired words, edited unseen" });
      const { items } = await createPlane(w.deps).read(omar, { at: later(6), text: "retired" });
      expect(items).toEqual([]);
    });
  });

  describe(`a sweep with nothing due, on ${backend.name}`, () => {
    const policy = testPolicy({
      retention: [
        { scope: "person", class: "semantic", ttl: 3_600, budget: 50, eviction: "recency" },
      ],
    });
    it("reads no item, and the same few rows at two sizes", async () => {
      const cost = async (n: number) => {
        const db = backend.migrated();
        const c = countingDb(db);
        let k = 0;
        const deps = { adapter: createFakeAdapter(), policy, newId: () => id(900_000 + ++k) };
        const plane = createPlane({ ...deps, db });
        for (let i = 1; i <= n; i++)
          await plane.write(omar, item(i, { scope: OMAR, valid_from: AT }), AT);
        c.reset();
        const swept = await createPlane({ ...deps, db: c.db }).retain(omar, OMAR, later(10));
        expect(swept).toEqual({ decision: "allow", events: [], expired: [], evicted: [] });
        return c.counts();
      };
      const small = await cost(5);
      expect(await cost(40)).toEqual(small);
      expect(small.rows).toBeLessThanOrEqual(1);
    });

    it("still retires an item in the very second its ttl ends, and none before", async () => {
      const db = backend.migrated();
      let k = 0;
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy,
        newId: () => id(900_000 + ++k),
      });
      await plane.write(omar, item(1, { scope: OMAR, valid_from: "2026-10-25T12:00:00.5Z" }), AT);
      expect((await plane.retain(omar, OMAR, "2026-10-25T13:00:00.4Z")).expired).toEqual([]);
      expect((await plane.retain(omar, OMAR, "2026-10-25T13:00:00.5Z")).expired).toEqual([id(1)]);
    });
  });
});
