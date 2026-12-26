// Card GV55, its review's finding B1: what a Postgres handle answers after a
// statement that failed when some of its rows had already come. postgres.js
// 3.4.9 puts the next result's rows after as many holes, since its row counter
// is reset only when a command completes; the worker drops the holes
// (src/db/postgres-worker.ts rows), and closes the handle when the rows it is
// left with are not as many as the server counted (transport.test.ts, the
// lost row).
import { afterEach, describe, expect, test } from "vitest";
import { type Db, DbTimeoutError } from "../../src/db/db.ts";
import { openPostgres } from "../../src/db/postgres.ts";
import { postgresUrl } from "./backends.ts";

const url = postgresUrl();

/** Fails at its third row, two sent. */
const DIVIDES = "SELECT 1/(3-g) AS x FROM generate_series(1,5) g";
/** Cancelled by the server at the handle's timeout, two rows sent. */
const SLEEPS =
  "SELECT g, CASE WHEN g > 2 THEN pg_sleep(30)::text ELSE 'a' END AS s FROM generate_series(1,4) g";

describe.skipIf(url === undefined)("after a statement that failed partway through its rows", () => {
  let db: Db;
  afterEach(() => {
    try {
      db.close();
    } catch {
      // closed by the test
    }
  });

  const failures = [
    [
      "a division by zero",
      () => expect(() => db.prepare(DIVIDES).all()).toThrow(/division by zero/),
    ],
    [
      "the server's cancel at the timeout",
      () => expect(() => db.prepare(SLEEPS).all()).toThrow(DbTimeoutError),
    ],
  ] as const;

  /** Each way of asking, each after a failure of its own, since a completed command hides the next. */
  const askedAfter = (fail: () => void, recover: (fn: () => void) => void = (fn) => fn()) => {
    recover(fail);
    expect(db.prepare("SELECT 7 AS n").get()).toEqual({ n: 7 });
    recover(fail);
    expect(db.prepare("SELECT 7 AS n").all()).toStrictEqual([{ n: 7 }]);
    recover(fail);
    // With parameters, a statement takes the driver's other path.
    expect(db.prepare("SELECT CAST(? AS integer) AS n").all(7)).toStrictEqual([{ n: 7 }]);
    recover(fail);
    expect(db.prepare("SELECT g AS n FROM generate_series(1,3) g").all()).toStrictEqual([
      { n: 1 },
      { n: 2 },
      { n: 3 },
    ]);
    recover(fail);
    expect(db.prepare("SELECT 7 AS n WHERE false").all()).toStrictEqual([]);
    recover(fail);
    expect(db.prepare("SELECT 7 AS n WHERE false").get()).toBeUndefined();
  };
  const writesAfter = (fail: () => void, recover: (fn: () => void) => void = (fn) => fn()) => {
    recover(fail);
    expect(db.prepare("INSERT INTO pg_temp.t VALUES (?), (?)").run(1, 2)).toEqual({ changes: 2 });
    recover(fail);
    expect(db.prepare("UPDATE pg_temp.t SET n = n + 10 RETURNING n").all()).toStrictEqual([
      { n: 11 },
      { n: 12 },
    ]);
    recover(fail);
    expect(db.prepare("DELETE FROM pg_temp.t WHERE n = ? RETURNING n").run(11)).toEqual({
      changes: 1,
    });
  };

  test.each(failures)("%s: outside a transaction the next answers are whole", (_name, fail) => {
    db = openPostgres(url ?? "", { timeoutMs: 700 });
    db.exec("CREATE TEMP TABLE t (n INTEGER)");
    askedAfter(fail);
    writesAfter(fail);
  });

  test.each(failures)("%s: inside a transaction, and after its rollback", (_name, fail) => {
    db = openPostgres(url ?? "", { timeoutMs: 700 });
    db.exec("CREATE TEMP TABLE t (n INTEGER)");
    // A savepoint takes the failure, and the outer transaction goes on.
    const inSavepoint = (fn: () => void) =>
      expect(() =>
        db.transaction(() => {
          fn();
          throw new Error("rolled back to the savepoint");
        }),
      ).toThrow("rolled back to the savepoint");
    db.transaction(() => {
      askedAfter(fail, inSavepoint);
      writesAfter(fail, inSavepoint);
    });
    askedAfter(fail, inSavepoint);
  });

  test.each(failures)("%s: on the snapshot's connection", (_name, fail) => {
    db = openPostgres(url ?? "", { timeoutMs: 700 });
    // The failure aborts the view it happens in; the next view is on the same connection.
    const inSnapshot = (fn: () => unknown) => db.snapshot?.(fn);
    for (const [ask, answer] of [
      [() => db.prepare("SELECT 7 AS n").get(), { n: 7 }],
      [() => db.prepare("SELECT 7 AS n").all(), [{ n: 7 }]],
      [() => db.prepare("SELECT CAST(? AS integer) AS n").all(7), [{ n: 7 }]],
    ] as const) {
      inSnapshot(fail);
      expect(inSnapshot(ask)).toStrictEqual(answer);
      expect(db.prepare("SELECT 8 AS n").all()).toStrictEqual([{ n: 8 }]);
    }
  });
});
