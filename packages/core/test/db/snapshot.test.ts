// Card GV6 (ADR 0024's amendment of 2026-12-24): the read snapshot across two
// connections to one log, on node:sqlite (a file in WAL mode) and on embedded
// Postgres. A snapshot does not see a commit made after it began; it takes no
// write lock, so a writer on another connection commits while it is open; it
// refuses a write inside it. The single-handle rules are the contract's
// (contract.ts, "the read snapshot"). The durability modes are read back from
// the connection here too (durability.ts).

import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { Db } from "../../src/db/db.ts";
import { durabilityReport, SURVIVES } from "../../src/db/durability.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import {
  type Backend,
  forEachBackend,
  freshSchema,
  openInSchema,
  postgresUrl,
} from "./backends.ts";

const snap = <T>(db: Db, fn: () => T): T => {
  if (db.snapshot === undefined) throw new Error("this handle has no snapshot");
  return db.snapshot(fn);
};
const count = (db: Db) => Number(db.prepare("SELECT count(*) AS n FROM t").get()?.n);

forEachBackend((backend: Backend) => {
  test("a snapshot does not see a commit made after it began, and the next snapshot does", () => {
    const [reader, writer] = backend.pair();
    reader.exec("CREATE TABLE t (a INTEGER)");
    reader.prepare("INSERT INTO t VALUES (1)").run();
    const seen = snap(reader, () => {
      const before = count(reader);
      writer.transaction(() => writer.prepare("INSERT INTO t VALUES (2)").run());
      // The writer's commit is in the log, and not in this view.
      expect(count(writer)).toBe(2);
      return [before, count(reader), reader.prepare("SELECT a FROM t ORDER BY a").all()];
    });
    expect(seen).toEqual([1, 1, [{ a: 1 }]]);
    expect(snap(reader, () => count(reader))).toBe(2);
    expect(count(reader)).toBe(2);
  });

  test("a snapshot takes no write lock: a writer on another connection commits while it is open", () => {
    const [reader, writer] = backend.pair();
    reader.exec("CREATE TABLE t (a INTEGER)");
    snap(reader, () => {
      expect(count(reader)).toBe(0);
      // A transaction of the other connection takes the log's write lock
      // (BEGIN IMMEDIATE; the advisory lock) and commits at once.
      for (let i = 0; i < 3; i++)
        writer.transaction(() => writer.prepare("INSERT INTO t VALUES (?)").run(i));
      expect(count(reader)).toBe(0);
    });
    expect(count(writer)).toBe(3);
  });

  test("the snapshot's own handle writes and commits after it, and a writer's lock does not stop a snapshot opening", () => {
    const [reader, writer] = backend.pair();
    reader.exec("CREATE TABLE t (a INTEGER)");
    writer.transaction(() => {
      writer.prepare("INSERT INTO t VALUES (1)").run();
      // The writer holds the lock, uncommitted: a snapshot opens and sees
      // the log as committed before it.
      expect(snap(reader, () => count(reader))).toBe(0);
    });
    expect(() => snap(reader, () => reader.prepare("INSERT INTO t VALUES (9)").run())).toThrow();
    reader.transaction(() => reader.prepare("INSERT INTO t VALUES (2)").run());
    expect(snap(writer, () => count(writer))).toBe(2);
  });

  test("the durability mode is read back from the connection: full by default", () => {
    const [db] = backend.pair();
    const report = durabilityReport(db);
    expect(report.mode).toBe("full");
    expect(report.survives).toEqual(SURVIVES[db.dialect].full);
  });
});

test("what each mode survives is the table card GV6's research config states (research/configs/durability.json)", () => {
  const config = JSON.parse(
    readFileSync(new URL("../../../../research/configs/durability.json", import.meta.url), "utf8"),
  ) as { survives: unknown };
  expect(config.survives).toEqual(SURVIVES);
});

test("SQLite: --durability normal commits under synchronous NORMAL in WAL mode, and an in-memory log is stated as such", () => {
  const path = join(mkdtempSync(join(tmpdir(), "engram-gv6-")), "plane.sqlite");
  const normal = openSqlite(path, { durability: "normal" });
  try {
    expect(durabilityReport(normal)).toEqual({
      backend: "sqlite",
      mode: "normal",
      setting: "synchronous=NORMAL, journal_mode=WAL",
      survives: { application_crash: true, power_loss: false },
    });
  } finally {
    normal.close();
  }
  const full = openSqlite(path);
  try {
    expect(durabilityReport(full).setting).toBe("synchronous=FULL, journal_mode=WAL");
  } finally {
    full.close();
  }
  const memory = openSqlite(":memory:");
  try {
    expect(durabilityReport(memory).mode).toBe("memory");
  } finally {
    memory.close();
  }
});

test.skipIf(postgresUrl() === undefined)(
  "Postgres: --durability normal sends synchronous_commit off, and full keeps the server's on",
  () => {
    const url = postgresUrl() as string;
    const schema = freshSchema();
    const normal = openInSchema(url, schema, { durability: "normal" });
    const full = openInSchema(url, schema);
    try {
      expect(durabilityReport(normal)).toEqual({
        backend: "postgres",
        mode: "normal",
        setting: "synchronous_commit=off",
        survives: { application_crash: true, power_loss: false },
      });
      expect(durabilityReport(full).setting).toBe("synchronous_commit=on");
    } finally {
      normal.close();
      full.close();
    }
  },
);
