// The Db contract (ADR 0024, decision 1): what every backend behind the
// synchronous Db interface must do, as a suite run through a backend factory.
// contract.test.ts runs it on node:sqlite and on Postgres. Column types differ
// by dialect only where SQL itself differs (BLOB and BYTEA, REAL and DOUBLE
// PRECISION); what a caller observes is the same, except the differences the
// "documented differences" block pins per dialect (ADR 0024 amendments).
import { afterEach, describe, expect, test } from "vitest";
import { type Db, DbLockWaitError, type Param, SnapshotUseError } from "../../src/db/db.ts";
import { LogNewerError, MIGRATIONS, migrate } from "../../src/db/migrate.ts";
import { STATEMENT_CACHE_SIZE, statementCacheStats } from "../../src/db/statement-cache.ts";
import { type Backend, backendDb } from "./backends.ts";

const typed = (db: Db) =>
  db.dialect === "postgres"
    ? "CREATE TABLE p (s TEXT, i INTEGER, f DOUBLE PRECISION, b BIGINT, n TEXT, y BYTEA)"
    : "CREATE TABLE p (s TEXT, i INTEGER, f REAL, b BIGINT, n TEXT, y BLOB)";

export function dbContract(backend: Backend): void {
  const open: Db[] = [];
  const fresh = () => {
    const db = backend.open();
    open.push(db);
    return db;
  };
  afterEach(() => {
    for (const db of open.splice(0)) {
      try {
        db.close();
      } catch {
        // already closed by the test
      }
    }
  });

  describe("statements", () => {
    test("exec runs several statements in one call", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (a INTEGER); INSERT INTO t VALUES (1); INSERT INTO t VALUES (2)");
      expect(db.prepare("SELECT a FROM t ORDER BY a").all()).toEqual([{ a: 1 }, { a: 2 }]);
    });

    test("prepare binds every Param type and reads each back as it was bound", () => {
      const db = fresh();
      db.exec(typed(db));
      const row: Param[] = [
        'it\'s "quoted", ? and Ã©',
        42,
        0.5,
        2n ** 40n,
        null,
        new Uint8Array([0, 1, 254, 255]),
      ];
      db.prepare("INSERT INTO p (s, i, f, b, n, y) VALUES (?, ?, ?, ?, ?, ?)").run(...row);
      const back = db.prepare("SELECT s, i, f, b, n, y FROM p").get();
      // A bigint within the safe range reads back as a number, as node:sqlite returns it.
      expect(back).toEqual({
        s: row[0],
        i: 42,
        f: 0.5,
        b: 2 ** 40,
        n: null,
        y: new Uint8Array([0, 1, 254, 255]),
      });
      expect(back?.y).toBeInstanceOf(Uint8Array);
    });

    test("a ? inside a string literal is text, not a placeholder", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (s TEXT, i INTEGER)");
      db.prepare("INSERT INTO t (s, i) VALUES ('what?', ?)").run(7);
      expect(db.prepare("SELECT s, i FROM t WHERE i = ? AND s = 'what?'").get(7)).toEqual({
        s: "what?",
        i: 7,
      });
    });

    test("run reports how many rows it changed", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (a INTEGER)");
      const insert = db.prepare("INSERT INTO t VALUES (?)");
      expect(Number(insert.run(1).changes)).toBe(1);
      insert.run(2);
      expect(Number(db.prepare("UPDATE t SET a = a + 10").run().changes)).toBe(2);
      expect(Number(db.prepare("DELETE FROM t WHERE a < 0").run().changes)).toBe(0);
    });

    test("get returns the first row keyed by column name, or undefined", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (a INTEGER, b TEXT)");
      expect(db.prepare("SELECT a, b FROM t").get()).toBeUndefined();
      db.prepare("INSERT INTO t VALUES (?, ?)").run(1, "x");
      db.prepare("INSERT INTO t VALUES (?, ?)").run(2, "y");
      expect(db.prepare("SELECT a, b AS label FROM t ORDER BY a").get()).toEqual({
        a: 1,
        label: "x",
      });
    });

    test("all returns every row in order, or an empty list", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (a INTEGER)");
      expect(db.prepare("SELECT a FROM t").all()).toEqual([]);
      for (const a of [3, 1, 2]) db.prepare("INSERT INTO t VALUES (?)").run(a);
      expect(db.prepare("SELECT a FROM t ORDER BY a DESC").all()).toEqual([
        { a: 3 },
        { a: 2 },
        { a: 1 },
      ]);
    });

    test("integer aggregates read back as numbers", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (seq BIGINT)");
      expect(db.prepare("SELECT count(*) AS n FROM t").get()).toEqual({ n: 0 });
      expect(db.prepare("SELECT coalesce(max(seq) + 1, 0) AS n FROM t").get()).toEqual({ n: 0 });
      db.prepare("INSERT INTO t VALUES (?)").run(4);
      expect(db.prepare("SELECT coalesce(max(seq) + 1, 0) AS n FROM t").get()).toEqual({ n: 5 });
    });

    test("a failing statement throws and leaves the connection usable", () => {
      const db = fresh();
      expect(() => db.prepare("SELECT a FROM no_such_table").all()).toThrow();
      expect(db.prepare("SELECT 1 AS one").get()).toEqual({ one: 1 });
    });

    test("sum and avg read back as numbers", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (b BIGINT, i INTEGER)");
      db.prepare("INSERT INTO t VALUES (?, ?)").run(5, 1);
      db.prepare("INSERT INTO t VALUES (?, ?)").run(6, 2);
      expect(db.prepare("SELECT sum(b) AS s, avg(i) AS a FROM t").get()).toEqual({ s: 11, a: 1.5 });
    });

    test("a boolean expression reads back as 1 or 0", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (b BIGINT)");
      db.prepare("INSERT INTO t VALUES (?)").run(5);
      expect(db.prepare("SELECT (b = 5) AS yes, (b = 6) AS no FROM t").get()).toEqual({
        yes: 1,
        no: 0,
      });
    });
  });

  describe("documented differences", () => {
    test("an unquoted alias keeps its case on SQLite and is folded on Postgres; a quoted one keeps it on both", () => {
      const db = fresh();
      const row = db.prepare('SELECT 1 AS seqNum, 2 AS "seqNum2"').get();
      expect(row).toEqual(
        db.dialect === "postgres" ? { seqnum: 1, seqNum2: 2 } : { seqNum: 1, seqNum2: 2 },
      );
    });

    test("a fraction bound to an INTEGER column: SQLite stores it, Postgres refuses it", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (i INTEGER)");
      const insert = () => db.prepare("INSERT INTO t VALUES (?)").run(0.5);
      if (db.dialect === "postgres") expect(insert).toThrow(/integer/);
      else {
        insert();
        expect(db.prepare("SELECT i FROM t").get()).toEqual({ i: 0.5 });
      }
    });

    test("invalid SQL throws at prepare on SQLite and at the first run on Postgres", () => {
      const db = fresh();
      if (db.dialect === "postgres") {
        const statement = db.prepare("SELEC nonsense");
        expect(() => statement.all()).toThrow();
      } else {
        expect(() => db.prepare("SELEC nonsense")).toThrow();
      }
    });
  });

  describe("transactions", () => {
    const table = () => {
      const db = fresh();
      db.exec("CREATE TABLE t (a INTEGER)");
      const insert = (a: number) => db.prepare("INSERT INTO t VALUES (?)").run(a);
      const rows = () =>
        db
          .prepare("SELECT a FROM t ORDER BY a")
          .all()
          .map((r) => r.a);
      return { db, insert, rows };
    };

    test("commits the body's writes and returns its value", () => {
      const { db, insert, rows } = table();
      expect(
        db.transaction(() => {
          insert(1);
          return "done";
        }),
      ).toBe("done");
      expect(rows()).toEqual([1]);
    });

    test("rolls back when the body throws, and rethrows", () => {
      const { db, insert, rows } = table();
      expect(() =>
        db.transaction(() => {
          insert(1);
          throw new Error("boom");
        }),
      ).toThrow("boom");
      expect(rows()).toEqual([]);
      db.transaction(() => insert(2));
      expect(rows()).toEqual([2]);
    });

    test("a nested transaction is a savepoint: its rollback keeps the outer work", () => {
      const { db, insert, rows } = table();
      db.transaction(() => {
        insert(1);
        expect(() =>
          db.transaction(() => {
            insert(2);
            throw new Error("inner");
          }),
        ).toThrow("inner");
        db.transaction(() => insert(3));
      });
      expect(rows()).toEqual([1, 3]);
    });

    test("an outer rollback undoes a committed savepoint", () => {
      const { db, insert, rows } = table();
      expect(() =>
        db.transaction(() => {
          db.transaction(() => insert(1));
          throw new Error("outer");
        }),
      ).toThrow("outer");
      expect(rows()).toEqual([]);
    });

    test("a failed statement inside a savepoint does not abort the outer transaction", () => {
      const { db, insert, rows } = table();
      db.transaction(() => {
        insert(1);
        expect(() =>
          db.transaction(() => db.prepare("SELECT a FROM no_such_table").all()),
        ).toThrow();
        insert(2);
      });
      expect(rows()).toEqual([1, 2]);
    });

    test("refuses an asynchronous body, which would commit before its awaited work, and rolls back", () => {
      const { db, insert, rows } = table();
      expect(() => db.transaction(() => Promise.resolve(insert(1)))).toThrow(/synchronous/);
      expect(rows()).toEqual([]);
      db.transaction(() => insert(2));
      expect(rows()).toEqual([2]);
    });

    test("two connections to one database share a dense sequence", () => {
      const [a, b] = backend.pair();
      open.push(a, b);
      a.exec("CREATE TABLE t (seq INTEGER PRIMARY KEY)");
      for (const db of [a, b, a, b]) {
        db.transaction(() => {
          const next = db.prepare("SELECT coalesce(max(seq) + 1, 0) AS n FROM t").get();
          db.prepare("INSERT INTO t VALUES (?)").run(Number(next?.n));
        });
      }
      expect(
        b
          .prepare("SELECT seq FROM t ORDER BY seq")
          .all()
          .map((r) => r.seq),
      ).toEqual([0, 1, 2, 3]);
    });

    // Card GV7: a guard's deadline bounds its wait for the log's lock. The
    // bound is the outermost transaction's, at most the backend's own limit,
    // and the backend's own wait comes back after it, taken or not.
    test("card GV7: a bounded wait gives up when another connection holds the lock, and leaves the default wait as it was", () => {
      const [a, b] = backend.pair();
      open.push(a, b);
      a.exec("CREATE TABLE t (a INTEGER)");
      const insert = (db: Db, n: number) => db.prepare("INSERT INTO t VALUES (?)").run(n);
      a.transaction(() => {
        insert(a, 1);
        expect(() => b.transaction(() => insert(b, 2), { waitMs: 20 })).toThrow(DbLockWaitError);
        expect(() => b.transaction(() => insert(b, 3), { waitMs: 0 })).toThrow(DbLockWaitError);
      });
      // Free now: the bound takes the lock at once, and nothing of the refused bodies ran.
      expect(b.transaction(() => insert(b, 4), { waitMs: 20 })).toMatchObject({});
      expect(
        b
          .prepare("SELECT a FROM t ORDER BY a")
          .all()
          .map((r) => Number(r.a)),
      ).toEqual([1, 4]);
      // The backend's own wait is back: 5 s on SQLite, no lock timeout on Postgres.
      if (b.dialect === "sqlite")
        expect(Number(Object.values(b.prepare("PRAGMA busy_timeout").get() ?? {})[0])).toBe(5000);
      else expect(String(b.prepare("SHOW lock_timeout").get()?.lock_timeout)).toBe("0");
    });

    test("card GV7: a nested transaction ignores a bound, and a bound that is not a time is refused before anything runs", () => {
      const { db, insert, rows } = table();
      db.transaction(() => {
        insert(1);
        db.transaction(() => insert(2), { waitMs: 0 });
      });
      expect(rows()).toEqual([1, 2]);
      for (const waitMs of [-1, Number.NaN, Number.POSITIVE_INFINITY])
        expect(() => db.transaction(() => insert(9), { waitMs })).toThrow(/waitMs/);
      expect(rows()).toEqual([1, 2]);
    });
  });

  describe("migrations", () => {
    test("applies every migration once, in order, and records it", () => {
      const db = fresh();
      expect(migrate(db)).toEqual(MIGRATIONS.map((m) => m.id));
      expect(migrate(db)).toEqual([]);
      const applied = db.prepare("SELECT id FROM schema_migrations ORDER BY id").all();
      expect(applied.map((r) => r.id)).toEqual(MIGRATIONS.map((m) => m.id));
    });

    test("rolls back a failing migration and records nothing for it", () => {
      const db = fresh();
      const broken = [
        ...MIGRATIONS,
        { id: 999, name: "broken", up: "CREATE TABLE x (a INTEGER); NOT SQL" },
      ];
      expect(() => migrate(db, broken)).toThrow();
      const ids = db
        .prepare("SELECT id FROM schema_migrations")
        .all()
        .map((r) => r.id);
      expect(ids).not.toContain(999);
      expect(() => db.prepare("SELECT a FROM x").all()).toThrow();
    });

    // GV54 item 23: a script that calls migrate alone meets what openLog refuses.
    test("refuses a log that holds a migration it does not know, and applies nothing to it", () => {
      const held = (db: Db) =>
        db.prepare("SELECT id, name FROM schema_migrations ORDER BY id").all();
      const last = MIGRATIONS.at(-1) as (typeof MIGRATIONS)[number];
      const newer = { id: 9_999, name: "from the future" };
      const note = (db: Db, m: { id: number; name: string }) =>
        db.prepare("INSERT INTO schema_migrations (id, name) VALUES (?, ?)").run(m.id, m.name);

      // A newer log that lacks one this Engram has: the one it lacks is not applied either.
      const db = fresh();
      migrate(db, MIGRATIONS.slice(0, -1));
      note(db, newer);
      const before = held(db);
      expect(() => migrate(db)).toThrow(LogNewerError);
      expect(() => migrate(db)).toThrow(/does not know \(9999\).*update Engram/);
      expect(held(db)).toEqual(before);
      // The list it is given counts as known, so a caller's own migration stays open to it.
      expect(migrate(db, [...MIGRATIONS, { ...newer, up: "" }])).toEqual([last.id]);

      // One of its numbers under another name is another program's, or another branch's.
      const other = fresh();
      migrate(other, MIGRATIONS.slice(0, -1));
      note(other, { id: last.id, name: "another branch's" });
      expect(() => migrate(other)).toThrow(`(${last.id})`);

      // And one that lands while this one migrates: judged again under the lock.
      const raced = fresh();
      const during = MIGRATIONS.map((m) =>
        m.id === 2 ? { ...m, fill: (d: Db) => void note(d, newer) } : m,
      );
      expect(() => migrate(raced, during)).toThrow(LogNewerError);
      expect(held(raced).map((r) => Number(r.id))).toEqual([1, 2, newer.id]);
    });
  });

  describe("close", () => {
    test("a closed Db refuses statements", () => {
      const db = fresh();
      db.close();
      expect(() => db.prepare("SELECT 1 AS one").get()).toThrow();
    });
  });

  // Card GV50, item 8: a bounded least recently used cache per handle, of
  // prepared statements on SQLite and of the placeholder rewrite on Postgres,
  // keyed by SQL text; what a caller observes is the same as without it.
  describe("the statement cache", () => {
    // A handle of the backend's own (pair: never Postgres's pooled one, whose
    // connection outlives the test), its second connection closed at once.
    const fresh = () => {
      const [db, other] = backend.pair();
      other.close();
      open.push(db);
      return db;
    };
    const stats = (db: Db) => {
      const s = statementCacheStats(backendDb(db));
      if (s === undefined) throw new Error("the backend registered no statement cache");
      return s;
    };

    test("the same text reuses its entry, with the same results", () => {
      const db = fresh();
      db.exec("CREATE TABLE c (a INTEGER)");
      const sql = "INSERT INTO c (a) VALUES (?)";
      const before = stats(db);
      db.prepare(sql).run(1);
      db.prepare(sql).run(2);
      db.prepare(sql).run(3);
      const after = stats(db);
      expect(after.misses - before.misses).toBe(1);
      expect(after.hits - before.hits).toBe(2);
      const read = "SELECT a FROM c WHERE a >= ? ORDER BY a";
      expect(db.prepare(read).all(2)).toEqual([{ a: 2 }, { a: 3 }]);
      expect(db.prepare(read).all(1)).toEqual([{ a: 1 }, { a: 2 }, { a: 3 }]);
      expect(db.prepare(read).get(3)).toEqual({ a: 3 });
      expect(db.prepare(read).get(4)).toBeUndefined();
    });

    test("a cached statement works after it threw", () => {
      const db = fresh();
      db.exec("CREATE TABLE u (a INTEGER PRIMARY KEY)");
      const insert = "INSERT INTO u (a) VALUES (?)";
      db.prepare(insert).run(1);
      expect(() => db.prepare(insert).run(1)).toThrow();
      expect(db.prepare(insert).run(2).changes).toBe(1);
      expect(db.prepare("SELECT a FROM u ORDER BY a").all()).toEqual([{ a: 1 }, { a: 2 }]);
      // Inside a transaction that rolls back, then after it.
      expect(() =>
        db.transaction(() => {
          db.prepare(insert).run(3);
          db.prepare(insert).run(3);
        }),
      ).toThrow();
      expect(db.prepare(insert).run(3).changes).toBe(1);
      expect(db.prepare("SELECT a FROM u ORDER BY a").all()).toEqual([
        { a: 1 },
        { a: 2 },
        { a: 3 },
      ]);
    });

    test("a text that does not prepare is not kept", () => {
      const db = fresh();
      const before = stats(db);
      const bad = db.dialect === "postgres" ? "SELECT ?1 AS n" : "SELEC 1";
      expect(() => db.prepare(bad).get()).toThrow();
      expect(() => db.prepare(bad).get()).toThrow();
      expect(stats(db).size).toBe(before.size);
    });

    test("close lets go of every entry, and nothing prepared runs after it", () => {
      const db = fresh();
      const sql = "SELECT 1 AS one";
      const s = db.prepare(sql);
      expect(s.get()).toEqual({ one: 1 });
      db.close();
      expect(stats(db).size).toBe(0);
      expect(() => s.get()).toThrow();
      expect(() => db.prepare(sql).get()).toThrow();
    });

    test("the bound evicts the least recently used text", () => {
      const db = fresh();
      const before = stats(db);
      expect(before.capacity).toBe(STATEMENT_CACHE_SIZE);
      const text = (i: number) => `SELECT ${i} AS n`;
      db.prepare(text(0)).get();
      for (let i = 1; i <= STATEMENT_CACHE_SIZE + 10; i++) {
        expect(db.prepare(text(i)).get()).toEqual({ n: i });
        // Text 1 is used again each time, so it is never the least recently used.
        expect(db.prepare(text(1)).get()).toEqual({ n: 1 });
      }
      const after = stats(db);
      expect(after.size).toBe(STATEMENT_CACHE_SIZE);
      expect(after.evictions - before.evictions).toBeGreaterThanOrEqual(11);
      const misses = after.misses;
      expect(db.prepare(text(0)).get()).toEqual({ n: 0 });
      expect(stats(db).misses).toBe(misses + 1);
      const kept = stats(db).hits;
      expect(db.prepare(text(1)).get()).toEqual({ n: 1 });
      expect(stats(db).hits).toBe(kept + 1);
    });
  });

  // Card GV6 (ADR 0024's amendment of 2026-12-24): the read snapshot on one
  // handle. What two connections see of each other is snapshot.test.ts's.
  describe("the read snapshot", () => {
    const snap = <T>(db: Db, fn: () => T): T => {
      if (db.snapshot === undefined) throw new Error(`${backend.name} has no snapshot`);
      return db.snapshot(fn);
    };

    test("reads what the handle committed, and returns what its body returns", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (a INTEGER); INSERT INTO t VALUES (1)");
      expect(snap(db, () => db.prepare("SELECT a FROM t").all())).toEqual([{ a: 1 }]);
    });

    test("a statement prepared before the snapshot reads the snapshot inside it", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (a INTEGER); INSERT INTO t VALUES (1)");
      const count = db.prepare("SELECT count(*) AS n FROM t");
      expect(Number(count.get()?.n)).toBe(1);
      expect(Number(snap(db, () => count.get())?.n)).toBe(1);
    });

    test("refuses a write inside it, and the handle writes again after it", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (a INTEGER)");
      expect(() => snap(db, () => db.prepare("INSERT INTO t VALUES (1)").run())).toThrow();
      expect(() => snap(db, () => db.exec("INSERT INTO t VALUES (2)"))).toThrow();
      expect(db.prepare("SELECT count(*) AS n FROM t").get()?.n).toBe(0);
      db.prepare("INSERT INTO t VALUES (3)").run();
      expect(db.prepare("SELECT a FROM t").all()).toEqual([{ a: 3 }]);
    });

    test("refuses a transaction inside it, and a snapshot inside a transaction", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (a INTEGER)");
      expect(() => snap(db, () => db.transaction(() => 1))).toThrow(SnapshotUseError);
      expect(() => db.transaction(() => snap(db, () => 1))).toThrow(SnapshotUseError);
      // Both left the handle as it was.
      db.transaction(() => db.prepare("INSERT INTO t VALUES (1)").run());
      expect(snap(db, () => db.prepare("SELECT a FROM t").all())).toEqual([{ a: 1 }]);
    });

    test("a nested snapshot runs in the same view; a body that throws ends the view", () => {
      const db = fresh();
      db.exec("CREATE TABLE t (a INTEGER); INSERT INTO t VALUES (1)");
      expect(snap(db, () => snap(db, () => db.prepare("SELECT a FROM t").all()))).toEqual([
        { a: 1 },
      ]);
      expect(() =>
        snap(db, () => {
          throw new Error("boom");
        }),
      ).toThrow("boom");
      db.prepare("INSERT INTO t VALUES (2)").run();
      expect(snap(db, () => db.prepare("SELECT count(*) AS n FROM t").get()?.n)).toBe(2);
    });

    test("takes a synchronous body", () => {
      const db = fresh();
      expect(() => snap(db, () => Promise.resolve(1))).toThrow(/synchronous/);
      expect(snap(db, () => 2)).toBe(2);
    });
  });
}
