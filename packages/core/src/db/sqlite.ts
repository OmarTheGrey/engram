// Db over node:sqlite (unflagged in Node 22.13 and later; no native build).
// A file database runs in WAL mode and waits up to five seconds for a lock,
// so several processes can share one log. The outermost transaction begins
// IMMEDIATE, taking the write lock before it reads, so a sequence number read
// inside it cannot be taken by another connection; nested calls are savepoints.
// Each handle keeps its prepared statements by SQL text in a bounded least
// recently used cache (card GV50, item 8; statement-cache.ts): the Statement a
// caller gets exposes only run, get and all, so no caller can change a cached
// statement's settings (setReadBigInts and the rest) or leave an iterator open
// on it, and node:sqlite resets a statement at each call, after an error too.
//
// Card GV6 (ADR 0024's amendment of 2026-12-24): the read snapshot. A file
// database's snapshot is a deferred read transaction on a second connection
// to the same file, opened on first use, `query_only`, closed with the
// handle: WAL gives that reader the file as it stood at its first read, and
// a writer on any connection commits meanwhile. A Statement chooses its
// connection when it runs, so one prepared before a snapshot reads the
// snapshot inside it. An in-memory database, which no other connection can
// reach and so no other writer can change, takes its snapshot on its own
// connection, `query_only` for the call. The durability mode (durability.ts):
// `normal` sets `synchronous = NORMAL` on the writing connection; `full`, the
// default, sets nothing, since node:sqlite's build already commits FULL.
//
// Card GV7: a transaction's bounded wait for the lock (TransactionOptions)
// is the busy timeout for its BEGIN IMMEDIATE alone, set back to
// BUSY_TIMEOUT_MS right after, so a later call waits as long as before.
//
// Card GV59d1: the page cache. A guard's fetch reads the row of each item its
// question matches, scattered over the items table; on SQLite's default of
// 2 MB each came from the operating system again, on a log of 100,000 items
// more than half of the fetch. Each file connection may hold CACHE_KIB of
// pages, taken only as pages are read. They are the pages as the connection's
// last transaction saw them: at its next one, if another connection has
// committed since, it drops them all, so the cache changes no answer and no
// byte written. Until that next transaction it keeps them, an erased item's
// among them, so an offboarding has every connection of its own process let go
// of its pages (held-pages.ts). A connection of another process keeps its own
// until it is used again or closed.
import { DatabaseSync, type StatementSync } from "node:sqlite";
import {
  type Db,
  DbLockWaitError,
  lockWaitOf,
  type Param,
  type Row,
  SnapshotUseError,
  type Statement,
  type TransactionOptions,
} from "./db.ts";
import type { Durability } from "./durability.ts";
import { holdsPages } from "./held-pages.ts";
import { registerStatementCache, StatementCache } from "./statement-cache.ts";
import { SHALLOW, shallow } from "./stored-json.ts";
import { nestedTransactions } from "./transaction.ts";

export const BUSY_TIMEOUT_MS = 5000;

/** The most a file connection's page cache holds, in KiB (card GV59d1): 64 MiB, where SQLite's default is 2. */
export const CACHE_KIB = 65_536;

/** Whether node:sqlite's error is SQLITE_BUSY (5, its extended codes included): the lock was held. */
function isBusy(e: unknown): boolean {
  const code = (e as { errcode?: unknown } | null)?.errcode;
  return typeof code === "number" && (code & 0xff) === 5;
}

export interface SqliteOptions {
  readOnly?: boolean;
  /** Card GV6: the durability mode; default full (nothing is set). */
  durability?: Durability;
}

export function openSqlite(path: string, options: SqliteOptions = {}): Db {
  // Read only (card E9.14's verifier): no journal mode is set and no write,
  // not even the checkpoint a last writer's close makes, can change the file.
  const memory = path === ":memory:";
  const readOnly = options.readOnly === true && !memory;
  const db = new DatabaseSync(path, { readOnly });
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  db.function(SHALLOW, { deterministic: true }, shallow);
  if (!memory) db.exec(`PRAGMA cache_size = -${CACHE_KIB}`);
  if (!memory && !readOnly) db.exec("PRAGMA journal_mode = WAL");
  if (options.durability === "normal" && !readOnly) db.exec("PRAGMA synchronous = NORMAL");
  const kept = memory ? [] : [holdsPages(() => db.exec("PRAGMA shrink_memory"))];

  // The snapshot's connection (a file database only), its own statements,
  // and whether a snapshot is open on this handle now.
  let reader: { conn: DatabaseSync; statements: StatementCache<StatementSync> } | undefined;
  let snapping = false;
  const readerOf = () => {
    if (reader === undefined) {
      const conn = new DatabaseSync(path, { readOnly });
      conn.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
      conn.function(SHALLOW, { deterministic: true }, shallow);
      conn.exec(`PRAGMA cache_size = -${CACHE_KIB}`);
      conn.exec("PRAGMA query_only = ON");
      reader = { conn, statements: new StatementCache<StatementSync>() };
      kept.push(holdsPages(() => conn.exec("PRAGMA shrink_memory")));
    }
    return reader;
  };
  /** The connection a statement runs on now: the snapshot's while one is open. */
  const on = (sql: string, own: StatementSync): StatementSync => {
    const r = snapping ? reader : undefined;
    return r === undefined ? own : r.statements.get(sql, () => r.conn.prepare(sql));
  };
  // Card GV7: a bounded wait for the lock is a busy timeout of that bound,
  // set on this connection just before BEGIN IMMEDIATE (the one statement
  // that waits for the write lock) and set back to BUSY_TIMEOUT_MS right
  // after it, taken or not, so no later call waits less than before.
  const begin = (options: TransactionOptions | undefined) => {
    const wait = lockWaitOf(options, BUSY_TIMEOUT_MS);
    if (wait === undefined) {
      db.exec("BEGIN IMMEDIATE");
      return;
    }
    db.exec(`PRAGMA busy_timeout = ${wait}`);
    try {
      db.exec("BEGIN IMMEDIATE");
    } catch (e) {
      if (isBusy(e))
        throw new DbLockWaitError(`sqlite: the log's lock was not taken within ${wait} ms`);
      throw e;
    } finally {
      db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
    }
  };
  const transaction = nestedTransactions((sql) => db.exec(sql), begin);

  const cache = new StatementCache<Statement>();
  const handle: Db = {
    dialect: "sqlite",
    exec: (sql) => (snapping && reader !== undefined ? reader.conn : db).exec(sql),
    prepare(sql): Statement {
      return cache.get(sql, () => {
        const s = db.prepare(sql);
        return {
          run: (...p: Param[]) => on(sql, s).run(...p),
          get: (...p: Param[]) => on(sql, s).get(...p) as Row | undefined,
          all: (...p: Param[]) => on(sql, s).all(...p) as Row[],
        };
      });
    },
    transaction: (fn, options) => {
      if (snapping)
        throw new SnapshotUseError("Db.transaction inside Db.snapshot: a snapshot is read only");
      return transaction(fn, options);
    },
    snapshot<T>(fn: () => T): T {
      if (snapping) return fn();
      if (transaction.active())
        throw new SnapshotUseError(
          "Db.snapshot inside Db.transaction: the transaction holds the lock already and reads its own writes",
        );
      const conn = memory ? db : readerOf().conn;
      if (memory) db.exec("PRAGMA query_only = ON");
      try {
        conn.exec("BEGIN DEFERRED");
        try {
          // The read transaction, and so the view, starts at its first read.
          conn.prepare("SELECT count(*) AS n FROM sqlite_master").get();
          snapping = true;
          const out = fn();
          if (out instanceof Promise) {
            void out.catch(() => {});
            throw new Error("Db.snapshot takes a synchronous body; await outside the snapshot");
          }
          return out;
        } finally {
          snapping = false;
          // A read transaction commits nothing; ending it releases the view.
          conn.exec("COMMIT");
        }
      } finally {
        if (memory) db.exec("PRAGMA query_only = OFF");
      }
    },
    close: () => {
      // Closing the database finalises every statement it prepared; the
      // cache lets go of them first, so none is handed out after close.
      cache.clear();
      for (const done of kept.splice(0)) done();
      if (reader !== undefined) {
        reader.statements.clear();
        reader.conn.close();
        reader = undefined;
      }
      db.close();
    },
  };
  registerStatementCache(handle, cache as StatementCache<unknown>);
  return handle;
}
