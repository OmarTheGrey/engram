// Card GV49 (the re-review of card GV3, point 5): a handle fills the content
// digests earlier handles left null, a batch with each append (refillDigests,
// review of card GV3, finding 3), and reads a row it cannot open once. But
// once it had read to the end, any new null row (another handle's write it
// cannot open) started it over from the first id: each such append read
// every null row it had already failed to open, up to a batch of 500. It now
// reads, after its first pass, only the rows the events since name. The rows
// here are sealed under a data key no handle holds (a shredded person's, or
// another operator's): they never open.
import { expect, test } from "vitest";
import { refillDigests } from "../../../src/crypto/digest-key.ts";
import type { Db, Statement } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import type { MemoryItem } from "../../../src/schema.ts";

const uuid = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const SCOPE = "person:dana";

/** An item as a sealing handle stores it; `open` false: under a key no handle here holds. */
function stored(n: number, open: boolean): MemoryItem {
  return {
    id: uuid(n),
    class: "semantic",
    scope: SCOPE,
    owner: SCOPE,
    content: open
      ? `note ${n}`
      : `engram:sealed:v1:1:${Buffer.from(`not a real envelope ${n}`).toString("base64url")}`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: SCOPE },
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
    ...(open ? {} : { _sealed: true }),
  } as unknown as MemoryItem;
}

/** A Db counting the item rows the refill reads. */
function counting(db: Db) {
  let rows = 0;
  const wrapped: Db = {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    transaction: (fn) => db.transaction(fn),
    close: () => db.close(),
    prepare(sql): Statement {
      const s = db.prepare(sql);
      const ofItems = /FROM items WHERE (content_digest IS NULL|id IN)/.test(sql);
      return {
        run: (...p) => s.run(...p),
        get: (...p) => s.get(...p),
        all: (...p) => {
          const got = s.all(...p);
          if (ofItems) rows += got.length;
          return got;
        },
      };
    },
  };
  return { db: wrapped, rows: () => rows, reset: () => (rows = 0) };
}

/** A projected row with no digest, as a handle that could not compute one leaves it, and the event naming it. */
function leftNull(db: Db, n: number, open = false): void {
  const item = stored(n, open);
  db.prepare(
    "INSERT INTO items (id, status, body, seq, scope, owner, class, valid_from) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET body = excluded.body, seq = excluded.seq",
  ).run(item.id, "active", JSON.stringify(item), n, SCOPE, SCOPE, "semantic", item.valid_from);
  db.prepare(
    "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) VALUES (?, ?, 'write', ?, ?, NULL, ?, 'allow', '{}')",
  ).run(
    Number(db.prepare("SELECT coalesce(max(seq) + 1, 0) AS seq FROM events").get()?.seq),
    uuid(1_000_000 + n),
    item.id,
    SCOPE,
    SCOPE,
  );
}

const nulls = (db: Db) =>
  Number(db.prepare("SELECT count(*) AS n FROM items WHERE content_digest IS NULL").get()?.n);

test("a handle reads a null row it cannot open once, not again with each later one", () => {
  const c = counting(openSqlite(":memory:"));
  migrate(c.db);
  const N = 120;
  for (let i = 0; i < N; i++) leftNull(c.db, i);
  // The first pass reads every null row, once, and fills none.
  expect(refillDigests(c.db, null, 500, N)).toBe(0);
  expect(c.rows()).toBe(N);
  // Each new null row this handle cannot open is read, and none of the N.
  for (let i = 0; i < 5; i++) {
    leftNull(c.db, N + i);
    c.reset();
    expect(refillDigests(c.db, null, 500, N + i + 1)).toBe(0);
    expect(c.rows(), `row ${N + i}`).toBe(1);
  }
  // Nothing new: nothing is read.
  c.reset();
  expect(refillDigests(c.db, null, 500, N + 5)).toBe(0);
  expect(c.rows()).toBe(0);
  expect(nulls(c.db)).toBe(N + 5);
  c.db.close();
});

test("a later pass fills a new null row this handle opens, and a row the first pass found open", () => {
  const db = openSqlite(":memory:");
  migrate(db);
  leftNull(db, 0);
  leftNull(db, 1, true);
  expect(refillDigests(db, null, 500, 2)).toBe(1);
  expect(nulls(db)).toBe(1);
  leftNull(db, 2, true);
  leftNull(db, 3);
  expect(refillDigests(db, null, 500, 3)).toBe(1);
  expect(nulls(db)).toBe(2);
  db.close();
});
