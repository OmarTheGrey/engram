// The second review of card GV21: a server whose database restarted reconnected
// and went on writing, but its writer lease's lock had gone with its session
// for the rest of its life: doctor said the lease was free, and a second server
// was let in and deposed the healthy one. The holder takes its lock back, under
// the same epoch, after any reconnection of its log's handle and at each check
// the served process makes; it is lost only when another server took the lease
// in between. On embedded Postgres, whose sessions are ended as a restart ends
// them; a lease on a SQLite file ends with its process alone.
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type { Db } from "../../src/db/db.ts";
import {
  LeaseHeldError,
  LeaseLostError,
  leaseHeld,
  leaseRow,
  takeWriterLease,
} from "../../src/db/lease.ts";
import { migrate } from "../../src/db/migrate.ts";
import { postgresWire } from "../../src/db/postgres.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { appendEvent, lastSeq } from "../../src/events.ts";
import { freshSchema, openInSchema, postgresUrl } from "./backends.ts";

const url = postgresUrl();
const T1 = "2026-12-25T09:00:00Z";
const T2 = "2026-12-25T09:05:00Z";

const opened: Db[] = [];
afterEach(() => {
  for (const db of opened.splice(0))
    try {
      db.close();
    } catch {
      // closed by the test
    }
});
const keep = (db: Db): Db => {
  opened.push(db);
  return db;
};

/** A read event with id number `n`. */
const read = (n: number) => ({
  id: `01960000-0000-7000-8000-${String(n).padStart(12, "0")}`,
  ts: T1,
  op: "read" as const,
  item_id: null,
  actor: "person:a",
  scope_from: null,
  scope_to: null,
  decision: "allow" as const,
  reason: "gv21",
  policy_id: "gv21/read",
  item_ids: [],
  schema_version: 1 as const,
});

const LOCK = `locktype = 'advisory' AND granted AND objsubid = 2
  AND classid = CAST(hashtext('engram.lease') AS oid)
  AND objid = CAST(hashtext(coalesce(current_schema(), '')) AS oid)`;

/** One log on the server: a first server on it, and what ends its sessions. */
function served() {
  const schema = freshSchema();
  const open = () => keep(openInSchema(url as string, schema));
  const raw = open();
  migrate(raw);
  const admin = open();
  const serve = (db: Db, holder: string, at = T1) =>
    takeWriterLease(db, { token: randomUUID(), holder, at, connect: open });
  const a = serve(raw, "engram serve pid 101");
  const pid = (db: Db) => Number(db.prepare("SELECT pg_backend_pid() AS pid").get()?.pid);
  const holderPid = () =>
    Number(admin.prepare(`SELECT pid FROM pg_locks WHERE ${LOCK}`).get()?.pid ?? 0);
  /** Ends the sessions, and waits until the server has let their locks go. */
  const end = (...pids: number[]) => {
    for (const p of pids) admin.prepare("SELECT pg_terminate_backend(?) AS ok").get(p);
    const left = admin.prepare("SELECT count(*) AS n FROM pg_stat_activity WHERE pid = ?");
    for (const p of pids) for (let i = 0; i < 2000 && Number(left.get(p)?.n) > 0; i++);
  };
  return { open, raw, admin, a, serve, pid, holderPid, end };
}

/** Appends until one lands: the call in flight at the loss fails, the next connects again. */
function appendSoon(db: Db, n: number): void {
  try {
    appendEvent(db, read(n));
  } catch {
    appendEvent(db, read(n));
  }
}

describe.skipIf(url === undefined)("the writer lease after a lost session, on Postgres", () => {
  test("every session ended, as by a restart: the next call is answered, the lease is held again under its epoch, and a second server is still refused", () => {
    const { open, raw, admin, a, serve, pid, holderPid, end } = served();
    appendEvent(a.db, read(1));
    end(pid(raw), holderPid());
    expect(leaseHeld(admin)).toBe(false);
    appendSoon(a.db, 2);
    expect(leaseHeld(admin)).toBe(true);
    expect(a.check()).toBe("held");
    expect(leaseRow(admin)).toMatchObject({ epoch: 1, holder: "engram serve pid 101" });
    expect(() => serve(open(), "engram serve pid 202", T2)).toThrow(LeaseHeldError);
    // The session that holds it again asks its peer for keepalives too.
    appendEvent(a.db, read(3));
    expect(lastSeq(admin)).toBe(2);
    a.release(T2);
    expect(leaseHeld(admin)).toBe(false);
  });

  test("a loss the handle heard of between two calls is taken back too, though no call failed", () => {
    const { raw, admin, a, pid, holderPid, end } = served();
    appendEvent(a.db, read(1));
    end(pid(raw), holderPid());
    // Long enough for both workers to hear of it while no call is in flight.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    appendEvent(a.db, read(2));
    expect(leaseHeld(admin)).toBe(true);
    a.release(T2);
  });

  test("the lease's own session ended alone: the next check takes it back, with its keepalives", () => {
    const { open, admin, a, serve, holderPid, end } = served();
    const first = holderPid();
    end(first);
    // The log's own connection is whole, so its calls say nothing of it.
    appendEvent(a.db, read(1));
    expect(leaseHeld(admin)).toBe(false);
    expect(a.check()).toBe("held");
    expect(leaseHeld(admin)).toBe(true);
    expect(holderPid()).not.toBe(first);
    expect(() => serve(open(), "engram serve pid 202", T2)).toThrow(LeaseHeldError);
    appendEvent(a.db, read(2));
    a.release(T2);
  });

  test("another server got in first: the lease is lost, said once and for good, and nothing more commits", () => {
    const { open, admin, a, serve, holderPid, end } = served();
    appendEvent(a.db, read(1));
    end(holderPid());
    const b = serve(open(), "engram serve pid 202", T2);
    expect(b.epoch).toBe(2);
    expect(a.check()).toBe("lost");
    expect(() => appendEvent(a.db, read(2))).toThrow(LeaseLostError);
    // The new holder stops: the lock is free, and the deposed server takes nothing back.
    b.release(T2);
    expect(a.check()).toBe("lost");
    expect(leaseHeld(admin)).toBe(false);
    expect(() => appendEvent(a.db, read(3))).toThrow(LeaseLostError);
    a.release(T2);
    expect(leaseRow(admin)).toMatchObject({ epoch: 2, released_at: T2 });
    expect(lastSeq(admin)).toBe(0);
  });

  test("a holder that finds the row moved on when it takes the lock back lets the lock go", () => {
    const { open, admin, a, serve, holderPid, end } = served();
    end(holderPid());
    const b = serve(open(), "engram serve pid 202", T2);
    b.release(T2);
    // The lock is free and the epoch is not its own: lost, and the lock left for the next.
    expect(a.check()).toBe("lost");
    expect(leaseHeld(admin)).toBe(false);
    const c = serve(open(), "engram serve pid 303", T2);
    expect(c.epoch).toBe(3);
    c.release(T2);
  });

  test("a lock taken back is held only once the row has been read: a look cut short in between is taken up again", () => {
    const schema = freshSchema();
    const open = () => keep(openInSchema(url as string, schema));
    const log = open();
    migrate(log);
    let trip = false;
    const a = takeWriterLease(log, {
      token: randomUUID(),
      holder: "engram serve pid 101",
      at: T1,
      connect: () => {
        const own = open();
        return {
          ...own,
          prepare(sql) {
            if (trip && sql.includes("tcp_keepalives_idle")) {
              trip = false;
              throw new Error("the look is cut short here");
            }
            return own.prepare(sql);
          },
        };
      },
    });
    log.prepare(`SELECT pg_terminate_backend(pid) AS ok FROM pg_locks WHERE ${LOCK}`).get();
    for (let i = 0; i < 2000 && leaseHeld(log); i++);
    const b = takeWriterLease(open(), {
      token: randomUUID(),
      holder: "engram serve pid 202",
      at: T2,
      connect: open,
    });
    b.release(T2);
    trip = true;
    expect(a.check()).toBe("interrupted");
    expect(a.check()).toBe("lost");
    expect(leaseHeld(log)).toBe(false);
  });

  test("a lock its own old session still holds (a cut the server has not noticed) is not a loss: taken back once that session ends", () => {
    const { open, admin, a, holderPid, end } = served();
    end(holderPid());
    // The old session, as the server still sees it: the lock held, the row unmoved.
    const ghost = open();
    ghost
      .prepare(
        "SELECT CAST(pg_try_advisory_lock(hashtext('engram.lease'), hashtext(coalesce(current_schema(), ''))) AS INTEGER) AS ok",
      )
      .get();
    expect(a.check()).toBe("interrupted");
    // It writes on under its epoch, which nobody has passed.
    appendEvent(a.db, read(1));
    ghost.close();
    for (let i = 0; i < 2000 && leaseHeld(admin); i++);
    expect(a.check()).toBe("held");
    a.release(T2);
  });

  test("a check made while the lease is whole is one exchange and no second hold of the lock, and a call asks the lease nothing", () => {
    const schema = freshSchema();
    const log = keep(openInSchema(url as string, schema));
    migrate(log);
    let own: Db | undefined;
    const lease = takeWriterLease(log, {
      token: randomUUID(),
      holder: "engram serve pid 101",
      at: T1,
      connect: () => {
        own = keep(openInSchema(url as string, schema));
        return own;
      },
    });
    const trips = () => postgresWire(own as Db)?.roundTrips ?? 0;
    const before = trips();
    for (let i = 0; i < 3; i++) appendEvent(lease.db, read(i));
    expect(trips()).toBe(before);
    for (let i = 0; i < 3; i++) expect(lease.check()).toBe("held");
    expect(trips()).toBe(before + 3);
    // One hold: one unlock frees it.
    own
      ?.prepare(
        "SELECT pg_advisory_unlock(hashtext('engram.lease'), hashtext(coalesce(current_schema(), ''))) AS ok",
      )
      .get();
    expect(leaseHeld(log)).toBe(false);
    lease.release(T2);
  });
});

test("on a SQLite file the lease is its process's, so a check says held until its row is passed", () => {
  const file = join(mkdtempSync(join(tmpdir(), "engram-gv21-")), "log.sqlite");
  const db = keep(openSqlite(file));
  migrate(db);
  const a = takeWriterLease(db, {
    token: randomUUID(),
    holder: "engram serve pid 101",
    at: T1,
    file,
  });
  expect(a.check()).toBe("held");
  // Its lock file taken from under it, another server took the lease.
  db.prepare("UPDATE writer_lease SET epoch = 2, holder = 'engram serve pid 202'").run();
  expect(a.check()).toBe("lost");
  expect(() => appendEvent(a.db, read(1))).toThrow(LeaseLostError);
  a.release(T2);
});

// A write with RETURNING is read with `get` or `all`; outside a transaction it
// escaped the fence a `run` had.
test("a deposed server's bare write is refused however its rows are read", () => {
  const db = keep(openSqlite(":memory:"));
  migrate(db);
  const a = takeWriterLease(db, { token: randomUUID(), holder: "engram serve pid 101", at: T1 });
  const insert = (s: string) =>
    a.db.prepare(
      `INSERT INTO governance_heads (kind, subject, digest, state, seq) VALUES ('policy', '${s}', 'd', '{}', 1) RETURNING subject`,
    );
  expect(insert("one").get()).toEqual({ subject: "one" });
  expect(insert("two").all()).toEqual([{ subject: "two" }]);
  takeWriterLease(db, { token: randomUUID(), holder: "engram serve pid 202", at: T2 });
  expect(() => insert("three").get()).toThrow(LeaseLostError);
  expect(() => insert("four").all()).toThrow(LeaseLostError);
  expect(db.prepare("SELECT count(*) AS n FROM governance_heads").get()).toEqual({ n: 2 });
});
