// sqliteSlack's detectors, one crafted SQLite file each (card E9.14's
// verification, finding E914V-3): free pages only; a freed cell only (an
// UPDATE to a shorter value, as a redaction is); unused page space only (the
// last-written cell freed, so the content area moves past its bytes); and a
// clean file after reclaimSqlite. Each file is checked to hold the canary
// where a detector fires, so a detector that stops firing fails its test.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { reclaimSqlite, sqliteSlack } from "../../../src/log/sqlite-bytes.ts";

const CANARY = "CANARY-slack-41";

/** A rollback-journal SQLite file (no WAL), 1024-byte pages, built by `build`; its bytes. */
function crafted(build: (db: DatabaseSync) => void): { bytes: Uint8Array; text: string } {
  const path = join(mkdtempSync(join(tmpdir(), "engram-slack-")), "c.sqlite");
  const db = new DatabaseSync(path);
  db.exec("PRAGMA page_size = 1024");
  db.exec("PRAGMA journal_mode = DELETE");
  db.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)");
  // A clean start: VACUUM with secure_delete rewrites every page from zeroes.
  db.exec("PRAGMA secure_delete = ON");
  db.exec("VACUUM");
  build(db);
  db.close();
  const bytes = new Uint8Array(readFileSync(path));
  return { bytes, text: Buffer.from(bytes).toString("latin1") };
}

const counts = (b: Uint8Array) => {
  const s = sqliteSlack(b);
  return {
    clean: s.clean,
    freelist: s.freelist_pages,
    freeblocks: s.freeblock_pages,
    fragmented: s.fragmented_pages,
    unallocated: s.dirty_unallocated_pages,
  };
};

describe("sqliteSlack, one detector at a time", () => {
  test("free pages only: rows over many pages deleted under secure_delete leave the freelist and nothing else", () => {
    const f = crafted((db) => {
      db.exec("PRAGMA secure_delete = OFF");
      const insert = db.prepare("INSERT INTO t (v) VALUES (?)");
      for (let i = 0; i < 40; i++) insert.run(`${CANARY} ${i} ${"x".repeat(600)}`);
      // Deleted with secure_delete on: the freed pages go to the freelist, zeroed.
      db.exec("PRAGMA secure_delete = ON");
      db.exec("DELETE FROM t");
    });
    const c = counts(f.bytes);
    expect(c.freelist).toBeGreaterThan(0);
    expect(c).toMatchObject({ clean: false, freeblocks: 0, fragmented: 0, unallocated: 0 });
  });

  test("a freed cell only: an UPDATE to a shorter value leaves a freeblock holding the old bytes", () => {
    const f = crafted((db) => {
      db.exec("PRAGMA secure_delete = OFF");
      const insert = db.prepare("INSERT INTO t (v) VALUES (?)");
      insert.run("first row");
      insert.run(`${CANARY} the second row, long enough to leave a freeblock behind`);
      insert.run("third row");
      db.exec("UPDATE t SET v = 'x' WHERE id = 2");
    });
    expect(f.text).toContain(CANARY);
    expect(counts(f.bytes)).toEqual({
      clean: false,
      freelist: 0,
      freeblocks: 1,
      fragmented: 0,
      unallocated: 0,
    });
  });

  test("unused page space only: the last-written cell deleted leaves its bytes past the moved content area", () => {
    const f = crafted((db) => {
      db.exec("PRAGMA secure_delete = OFF");
      const insert = db.prepare("INSERT INTO t (v) VALUES (?)");
      insert.run("first row");
      insert.run(`${CANARY} the last row written, nearest the cell pointers`);
      db.exec("DELETE FROM t WHERE id = 2");
    });
    expect(f.text).toContain(CANARY);
    expect(counts(f.bytes)).toEqual({
      clean: false,
      freelist: 0,
      freeblocks: 0,
      fragmented: 0,
      unallocated: 1,
    });
  });

  test("clean: the same shapes after secure_delete, VACUUM and no write-ahead log", () => {
    const f = crafted((db) => {
      const insert = db.prepare("INSERT INTO t (v) VALUES (?)");
      insert.run(`${CANARY} kept`);
      db.exec("DELETE FROM t");
      db.exec("VACUUM");
    });
    expect(f.text).not.toContain(CANARY);
    expect(counts(f.bytes)).toEqual({
      clean: true,
      freelist: 0,
      freeblocks: 0,
      fragmented: 0,
      unallocated: 0,
    });
  });

  // Card TW11's finding: a schema table that spans leaves (every migration
  // applied, plus a table of its own) keeps stale cell pointers in a leaf's
  // unallocated space after VACUUM, which secure_delete does not zero. They
  // are offsets into DDL, never a row's content, so the schema b-tree's pages
  // are not read for unallocated bytes; a row's page still is.
  test("a multi-page schema reclaimed scans clean, and a row's freed bytes in it are still found", () => {
    const tables = (db: DatabaseSync) => {
      for (let i = 0; i < 40; i++)
        db.exec(
          `CREATE TABLE s${i} (id TEXT PRIMARY KEY, person TEXT NOT NULL, target TEXT NOT NULL, item_id TEXT, facet TEXT, level TEXT NOT NULL)`,
        );
    };
    const reclaimed = crafted((db) => {
      tables(db);
      db.exec("VACUUM");
    });
    // Counted apart and reported, never as slack.
    expect(sqliteSlack(reclaimed.bytes).schema_unallocated_pages).toBeGreaterThan(0);
    expect(counts(reclaimed.bytes)).toEqual({
      clean: true,
      freelist: 0,
      freeblocks: 0,
      fragmented: 0,
      unallocated: 0,
    });
    const freed = crafted((db) => {
      tables(db);
      db.exec("VACUUM");
      db.exec("PRAGMA secure_delete = OFF");
      const insert = db.prepare("INSERT INTO t (v) VALUES (?)");
      insert.run("first row");
      insert.run(`${CANARY} the last row written, nearest the cell pointers`);
      db.exec("DELETE FROM t WHERE id = 2");
    });
    expect(freed.text).toContain(CANARY);
    expect(counts(freed.bytes)).toMatchObject({ clean: false, unallocated: 1 });
  });

  // Card TW11's review, F4: a schema page is excused only for stale cell
  // pointers and runs of the live schema's own bytes. The reviewer's probe:
  // a table's rows freed without secure_delete, the table dropped, then
  // enough views to reuse its pages for the schema: the canary sits in a
  // schema leaf's unallocated space and must be reported dirty.
  test("a dropped table's row in a schema page's unallocated space is dirty, not excused", () => {
    const path = join(mkdtempSync(join(tmpdir(), "engram-slack-")), "c.sqlite");
    const db = new DatabaseSync(path);
    db.exec("PRAGMA page_size = 1024");
    db.exec("PRAGMA journal_mode = DELETE");
    db.exec("PRAGMA secure_delete = ON");
    db.exec("VACUUM");
    db.exec("PRAGMA secure_delete = OFF");
    db.exec("CREATE TABLE c (v TEXT)");
    const ins = db.prepare("INSERT INTO c (v) VALUES (?)");
    for (let i = 0; i < 6; i++) ins.run(`${CANARY}-${i} ${"y".repeat(640)} ${CANARY}-${i}-end`);
    db.exec("PRAGMA secure_delete = FAST");
    db.exec("DROP TABLE c");
    db.exec("PRAGMA secure_delete = OFF");
    for (let i = 0; i < 50; i++)
      db.exec(`CREATE VIEW v${i} AS SELECT '${"d".repeat(60)}' AS a, ${i} AS b`);
    db.close();
    const bytes = new Uint8Array(readFileSync(path));
    expect(Buffer.from(bytes).toString("latin1")).toContain(CANARY);
    const s = sqliteSlack(bytes);
    expect(s.clean).toBe(false);
    expect(s.dirty_unallocated_pages).toBeGreaterThan(0);
  });

  test("a log with every migration, reclaimed, scans clean", () => {
    const path = join(mkdtempSync(join(tmpdir(), "engram-slack-")), "log.sqlite");
    const log = openSqlite(path);
    migrate(log);
    reclaimSqlite(log);
    log.close();
    const s = sqliteSlack(new Uint8Array(readFileSync(path)));
    expect(s.clean, JSON.stringify(s)).toBe(true);
    expect(s.schema_unallocated_pages).toBeGreaterThan(0);
  });
});
