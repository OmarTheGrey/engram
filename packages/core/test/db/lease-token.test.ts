// Card GV21's third review: a failover to a standby that had not received the
// lease's row, or a restore from before it, loses the row. The next server then
// takes an epoch the first one holds too, and with the epoch alone both passed
// the fence and wrote the one log in turn. Each taking has a random token of its
// own, fenced with the epoch. On both backends.
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { type Db, DbConnectionLostError } from "../../src/db/db.ts";
import { LeaseLostError, takeWriterLease, type WriterLease } from "../../src/db/lease.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { freshSchema, openInSchema, postgresUrl } from "./backends.ts";

const url = postgresUrl();
const AT = "2026-12-25T09:00:00Z";

const opened: Db[] = [];
const folders: string[] = [];
const leases: WriterLease[] = [];
afterEach(() => {
  // A lease's lock file stays open until the lease is let go.
  for (const l of leases.splice(0))
    try {
      l.release(AT);
    } catch {
      // lost, or its log closed
    }
  for (const db of opened.splice(0))
    try {
      db.close();
    } catch {
      // closed by the test
    }
  for (const f of folders.splice(0)) rmSync(f, { recursive: true, force: true });
});
const held = (l: WriterLease) => {
  leases.push(l);
  return l;
};
const keep = (db: Db) => {
  opened.push(db);
  return db;
};

interface World {
  open(): Db;
  take(db: Db, holder: string): WriterLease;
  /** Every session of the first server ends, as at a failover. */
  failover(): void;
}

const WORLDS: [string, boolean, () => World][] = [
  [
    "sqlite",
    false,
    () => {
      const folder = mkdtempSync(join(tmpdir(), "engram-lease-token-"));
      folders.push(folder);
      const file = join(folder, "log.db");
      return {
        open: () => keep(openSqlite(file)),
        // Two hosts, each with its own lock file: what a restored copy's server has.
        take: (db, holder) =>
          held(
            takeWriterLease(db, {
              holder,
              token: randomUUID(),
              at: AT,
              file: join(folder, holder.replaceAll(" ", "-")),
            }),
          ),
        failover: () => {},
      };
    },
  ],
  [
    "postgres",
    url === undefined,
    () => {
      const schema = freshSchema();
      const open = () => keep(openInSchema(url as string, schema, { reconnectMs: 30_000 }));
      const admin = open();
      return {
        open,
        take: (db, holder) =>
          held(takeWriterLease(db, { holder, token: randomUUID(), at: AT, connect: open })),
        failover: () => {
          const pids = admin
            .prepare(
              `SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND granted AND objsubid = 2
                 AND classid = CAST(hashtext('engram.lease') AS oid)
                 AND objid = CAST(hashtext('${schema}') AS oid)`,
            )
            .all()
            .map((r) => Number(r.pid));
          for (const p of pids) admin.prepare("SELECT pg_terminate_backend(?) AS ok").get(p);
          const left = admin.prepare("SELECT count(*) AS n FROM pg_stat_activity WHERE pid = ?");
          for (const p of pids) while (Number(left.get(p)?.n) > 0);
        },
      };
    },
  ],
];

describe.each(WORLDS)("two servers at one epoch, on %s", (_name, skip, world) => {
  test.skipIf(skip)(
    "the first, the second, and the first again: only the server that took the lease last writes",
    () => {
      const w = world();
      const direct = w.open();
      migrate(direct);
      direct.exec("CREATE TABLE seen (who TEXT)");
      const write = (l: WriterLease, who: string) => {
        // A connection the failover ended fails one call; the next is judged.
        for (let i = 0; ; i++)
          try {
            l.db.transaction(() => l.db.prepare("INSERT INTO seen VALUES (?)").run(who));
            return "committed";
          } catch (e) {
            if (e instanceof LeaseLostError) return "refused";
            if (!(e instanceof DbConnectionLostError) || i > 2) throw e;
          }
      };
      const first = w.take(w.open(), "engram serve pid 1");
      expect(write(first, "first")).toBe("committed");
      // The row is lost with the primary, and every session of the first server ends.
      direct.prepare("DELETE FROM writer_lease").run();
      w.failover();
      const second = w.take(w.open(), "engram serve pid 2");
      expect(second.epoch).toBe(first.epoch);
      expect([write(second, "second"), write(first, "first"), write(second, "second")]).toEqual([
        "committed",
        "refused",
        "committed",
      ]);
      // The store is not touched by it either, and it knows that it is over.
      expect(() => first.db.fence?.()).toThrow(LeaseLostError);
      expect([first.check(), second.check()]).toEqual(["lost", "held"]);
      // Letting go of what it no longer holds leaves the second's row as it is.
      first.release(AT);
      expect(direct.prepare("SELECT holder, released_at FROM writer_lease").get()).toEqual({
        holder: "engram serve pid 2",
        released_at: null,
      });
      expect(
        direct.prepare("SELECT who, count(*) AS n FROM seen GROUP BY who ORDER BY who").all(),
      ).toEqual([
        { who: "first", n: 1 },
        { who: "second", n: 2 },
      ]);
    },
    60_000,
  );

  test.skipIf(skip)(
    "a row that is lost and not taken again: the holder writes nothing until a server takes the lease",
    () => {
      const w = world();
      const direct = w.open();
      migrate(direct);
      const first = w.take(w.open(), "engram serve pid 1");
      direct.prepare("DELETE FROM writer_lease").run();
      expect(() => first.db.transaction(() => 1)).toThrow(LeaseLostError);
      expect(first.state).toBe("lost");
    },
    60_000,
  );
});
