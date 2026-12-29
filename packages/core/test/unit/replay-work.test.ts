// Card GV59d6: what a rebuild asks of the database is bounded by the pages of
// events it reads and the rows it leaves, not by the number of events. Counted
// and not timed, so it holds on any machine: before the card a rebuild made
// one exchange with Postgres for each event at least (110,548 for a log of
// 100,000), and three statements an event on either backend. The characters of
// the items' bodies it reads are no more than once for each event that names
// one, however wide they are (the card's review). And a rebuild
// that fails at any statement leaves the projection as it was.
import { expect, test } from "vitest";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { postgresWire } from "../../src/db/postgres.ts";
import { appendEvent, rebuild } from "../../src/events.ts";
import { captureProjection } from "../../src/log/snapshot.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { backendDb, forEachBackend } from "../db/backends.ts";
import { rebuildBefore } from "../helpers/replay-before.ts";
import { AT, id, item } from "./plane/helpers.ts";

const ITEMS = 120;

/** A log of ITEMS items, each written twice and the last ten retired, then `reads` reads of ten items each. */
function fill(db: Db, reads: number, from = 0): void {
  const event = (n: number) => ({
    ...{ id: id(500_000 + n), ts: AT, actor: "person:omar", decision: "allow" as const },
    ...{ scope_from: null, scope_to: null, reason: "r", schema_version: 1 as const },
  });
  let n = from;
  db.transaction(() => {
    if (from === 0)
      for (let round = 0; round < 2; round++)
        for (let k = 0; k < ITEMS; k++) {
          const it = item(k + 1, {
            ...{ scope: "team:core", content: `note ${k} round ${round}`, version: round + 1 },
            grants: [{ to: "person:lee", class: "semantic", mode: "read" }],
          } as unknown as Partial<MemoryItem>);
          const change = { op: "write" as const, policy_id: "p/write", item_id: it.id, item: it };
          appendEvent(db, { ...event(n++), ...change });
        }
    if (from === 0)
      for (let k = ITEMS - 10; k < ITEMS; k++)
        appendEvent(db, {
          ...{ ...event(n++), op: "retire", policy_id: "p/retire", item_id: id(k + 1) },
        } as Parameters<typeof appendEvent>[1]);
    for (let k = 0; k < reads; k++) {
      const item_ids = Array.from({ length: 10 }, (_, i) => id(((k + i) % ITEMS) + 1));
      const read = { op: "read", policy_id: "p/read", item_id: null, item_ids };
      appendEvent(db, { ...event(n++), ...read } as Parameters<typeof appendEvent>[1]);
    }
  });
}

/** `db` with its statements counted, or, at the `failAt`th, refused. */
function counted(db: Db, failAt = Number.POSITIVE_INFINITY) {
  const count = { statements: 0 };
  const step = () => {
    if (++count.statements === failAt) throw new Error("planted");
  };
  const handle: Db = {
    dialect: db.dialect,
    exec: (sql) => {
      step();
      db.exec(sql);
    },
    prepare: (sql) => {
      const s = db.prepare(sql);
      return {
        run(...p) {
          step();
          return s.run(...p);
        },
        get(...p) {
          step();
          return s.get(...p);
        },
        all(...p) {
          step();
          return s.all(...p);
        },
      };
    },
    transaction: (fn, options) => db.transaction(fn, options),
    close: () => db.close(),
  };
  return { handle, count };
}

forEachBackend((backend) => {
  test("a rebuild's statements and round trips do not grow with the events beside the pages they are read in", () => {
    const [db, other] = backend.pair();
    other.close();
    migrate(db);
    fill(db, 200);
    // Pages of a fifth of a replay's own, so that a small log has several.
    const held = { events: 100 };
    const trips = () => postgresWire(backendDb(db))?.roundTrips ?? 0;
    const asked = (replay: (db: Db) => { replayed: number }) => {
      const { handle, count } = counted(db);
      const from = trips();
      const { replayed } = replay(handle);
      return { events: replayed, statements: count.statements, trips: trips() - from };
    };
    const small = asked((h) => rebuild(h, { snapshots: false, held }));
    fill(db, 600, small.events);
    const large = asked((h) => rebuild(h, { snapshots: false, held }));
    expect(large.events - small.events).toBe(600);
    // 600 events more are six pages, each asked for its sizes and its events, and for the items it names.
    const more = 3 * 6 + 3;
    expect(large.statements - small.statements).toBeLessThanOrEqual(more);
    // The replay before the card, held to the same counts, fails them.
    const before = asked((h) => rebuildBefore(h, { snapshots: false }));
    expect(before.statements).toBeGreaterThan(3 * large.events);
    if (backend.name === "postgres") {
      expect(large.trips - small.trips).toBeLessThanOrEqual(more);
      expect(large.trips).toBeLessThan(70);
      expect(before.trips).toBeGreaterThan(large.events);
    }
    // On SQLite a row is a statement: the items, their words, their grants.
    else expect(large.statements).toBeLessThan(12 * ITEMS);
    db.close();
  }, 120_000);

  // The review of card GV59d6: the items a page of events names were read all
  // at once, whatever they held, and again at every event once they were more
  // than a replay may hold.
  test.each([
    ["retired", 200],
    ["retired", 6_000],
    ["written again", 200],
    ["written again", 6_000],
    ["retired between new ones", 6_000],
  ])(
    "items %s, of %i characters, are read no more than once an event, and no more at a time than may be held",
    (what, wide) => {
      const db = backend.open();
      migrate(db);
      const event = (n: number) => ({
        ...{ id: id(500_000 + n), ts: AT, actor: "person:omar", decision: "allow" as const },
        ...{ scope_from: null, scope_to: null, reason: "r", schema_version: 1 as const },
      });
      let n = 0;
      let made = 0;
      const write = (k: number, version: number) => {
        const content = `note ${k} ${`${"w".repeat(99)} `.repeat(wide / 100)}`;
        const it = item(k, { content, version });
        made += JSON.stringify(it).length;
        const change = { op: "write" as const, policy_id: "p/write", item_id: it.id, item: it };
        appendEvent(db, { ...event(n++), ...change });
      };
      const COUNT = 60;
      db.transaction(() => {
        for (let k = 1; k <= COUNT; k++) write(k, 1);
        made = 0;
        for (let k = 1; k <= COUNT; k++) {
          if (what === "written again") write(k, 2);
          else
            appendEvent(db, {
              ...{ ...event(n++), op: "retire", policy_id: "p/retire", item_id: id(k) },
            } as Parameters<typeof appendEvent>[1]);
          if (what === "retired between new ones") write(COUNT + k, 1);
        }
      });
      const chars = 100_000;
      const read = (replay: (db: Db) => unknown) => {
        const got = { all: 0, most: 0 };
        const handle: Db = {
          ...{ dialect: db.dialect, exec: (sql: string) => db.exec(sql) },
          ...{ transaction: db.transaction.bind(db), close: () => db.close() },
          prepare: (sql) => {
            const s = db.prepare(sql);
            if (!/\bbody\b/.test(sql) || !/\bitems\b/.test(sql)) return s;
            const seen = <T extends Record<string, unknown> | undefined>(rows: T[]) => {
              const sizes = rows.map((r) => (typeof r?.body === "string" ? r.body.length : 0));
              const sum = sizes.reduce((a, b) => a + b, 0);
              got.all += sum;
              if (rows.length > 1) got.most = Math.max(got.most, sum);
              return rows;
            };
            return {
              run: (...p) => s.run(...p),
              get: (...p) => seen([s.get(...p)])[0],
              all: (...p) => seen(s.all(...p)),
            };
          },
        };
        replay(handle);
        return got;
      };
      const once = read((h) => rebuildBefore(h, { snapshots: false }));
      expect(once.all).toBeGreaterThan(COUNT * wide);
      // Between new items, those read ahead may be read again once for as many characters written.
      const more = what === "retired between new ones" ? made : 0;
      for (const held of [{ chars }, { chars, events: 25 }]) {
        const now = read((h) => rebuild(h, { snapshots: false, held }));
        // Narrow ones are never read: they are held since they were made.
        if (wide > 1_000) expect(now.all, "in all").toBeGreaterThan(0);
        expect(now.all, "in all").toBeLessThanOrEqual(once.all + more);
        expect(now.most, "at a time").toBeLessThanOrEqual(chars / 2);
      }
      db.close();
    },
    120_000,
  );

  test("a rebuild that fails at any statement leaves the projection it found", () => {
    const db = backend.open();
    migrate(db);
    fill(db, 40);
    // What the log holds differs from what a rebuild makes, so a part of one would show.
    db.exec("UPDATE items SET owner = 'person:edited'; UPDATE read_counts SET n = n + 1");
    const kept = JSON.stringify(captureProjection(db));
    const held = { events: 50, items: 30, reads: 20 };
    const whole = counted(db);
    expect(() =>
      db.transaction(() => {
        rebuild(whole.handle, { snapshots: false, held });
        expect(JSON.stringify(captureProjection(db))).not.toBe(kept);
        throw new Error("back");
      }),
    ).toThrow("back");
    const all = whole.count.statements;
    // Every statement of the first and last few, and some between.
    const step = Math.max(1, Math.floor(all / 25));
    for (let at = 1; at <= all; at += at < 8 || at > all - 8 ? 1 : step) {
      expect(() => rebuild(counted(db, at).handle, { snapshots: false, held }), `${at}`).toThrow(
        "planted",
      );
      expect(JSON.stringify(captureProjection(db)), `after statement ${at} of ${all}`).toBe(kept);
    }
    // And the next one repairs it.
    rebuild(db, { snapshots: false });
    const owners = db
      .prepare("SELECT count(*) AS n FROM items WHERE owner = 'person:edited'")
      .get();
    expect(Number(owners?.n)).toBe(0);
    db.close();
  }, 120_000);
});
