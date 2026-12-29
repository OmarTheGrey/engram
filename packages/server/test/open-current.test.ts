// Card GV59c: opening a log that is current migrates nothing, so it neither
// waits for the log's lock nor asks a Postgres server what the inspection has
// answered; a log with anything due is migrated as before.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MIGRATIONS, migrate, openPostgres, openSqlite, postgresWire } from "@engram/core";
import { afterAll, describe, expect, inject, it } from "vitest";
import type { PostgresTarget } from "../../core/test/db/global-setup.ts";
import { type DbTarget, dbTarget, openLog } from "../src/index.ts";

const dir = mkdtempSync(join(tmpdir(), "engram-open-current-"));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
const at = (db: string): DbTarget => dbTarget(db, { cwd: dir, home: dir, env: {} });

describe("opening a log that is current", () => {
  it("does not wait for another handle's write, on SQLite", () => {
    const target = at("a.db");
    const made = openLog(target);
    expect(made.applied).toEqual(MIGRATIONS.map((m) => m.id));
    made.db.close();
    const writer = openSqlite(join(dir, "a.db"));
    writer.exec("BEGIN IMMEDIATE");
    try {
      const { db, applied } = openLog(target);
      expect(applied).toEqual([]);
      db.close();
    } finally {
      writer.exec("ROLLBACK");
      writer.close();
    }
  });

  it("applies what is due to a log a migration behind", () => {
    const last = MIGRATIONS.at(-1)?.id as number;
    const older = openSqlite(join(dir, "b.db"));
    migrate(
      older,
      MIGRATIONS.filter((m) => m.id !== last),
    );
    older.close();
    const { db, applied } = openLog(at("b.db"));
    expect(applied).toEqual([last]);
    db.close();
  });

  const target = inject("engramPostgres") as PostgresTarget;
  it.skipIf(!("url" in target))("asks Postgres four times, not seven", () => {
    if (!("url" in target)) return;
    const name = `engram_open_current_${process.pid}`;
    const admin = openPostgres(target.url);
    admin.exec(`CREATE DATABASE ${name}`);
    admin.close();
    const url = new URL(target.url);
    url.pathname = `/${name}`;
    const made = openLog(at(url.href));
    expect(made.applied).toEqual(MIGRATIONS.map((m) => m.id));
    made.db.close();
    const { db, applied } = openLog(at(url.href));
    expect(applied).toEqual([]);
    expect(postgresWire(db)?.roundTrips).toBeLessThanOrEqual(4);
    db.close();
  });
});
