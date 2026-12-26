// Db over Postgres (ADR 0024), behind the same synchronous contract as
// node:sqlite. Node has no synchronous Postgres driver, so a worker thread
// (postgres-worker.ts) holds one postgres.js connection and the main thread
// posts each statement and blocks on Atomics.wait over a SharedArrayBuffer
// until the worker answers, the synckit pattern.
//
// Timeouts: the server cancels a statement after `timeoutMs` (its
// statement_timeout) and ends a session idle in a transaction after as long
// (idle_in_transaction_session_timeout), so a stalled writer does not keep the
// log's lock; the cancelled statement throws DbTimeoutError and the Db stays
// usable. If no answer comes at all (the server or the worker hangs), the
// main thread gives up after a backstop of `timeoutMs` plus up to five
// seconds, throws DbTimeoutError and closes the Db; the server session may
// then outlive it until the server notices the closed socket.
//
// Card GV55: an answer is taken only when it is this request's. The worker
// raises the flag and then notifies, and when it is preempted between the two
// its notify can wake the main thread's sleep on the next request; so a wake
// with the flag still down is no answer yet, and the wait goes on, against one
// deadline. Each request carries a number the worker sends back, and a raised
// flag with no answer, or with another request's, closes the Db: before the
// card the handle stayed open and gave each statement the answer of the one
// before it, with no error after the first. The deadline is measured on the
// process's monotonic clock, so setting the system's clock neither ends a wait
// early nor holds it. The worker also compares each answer's rows with the
// server's own count, and a difference closes the Db too (postgres-worker.ts).
//
// The connection is pinned: losing it closes the Db (postgres-worker.ts). The
// outermost transaction runs READ COMMITTED and takes a transaction-scoped
// advisory lock on a key derived from the log (its schema), so writers in
// different processes are serialised the way BEGIN IMMEDIATE serialises them
// on one SQLite file; nested calls are savepoints. `?` placeholders are
// rewritten to `$n`.
//
// Card GV6 (ADR 0024's amendment of 2026-12-24): the read snapshot runs on a
// second connection of the worker, opened on first use with the same startup
// settings and closed with the Db, in a `REPEATABLE READ READ ONLY`
// transaction under the handle's search path: it takes no advisory lock, a
// writer commits while it is open, and the server refuses a write in it. A
// handle that never takes a snapshot holds one connection, as before. The
// durability mode `normal` sends `synchronous_commit=off` at startup.
//
// Card GV7: a transaction's bounded wait for the lock (TransactionOptions) is
// a SET LOCAL lock_timeout around the advisory lock alone
// (postgresBoundedBegin), under the statement timeout.
//
// The worker is loaded by its .ts path through Node's type stripping, which
// works in this workspace; a build of core that ships under node_modules needs
// a compiled postgres-worker.js instead (ADR 0024 amendments).
import { MessageChannel, receiveMessageOnPort, Worker } from "node:worker_threads";
import {
  type Db,
  DbLockWaitError,
  DbTimeoutError,
  lockWaitOf,
  type Param,
  type Row,
  SnapshotUseError,
  type Statement,
  type TransactionOptions,
} from "./db.ts";
import type { Durability } from "./durability.ts";
import { registerStatementCache, StatementCache } from "./statement-cache.ts";
import { nestedTransactions } from "./transaction.ts";

/** How long the server lets a statement run before DbTimeoutError, unless the caller says otherwise. */
export const POSTGRES_TIMEOUT_MS = 30_000;

/** How long starting the worker and connecting may take; a loaded machine starts a worker slowly. */
export const POSTGRES_CONNECT_TIMEOUT_MS = 60_000;

/**
 * The outer transaction's begin: BEGIN at READ COMMITTED (so a read after the
 * lock sees the previous holder's commit whatever the server's default), then
 * the log's advisory lock, held to COMMIT or ROLLBACK. The key is the log's
 * schema in this database, so two logs in one database do not block each
 * other; a search path naming no existing schema still takes a lock.
 */
export const POSTGRES_BEGIN =
  "BEGIN ISOLATION LEVEL READ COMMITTED; SELECT pg_advisory_xact_lock(hashtext('engram.log'), hashtext(coalesce(current_schema(), '')))";

/**
 * Card GV7: the outer transaction's begin with its wait for the log's lock
 * bounded to `waitMs` (at least 1 ms, since a lock_timeout of 0 means none):
 * the bound is set for the transaction just before the advisory lock and set
 * back to the session's own right after it, so no later statement of the
 * transaction is bounded. A lock not taken in time fails with SQLSTATE 55P03
 * (lock_not_available), and the rollback also undoes the SET LOCAL.
 */
export function postgresBoundedBegin(waitMs: number): string {
  return `BEGIN ISOLATION LEVEL READ COMMITTED; SET LOCAL lock_timeout = '${Math.max(1, waitMs)}ms'; SELECT pg_advisory_xact_lock(hashtext('engram.log'), hashtext(coalesce(current_schema(), ''))); SET LOCAL lock_timeout TO DEFAULT`;
}

export interface PostgresOptions {
  /** Milliseconds the server lets a statement run; default POSTGRES_TIMEOUT_MS. */
  timeoutMs?: number;
  /** Milliseconds opening may take; default POSTGRES_CONNECT_TIMEOUT_MS. */
  connectTimeoutMs?: number;
  /** The schema the log lives in, set as the session's search_path when it connects. */
  schema?: string;
  /**
   * Card GV6: the durability mode; `normal` sends `synchronous_commit=off` at
   * startup (durability.ts), `full`, the default, sends nothing (the server's
   * own `on`).
   */
  durability?: Durability;
}

/** @internal What the worker needs besides the url. */
export interface WorkerSettings {
  connectTimeoutMs: number;
  /** Startup parameters, sent when the connection opens. */
  connection: Record<string, string>;
}

/**
 * @internal Card GV55: the number of a request on its handle, and of the
 * request an answer is for.
 */
export interface Numbered {
  n: number;
}

/** @internal The messages between openPostgres and its worker, each sent with its number. */
export type Request =
  | { op: "connect" }
  | { op: "exec"; sql: string; conn?: Conn }
  | { op: "query"; sql: string; params: Param[]; conn?: Conn }
  | { op: "close" };

/**
 * @internal Which of the worker's connections a statement runs on: the
 * writing one (absent), or the snapshot's (card GV6), opened on first use.
 */
export type Conn = "snapshot";

/**
 * Card GV6: the snapshot's begin on its own connection: a read-only
 * REPEATABLE READ transaction, the handle's search path for the transaction,
 * and a first statement, which fixes the view (Postgres takes a repeatable
 * read transaction's snapshot at its first statement, not at BEGIN).
 */
export function snapshotBegin(searchPath: string): string {
  return `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL search_path TO ${searchPath}; SELECT 1`;
}

/** @internal An answer, sent with its request's number. `fatal`: the connection is gone and the Db must close. */
export type Response =
  | { ok: true; rows: Row[]; changes: number }
  | { ok: false; message: string; code: string | undefined; fatal: boolean };

const IDENT = /[A-Za-z0-9_$]/;
const DOLLAR_TAG = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/;

/** Where the string literal opening at `i` ends (one past its closing quote). */
function stringEnd(sql: string, i: number): number {
  const escapes = (sql[i - 1] === "E" || sql[i - 1] === "e") && !IDENT.test(sql[i - 2] ?? "");
  let end = i + 1;
  while (end < sql.length) {
    if (escapes && sql[end] === "\\") end += 2;
    else if (sql[end] === "'" && sql[end + 1] === "'") end += 2;
    else if (sql[end] === "'") return end + 1;
    else end++;
  }
  return sql.length;
}

/** Where the block comment opening at `i` ends; block comments nest in Postgres. */
function commentEnd(sql: string, i: number): number {
  let depth = 0;
  let end = i;
  do {
    if (sql.startsWith("/*", end)) {
      depth++;
      end += 2;
    } else if (sql.startsWith("*/", end)) {
      depth--;
      end += 2;
    } else end++;
  } while (depth > 0 && end < sql.length);
  return end;
}

/**
 * Rewrites SQLite's `?` placeholders to Postgres's `$1`, `$2`, ... in order,
 * leaving a `?` inside a quoted string (with `E''` backslash escapes), a
 * quoted identifier, a dollar-quoted body or a comment (nested block comments
 * included) alone. `??` is a literal `?`, for Postgres's jsonb operators
 * (`body ?? 'key'`); SQLite's numbered `?1` placeholders are refused.
 */
export function rewritePlaceholders(sql: string): string {
  let out = "";
  let n = 0;
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    let end = i + 1;
    if (c === "'") {
      end = stringEnd(sql, i);
    } else if (c === '"') {
      end = sql.indexOf(c, i + 1);
      while (end !== -1 && sql[end + 1] === c) end = sql.indexOf(c, end + 2);
      end = end === -1 ? sql.length : end + 1;
    } else if (c === "$" && !IDENT.test(sql[i - 1] ?? "")) {
      const tag = DOLLAR_TAG.exec(sql.slice(i))?.[0];
      if (tag) {
        const close = sql.indexOf(tag, i + tag.length);
        end = close === -1 ? sql.length : close + tag.length;
      }
    } else if (c === "-" && sql[i + 1] === "-") {
      end = sql.indexOf("\n", i);
      if (end === -1) end = sql.length;
    } else if (c === "/" && sql[i + 1] === "*") {
      end = commentEnd(sql, i);
    } else if (c === "?") {
      if (sql[i + 1] === "?") {
        out += "?";
        i += 2;
        continue;
      }
      if (/[0-9]/.test(sql[i + 1] ?? "")) {
        throw new Error(`numbered placeholders (?1) are not supported on Postgres: ${sql}`);
      }
      out += `$${++n}`;
      i++;
      continue;
    }
    out += sql.slice(i, end);
    i = end;
  }
  return out;
}

/**
 * Whether a failed statement is the server's statement timeout: SQLSTATE 57014 (query_canceled)
 * after at least `timeoutMs`, the statement_timeout this connection set. Decided by the code and
 * the elapsed time, never by the message, which follows the server's lc_messages (review finding
 * P2-14); a 57014 sooner is another cancel (pg_cancel_backend).
 */
export function isServerTimeout(
  code: string | undefined,
  elapsedMs: number,
  timeoutMs: number,
): boolean {
  return code === "57014" && elapsedMs >= timeoutMs;
}

/**
 * Card GV55: waits until the worker has raised its flag, at most `waitMs`
 * from the call's start (`elapsed`); false when it has not. A wake with the
 * flag down is a notify meant for an earlier sleep and is slept through, on
 * what is left of the one deadline.
 */
function answered(signal: Int32Array, waitMs: number, elapsed: () => number): boolean {
  let left = waitMs;
  while (Atomics.load(signal, 0) === 0) {
    if (left <= 0) return false;
    if (Atomics.wait(signal, 0, 0, left) === "timed-out") return Atomics.load(signal, 0) !== 0;
    left = waitMs - elapsed();
  }
  return true;
}

/**
 * Opens a Postgres log at `url` (postgres://user:password@host:port/database),
 * in `options.schema` when given. Throws when the server cannot be reached
 * within the connect timeout, or at once when the driver cannot start (a url
 * it cannot parse). Call close() when done; an unclosed Db does not keep the
 * process alive.
 */
export function openPostgres(url: string, options: PostgresOptions = {}): Db {
  const timeoutMs = options.timeoutMs ?? POSTGRES_TIMEOUT_MS;
  const connectTimeoutMs = options.connectTimeoutMs ?? POSTGRES_CONNECT_TIMEOUT_MS;
  // The client's backstop: the server cancels at timeoutMs, so this fires only
  // when nothing answers at all.
  const backstopMs = timeoutMs + Math.min(timeoutMs, 5000);
  const settings: WorkerSettings = {
    connectTimeoutMs,
    connection: {
      statement_timeout: String(timeoutMs),
      idle_in_transaction_session_timeout: String(timeoutMs),
      ...(options.schema ? { search_path: options.schema } : {}),
      ...(options.durability === "normal" ? { synchronous_commit: "off" } : {}),
    },
  };
  const flag = new SharedArrayBuffer(4);
  const signal = new Int32Array(flag);
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(new URL("./postgres-worker.ts", import.meta.url), {
    workerData: { url, flag, port: port2, settings },
    transferList: [port2],
  });
  worker.unref();
  port1.unref();
  let closed: string | undefined;
  // Card GV55: the last request's number.
  let asked = 0;

  const shut = () => {
    void worker.terminate();
    port1.close();
  };

  const call = (req: Request, wait = backstopMs): Response & { ok: true } => {
    if (closed) throw new Error(`postgres Db is closed: ${closed}`);
    const what = req.op === "query" || req.op === "exec" ? req.sql : req.op;
    const started = performance.now();
    const elapsed = () => performance.now() - started;
    const n = ++asked;
    Atomics.store(signal, 0, 0);
    port1.postMessage({ ...req, n } satisfies Request & Numbered);
    if (!answered(signal, wait, elapsed)) {
      closed = `no answer within ${wait} ms to ${what}`;
      shut();
      throw new DbTimeoutError(`postgres: ${closed}; the Db is closed`);
    }
    const res = receiveMessageOnPort(port1)?.message as (Response & Numbered) | undefined;
    if (res?.n !== n) {
      // Nothing this handle answers from here on can be told to be the answer
      // to what was asked, so it answers nothing more.
      const slip =
        res === undefined
          ? `the Postgres worker raised its flag with no answer to request ${n}`
          : `the Postgres worker answered request ${res.n} when request ${n} was asked`;
      closed = `${slip}, so its answers can no longer be trusted; request ${n} was sent and may have been applied`;
      shut();
      throw new Error(`postgres: ${closed}; the Db is closed`);
    }
    if (res.ok) return res;
    if (res.fatal) {
      closed = res.message;
      shut();
      throw Object.assign(new Error(`postgres: ${res.message}; the Db is closed`), {
        code: res.code,
      });
    }
    if (isServerTimeout(res.code, elapsed(), timeoutMs)) {
      throw new DbTimeoutError(`postgres: the server cancelled ${what} after ${timeoutMs} ms`);
    }
    throw Object.assign(new Error(res.message), { code: res.code });
  };

  // Card GV6: while a snapshot is open every statement runs on the worker's
  // second connection, inside its read-only transaction.
  let snapping = false;
  const on = (): { conn?: Conn } => (snapping ? { conn: "snapshot" } : {});
  const exec = (sql: string) => {
    call({ op: "exec", sql, ...on() });
  };
  // Card GV7: a bounded wait, under the statement timeout so the server's
  // own cancel never answers for it.
  const begin = (options: TransactionOptions | undefined) => {
    const wait = lockWaitOf(options, Math.max(1, timeoutMs - 1));
    if (wait === undefined) {
      exec(POSTGRES_BEGIN);
      return;
    }
    try {
      exec(postgresBoundedBegin(wait));
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code === "55P03")
        throw new DbLockWaitError(
          `postgres: the log's lock was not taken within ${Math.max(1, wait)} ms`,
        );
      throw e;
    }
  };
  const transactions = nestedTransactions(exec, begin);

  try {
    call({ op: "connect" }, connectTimeoutMs);
  } catch (e) {
    closed ??= "the connection failed";
    shut();
    throw e;
  }

  // Card GV50, item 8: each SQL text's placeholder rewrite, kept per handle in
  // a bounded least recently used cache (statement-cache.ts); a text the
  // rewrite refuses throws on every prepare, as before, and is never kept.
  const rewrites = new StatementCache<string>();
  const handle: Db = {
    dialect: "postgres",
    exec,
    prepare(sql): Statement {
      const text = rewrites.get(sql, () => rewritePlaceholders(sql));
      const query = (params: Param[]) => call({ op: "query", sql: text, params, ...on() });
      return {
        run: (...p: Param[]) => ({ changes: query(p).changes }),
        get: (...p: Param[]) => query(p).rows[0],
        all: (...p: Param[]) => query(p).rows,
      };
    },
    transaction: (fn, options) => {
      if (snapping)
        throw new SnapshotUseError("Db.transaction inside Db.snapshot: a snapshot is read only");
      return transactions(fn, options);
    },
    snapshot<T>(fn: () => T): T {
      if (snapping) return fn();
      if (transactions.active())
        throw new SnapshotUseError(
          "Db.snapshot inside Db.transaction: the transaction holds the lock already and reads its own writes",
        );
      // The handle's search path now (a schema option, or a session SET),
      // so the snapshot reads the log this handle reads.
      const path = String(
        call({ op: "query", sql: "SELECT current_setting('search_path') AS p", params: [] }).rows[0]
          ?.p ?? "public",
      );
      try {
        call({ op: "exec", sql: snapshotBegin(path), conn: "snapshot" });
      } catch (e) {
        // A begin of several statements may fail after BEGIN opened the
        // transaction; close it, or the next snapshot would fail too.
        try {
          if (!closed) call({ op: "exec", sql: "ROLLBACK", conn: "snapshot" });
        } catch {
          // the Db has closed, or nothing was open
        }
        throw e;
      }
      try {
        snapping = true;
        const out = fn();
        if (out instanceof Promise) {
          void out.catch(() => {});
          throw new Error("Db.snapshot takes a synchronous body; await outside the snapshot");
        }
        return out;
      } finally {
        snapping = false;
        // A read-only transaction commits nothing; ending it releases the view.
        // A connection lost meanwhile has closed the Db, and this throws.
        call({ op: "exec", sql: "COMMIT", conn: "snapshot" });
      }
    },
    close() {
      if (closed) return;
      rewrites.clear();
      try {
        call({ op: "close" });
      } finally {
        closed = "close() was called";
        shut();
      }
    },
  };
  registerStatementCache(handle, rewrites as StatementCache<unknown>);
  return handle;
}
