// The contract of Db.prefetch on Postgres (card GV21): an answer sent ahead is
// handed to the identical read of its transaction, unless a write to a table it
// reads was made after it was sent, however that write is run (its second
// review: a write read with `get` or `all`, INSERT, UPDATE or DELETE with
// RETURNING, voided nothing).
import { afterEach, describe, expect, test } from "vitest";
import type { Db } from "../../src/db/db.ts";
import { postgresWire } from "../../src/db/postgres.ts";
import { freshSchema, openInSchema, postgresUrl } from "./backends.ts";

const url = postgresUrl();
const opened: Db[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

const COUNT = "SELECT count(*) AS n FROM t";
const OTHER = "SELECT count(*) AS n FROM u";
const AHEAD = [
  { sql: COUNT, params: [], reads: ["t"] },
  { sql: OTHER, params: [], reads: ["u"] },
];

function log(): Db {
  const db = openInSchema(url as string, freshSchema());
  opened.push(db);
  db.exec("CREATE TABLE t (a INTEGER); CREATE TABLE u (a INTEGER)");
  return db;
}
const hits = (db: Db) => postgresWire(db)?.prefetchHits ?? 0;

const WRITES: readonly [string, (db: Db) => unknown][] = [
  ["run", (db) => db.prepare("INSERT INTO t VALUES (?)").run(1)],
  ["get of a RETURNING", (db) => db.prepare("INSERT INTO t VALUES (?) RETURNING a").get(1)],
  ["all of a RETURNING", (db) => db.prepare("INSERT INTO t VALUES (?) RETURNING a").all(1)],
  [
    "get of a write inside WITH",
    (db) => db.prepare("WITH w AS (INSERT INTO t VALUES (?) RETURNING a) SELECT a FROM w").get(1),
  ],
];

describe.skipIf(url === undefined)("Db.prefetch on Postgres", () => {
  test.each(WRITES)("%s voids an answer over its table, kept or on its way", (_how, write) => {
    const db = log();
    // Kept: sent with the begin, so its answer is here before the write.
    db.prefetch?.(AHEAD);
    db.transaction(() => {
      write(db);
      expect(db.prepare(COUNT).get()).toEqual({ n: 1 });
    });
    // On its way: asked for inside the transaction, sent with the write itself.
    db.transaction(() => {
      db.prefetch?.(AHEAD);
      write(db);
      expect(db.prepare(COUNT).get()).toEqual({ n: 2 });
    });
  });

  test.each(WRITES.slice(0, 3))("%s leaves an answer over another table", (_how, write) => {
    const db = log();
    const before = hits(db);
    db.prefetch?.(AHEAD);
    db.transaction(() => {
      write(db);
      expect(db.prepare(OTHER).get()).toEqual({ n: 0 });
    });
    expect(hits(db) - before).toBe(1);
  });

  test("a read that begins with WITH voids nothing", () => {
    const db = log();
    const before = hits(db);
    db.prefetch?.(AHEAD);
    db.transaction(() => {
      expect(db.prepare("WITH w AS (SELECT 1 AS a) SELECT a FROM w").get()).toEqual({ a: 1 });
      expect(db.prepare(COUNT).get()).toEqual({ n: 0 });
    });
    expect(hits(db) - before).toBe(1);
  });
});
