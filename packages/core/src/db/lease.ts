// The writer lease of a served log (card GV21; ADR 0072 decision 14, ADR 0073
// decision 12, ADR 0024's amendment of 2026-12-25). A served log has one
// writer: the server process that holds its lease, taken when the server
// opens the log (engram serve, engram mcp --http). A second server on the
// same log is refused with its reason; local handles of one machine that
// share a log without a server take no lease and keep the cross-handle lock
// of card E2.6 (ADR 0007's amendment), and research handles take none.
//
// Two parts:
//
// - The exclusion, which ends with the holder's session and never by a timer
//   alone: on Postgres a session-level advisory lock, held on a connection of
//   its own (a direct one, never through a pooler, which would hand the lock
//   to another client), for as long as the server runs; on a SQLite file an
//   exclusive lock on a lock file beside the log (`<log>.lease`, a SQLite
//   database in exclusive locking mode), which the operating system releases
//   when the process ends. An in-memory SQLite log, which no other process
//   can open, needs none.
// - The fencing epoch, one row of `writer_lease` (migration 22): taking the
//   lease raises it by one and records who holds it and the random token it
//   took it with. Every transaction of the holder's handle checks, under the
//   log's lock and before anything of its body runs, that the row still holds
//   its epoch and its token (a failover or a restore that lost the row gives
//   the next server an epoch the first one holds too), so a holder whose lock was
//   lost (its lease connection cut, a process paused while another took over)
//   commits nothing once a new holder has taken the lease: it is refused with
//   LeaseLostError. On Postgres the check is the function engram_fence, sent
//   with the transaction's begin (Db.prefetch), so it costs no round trip; on
//   SQLite one read of the row. A write outside any transaction is made in one,
//   so it is checked too. The store is changed before the commit, so the plane
//   asks the same of the handle (Db.fence) before each change to it.
//
// The lock goes with its session, and a database that restarts, a failover or
// an idle connection cut ends that session under a server that is well (card
// GV21's second review: nothing took the lock back, so a second server was let
// in for the rest of the first one's life). The holder takes it back under the
// same epoch (WriterLease.check): after any reconnection of its log's handle
// (Db.session), and whenever the served process asks, which it does on a timer
// (packages/server/src/workspace.ts), since the lease's own connection can be
// cut alone. It is lost only when the row has moved past its epoch: another
// server got in before the lock was taken back. A lock another session holds
// while the row is still this holder's is not a loss: it is the holder's own
// old session, which the server has yet to see end, or a server that is taking
// the lease at this moment and has yet to raise the epoch; the next check says.
//
// The lease is operational: taking and releasing it appends no event (no
// policy decided anything), and `engram doctor` reports it.
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  type Db,
  DbConnectionLostError,
  forwardPrefetch,
  forwardSnapshot,
  type Param,
  type Statement,
} from "./db.ts";

/** The SQLSTATE engram_fence raises when the row has moved past the holder's epoch. */
export const LEASE_FENCE_SQLSTATE = "EL001";

/** The lease's row as stored. */
export interface LeaseRow {
  epoch: number;
  holder: string | null;
  taken_at: string | null;
  released_at: string | null;
}

/** A second server asked for the lease while another holds it. */
export class LeaseHeldError extends Error {
  override readonly name = "LeaseHeldError";
  readonly row: LeaseRow | undefined;
  constructor(message: string, row: LeaseRow | undefined) {
    super(message);
    this.row = row;
  }
}

/** A holder whose epoch is behind the row's: another server took the lease; nothing was committed. */
export class LeaseLostError extends Error {
  override readonly name = "LeaseLostError";
  /** The events the call that met this loss had recorded before it (landed.ts): they stand. */
  recorded: readonly string[] = [];
  /** What the call says of its own acts that stand, in the plane's words (an offboarding without its report, card GV69). */
  stands?: string;
}

/** How the lease is taken. */
export interface LeaseOptions {
  /** Who takes it, as `engram doctor` shows it: a surface and its process, never a person. */
  holder: string;
  /**
   * This taking's own random value (injected; core draws no randomness), fenced
   * with the epoch: after a failover or a restore that lost the lease's row two
   * servers can hold one epoch, and never one token.
   */
  token: string;
  /** When it is taken (injected; core reads no clock). */
  at: string;
  /**
   * Postgres: opens a new direct connection to the same log (its url and
   * schema), which holds the lease's advisory lock for the lease's life.
   */
  connect?: () => Db;
  /** SQLite: the log's file; the lock file is `<file>.lease`. Absent for an in-memory log. */
  file?: string;
}

/**
 * What a check of a lease found: `held`, its lock is this server's (taken back
 * now, if its session had gone); `interrupted`, its lock could not be taken
 * back yet, and nobody has passed its epoch, so it writes on and the next
 * check tries again; `lost`, another server took the lease: for good.
 */
export type LeaseState = "held" | "interrupted" | "lost";

/** A lease held. */
export interface WriterLease {
  readonly epoch: number;
  readonly holder: string;
  /** The holder's handle: `db` with every outermost transaction fenced by `epoch`. */
  readonly db: Db;
  /** What the last check, or the last fenced call, found. */
  readonly state: LeaseState;
  /**
   * Asks whether the lease is still held, and takes its lock back when its
   * session has gone. One exchange on the lease's own connection while it is
   * whole; never throws (a database that cannot be reached is `interrupted`).
   */
  check(): LeaseState;
  /** Lets the lease go (the lock, and the row's released_at); the fenced handle stays as it is. */
  release(at: string): void;
}

/**
 * The lease's row (epoch 0 and no holder before any lease was taken), or
 * undefined when the log has no lease table (before migration 22).
 */
export function leaseRow(db: Pick<Db, "prepare" | "dialect">): LeaseRow | undefined {
  try {
    const r = db
      .prepare("SELECT epoch, holder, taken_at, released_at FROM writer_lease WHERE k = 0")
      .get();
    if (r === undefined) return { epoch: 0, holder: null, taken_at: null, released_at: null };
    const text = (v: unknown) => (v === null || v === undefined ? null : String(v));
    return {
      epoch: Number(r.epoch),
      holder: text(r.holder),
      taken_at: text(r.taken_at),
      released_at: text(r.released_at),
    };
  } catch (e) {
    // No such table: before migration 22. Anything else (a lost connection, a
    // damaged file) is the caller's to see, never "no lease table".
    const code = (e as { code?: unknown } | null)?.code;
    if (code === "42P01" || /no such table: (main\.)?writer_lease/.test((e as Error).message))
      return undefined;
    throw e;
  }
}

/** The epoch and the token of the row: whose the lease is now; undefined when there is no row. */
function ownerRow(db: Pick<Db, "prepare">): { epoch: number; token: string } | undefined {
  const r = db.prepare("SELECT epoch, token FROM writer_lease WHERE k = 0").get();
  return r === undefined ? undefined : { epoch: Number(r.epoch), token: String(r.token) };
}

/** The advisory lock's key on Postgres: the lease of this log (its schema), apart from the log's write lock. */
const LOCK_KEY = "hashtext('engram.lease'), hashtext(coalesce(current_schema(), ''))";

/** The lease's lock in pg_locks, whichever session holds it. */
const LOCK_ROW = `locktype = 'advisory' AND granted
  AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
  AND classid = CAST(hashtext('engram.lease') AS oid)
  AND objid = CAST(hashtext(coalesce(current_schema(), '')) AS oid) AND objsubid = 2`;

/** Takes the lock if this session has it not: 2, it had it; 1, taken now; 0, another session has it. */
const HOLD_SQL = `SELECT CASE
  WHEN EXISTS (SELECT 1 FROM pg_locks WHERE ${LOCK_ROW} AND pid = pg_backend_pid()) THEN 2
  ELSE CAST(pg_try_advisory_lock(${LOCK_KEY}) AS INTEGER) END AS ok`;

/** The lease session's TCP keepalive, as the server sends it: asked after 30 idle seconds, every 10, three times. */
const KEEPALIVE_SQL = `SELECT set_config('tcp_keepalives_idle', '30', false) AS idle,
  set_config('tcp_keepalives_interval', '10', false) AS interval,
  set_config('tcp_keepalives_count', '3', false) AS count`;

/** Why a holder is refused, from the row. */
function heldBy(row: LeaseRow | undefined): string {
  if (row?.holder === null || row?.holder === undefined)
    return "another server holds this log's writer lease";
  return `another server holds this log's writer lease: ${row.holder}, epoch ${row.epoch}, since ${row.taken_at ?? "an unknown time"}`;
}

/**
 * Whether the lease is held by a live session now, read without taking it
 * and creating nothing: on Postgres the advisory lock in pg_locks, on a SQLite
 * file whether its lock file is locked (a read of it, opened read only, that
 * the holder's exclusive lock refuses; no lock file, never held). Undefined
 * when it cannot tell (an in-memory log).
 */
export function leaseHeld(db: Pick<Db, "dialect" | "prepare">, file?: string): boolean | undefined {
  if (db.dialect === "postgres") {
    const r = db.prepare(`SELECT count(*) AS n FROM pg_locks WHERE ${LOCK_ROW}`).get();
    return Number(r?.n ?? 0) > 0;
  }
  if (file === undefined) return undefined;
  const path = `${file}.lease`;
  if (!existsSync(path)) return false;
  const probe = new DatabaseSync(path, { readOnly: true });
  try {
    probe.exec("PRAGMA busy_timeout = 0");
    probe.prepare("SELECT count(*) AS n FROM sqlite_master").get();
    return false;
  } catch (e) {
    if (busy(e)) return true;
    throw e;
  } finally {
    probe.close();
  }
}

/** SQLITE_BUSY or SQLITE_LOCKED, by their primary codes. */
function busy(e: unknown): boolean {
  const code = (e as { errcode?: unknown } | null)?.errcode;
  return typeof code === "number" && ((code & 0xff) === 5 || (code & 0xff) === 6);
}

/** What `engram doctor` says of a log's lease (card GV21): read by SELECT queries only, creating nothing. */
export interface LeaseReport {
  /** The backend and its version: `PostgreSQL 17.2`, `SQLite 3.50.4`. */
  backend: string;
  /** The lease's row; undefined before migration 22. */
  row: LeaseRow | undefined;
  /** Whether a live server holds it now; undefined when that cannot be told (an in-memory log). */
  held: boolean | undefined;
}

/** The lease of the log `db` reads, its epoch and holder, and the backend's version (card GV21). */
export function leaseReport(db: Pick<Db, "dialect" | "prepare">, file?: string): LeaseReport {
  const version =
    db.dialect === "postgres"
      ? `PostgreSQL ${String(db.prepare("SHOW server_version").get()?.server_version ?? "unknown")}`
      : `SQLite ${String(db.prepare("SELECT sqlite_version() AS v").get()?.v ?? "unknown")}`;
  const row = leaseRow(db);
  return { backend: version, row, held: row === undefined ? undefined : leaseHeld(db, file) };
}

/**
 * What holds each lease taken and not let go: the lock's own connection. A
 * SQLite connection no variable names is closed when it is collected, and its
 * lock with it, so a lease would end whenever the collector ran; held here, it
 * ends when it is let go or the process does.
 */
const holding = new Set<object>();

/** The lock file held in exclusive locking mode, or undefined when another connection holds it. */
function tryLockFile(path: string): DatabaseSync | undefined {
  const conn = new DatabaseSync(path);
  try {
    // A moment's wait, so a doctor's read of the lock file at the same time
    // never refuses a server that is starting.
    conn.exec("PRAGMA busy_timeout = 200");
    conn.exec("PRAGMA locking_mode = EXCLUSIVE");
    // The first write takes the exclusive lock, which exclusive locking mode
    // keeps until the connection closes (or the process ends).
    conn.exec("BEGIN EXCLUSIVE");
    conn.exec("CREATE TABLE IF NOT EXISTS lease (k INTEGER PRIMARY KEY)");
    conn.exec("COMMIT");
    return conn;
  } catch (e) {
    try {
      conn.close();
    } catch {
      // closing a connection that took nothing
    }
    if (busy(e)) return undefined;
    throw e;
  }
}

/**
 * Takes the writer lease of `db`'s log (migrated to 22 or later), or throws
 * LeaseHeldError naming the holder. Returns the lease, whose `db` is the
 * fenced handle the server writes through.
 */
export function takeWriterLease(db: Db, options: LeaseOptions): WriterLease {
  if (leaseRow(db) === undefined)
    throw new Error("the log has no writer lease table: migrate it first (migration 22)");
  // The exclusion first.
  let lock: { close(): void } | undefined;
  let own: Db | undefined;
  let free: () => void;
  if (db.dialect === "postgres") {
    if (options.connect === undefined)
      throw new Error("a Postgres lease needs a connection of its own (LeaseOptions.connect)");
    const conn = options.connect();
    let taken = false;
    try {
      // The server lets the lock go when this session ends, and a host that
      // fails or a network that goes silent ends no session until the server
      // asks: about a minute here, not the operating system's two hours.
      conn.prepare(KEEPALIVE_SQL).get();
      taken = Number(conn.prepare(HOLD_SQL).get()?.ok) > 0;
    } catch (e) {
      conn.close();
      throw e;
    }
    if (!taken) {
      conn.close();
      throw new LeaseHeldError(heldBy(leaseRow(db)), leaseRow(db));
    }
    lock = conn;
    own = conn;
    free = () => {
      try {
        conn.prepare(`SELECT pg_advisory_unlock(${LOCK_KEY}) AS ok`).get();
      } finally {
        conn.close();
      }
    };
  } else if (options.file !== undefined) {
    const file = tryLockFile(`${options.file}.lease`);
    if (file === undefined) throw new LeaseHeldError(heldBy(leaseRow(db)), leaseRow(db));
    lock = file;
    free = () => file.close();
  } else {
    free = () => {};
  }
  // Then the epoch, under the log's lock.
  let epoch: number;
  try {
    epoch = db.transaction(() => {
      const before = leaseRow(db);
      const next = (before?.epoch ?? 0) + 1;
      db.prepare(
        `INSERT INTO writer_lease (k, epoch, token, holder, taken_at, released_at) VALUES (0, ?, ?, ?, ?, NULL)
         ON CONFLICT (k) DO UPDATE SET epoch = excluded.epoch, token = excluded.token, holder = excluded.holder,
           taken_at = excluded.taken_at, released_at = NULL`,
      ).run(next, options.token, options.holder, options.at);
      return next;
    });
  } catch (e) {
    free();
    throw e;
  }
  if (lock !== undefined) holding.add(lock);
  let released = false;
  let state: LeaseState = "held";
  /** Another server took the lease: for good. The lock, if this server got it back meanwhile, is let go. */
  const lose = () => {
    if (state === "lost" || released) return;
    state = "lost";
    if (lock !== undefined) holding.delete(lock);
    try {
      free();
    } catch {
      // the session that held it has gone, and the lock with it
    }
  };
  const mine: Fence = { epoch, token: options.token };
  const passed = (handle: Pick<Db, "prepare">) => !holds(ownerRow(handle), mine);
  // Whether the lock has been held without a break since the row was last read
  // at this epoch: nobody can have been let in, so the lock alone answers.
  let unbroken = true;
  /** One look, and the lock taken back when its session has gone. */
  const look = (): LeaseState => {
    if (own === undefined) return passed(db) ? "lost" : "held";
    const got = Number(own.prepare(HOLD_SQL).get()?.ok);
    if (got === 2 && unbroken) return "held";
    unbroken = false;
    // A new session: its keepalives, then whether anybody was let in meanwhile.
    if (got > 0) own.prepare(KEEPALIVE_SQL).get();
    if (passed(own)) return "lost";
    unbroken = got > 0;
    return unbroken ? "held" : "interrupted";
  };
  const check = (): LeaseState => {
    if (state === "lost" || released) return state;
    let found: LeaseState = "interrupted";
    // The first look may be the one that hears of the loss; the second connects again.
    for (let i = 0; i < 2; i++) {
      try {
        found = look();
        break;
      } catch (e) {
        if (!(e instanceof DbConnectionLostError)) break;
      }
    }
    if (found === "lost") lose();
    else state = found;
    return state;
  };
  return {
    epoch,
    holder: options.holder,
    db: fenced(db, mine, { passed: lose, reconnected: () => void check() }),
    get state() {
      return state;
    },
    check,
    release(at: string) {
      if (released) return;
      released = true;
      // Another server's by now: neither its row nor its lock is this one's to let go.
      if (state === "lost") return;
      try {
        db.transaction(() => {
          db.prepare(
            "UPDATE writer_lease SET released_at = ? WHERE k = 0 AND epoch = ? AND token = ?",
          ).run(at, epoch, options.token);
        });
      } finally {
        if (lock !== undefined) holding.delete(lock);
        free();
      }
    },
  };
}

/** What a holder's writes are fenced by: its epoch, and the token it took the lease with. */
export interface Fence {
  epoch: number;
  token: string;
}

const holds = (row: Fence | undefined, own: Fence) =>
  row !== undefined && row.epoch === own.epoch && row.token === own.token;

/** Card GV21: the Postgres fence, its parameters typed so the function is found. */
export const FENCE_SQL = "SELECT engram_fence(CAST(? AS BIGINT), CAST(? AS TEXT)) AS ok";

/** The check SQLite runs first in every fenced transaction. */
function checkFence(db: Db, own: Fence): void {
  const row = ownerRow(db);
  if (!holds(row, own))
    throw new LeaseLostError(
      `the writer lease moved past epoch ${own.epoch} to ${row?.epoch ?? "none"}: another server holds this log, and this one commits nothing`,
    );
}

/** The refusal of a Postgres fence, or `e` as it is. */
function refusalOf(e: unknown, epoch: number): unknown {
  if ((e as { code?: unknown } | null)?.code !== LEASE_FENCE_SQLSTATE) return e;
  return new LeaseLostError(
    `the writer lease moved past epoch ${epoch}: another server holds this log, and this one commits nothing (${(e as Error).message})`,
  );
}

/** What a fenced handle tells its lease of. */
export interface FenceWatch {
  /** The fence refused: the row has moved past the epoch. */
  passed(): void;
  /** The handle's session is a new one since the last transaction: the lease's may have gone too. */
  reconnected(): void;
}

/** A statement that changes a row of the log. */
const WRITES = /^\s*(?:INSERT|UPDATE|DELETE)\b/i;

/**
 * `db` with every outermost transaction fenced by `own`: on Postgres the
 * fence is sent with the begin and fails it with SQLSTATE EL001, which is
 * thrown as LeaseLostError; on SQLite the row is read first in the body. A
 * write outside a transaction (`run`, or `get` and `all` of one with
 * RETURNING) is made in one of its own, so it is fenced too. `watch` is told
 * when the fence refuses, and when a transaction ran on a new session.
 */
export function fenced(db: Db, own: Fence, watch?: FenceWatch): Db {
  let depth = 0;
  let session = db.session?.();
  const refused = (e: unknown): unknown => {
    const r = refusalOf(e, own.epoch);
    if (r instanceof LeaseLostError) watch?.passed();
    return r;
  };
  const handle: Db = {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    prepare(sql): Statement {
      const s = db.prepare(sql);
      if (!WRITES.test(sql)) return s;
      const alone = <T>(fn: () => T): T => (depth > 0 ? fn() : handle.transaction(fn));
      return {
        run: (...p: Param[]) =>
          depth > 0 ? s.run(...p) : alone(() => ({ changes: s.run(...p).changes })),
        get: (...p: Param[]) => alone(() => s.get(...p)),
        all: (...p: Param[]) => alone(() => s.all(...p)),
      };
    },
    transaction(fn, options) {
      if (depth > 0) {
        depth++;
        try {
          return db.transaction(fn, options);
        } finally {
          depth--;
        }
      }
      const early = db.dialect === "postgres" && db.prefetch !== undefined;
      if (early) db.prefetch?.([{ sql: FENCE_SQL, params: [own.epoch, own.token], reads: [] }]);
      depth++;
      try {
        return db.transaction(() => {
          if (!early) {
            if (db.dialect === "postgres") db.prepare(FENCE_SQL).get(own.epoch, own.token);
            else checkFence(db, own);
          }
          return fn();
        }, options);
      } catch (e) {
        throw refused(e);
      } finally {
        depth--;
        const now = db.session?.();
        if (now !== session) {
          session = now;
          watch?.reconnected();
        }
      }
    },
    ...forwardSnapshot(db),
    ...forwardPrefetch(db),
    fence() {
      // Inside a transaction the begin asked already, under the log's lock.
      if (depth > 0) return;
      try {
        if (db.dialect === "postgres") db.prepare(FENCE_SQL).get(own.epoch, own.token);
        else checkFence(db, own);
      } catch (e) {
        throw refused(e);
      }
    },
    close: () => db.close(),
  };
  return handle;
}
