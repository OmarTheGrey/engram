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
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { type Db, type Param, type Row, SnapshotUseError, type Statement } from "./db.ts";
import type { Durability } from "./durability.ts";
import { registerStatementCache, StatementCache } from "./statement-cache.ts";
import { nestedTransactions } from "./transaction.ts";

export const BUSY_TIMEOUT_MS = 5000;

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
  if (!memory && !readOnly) db.exec("PRAGMA journal_mode = WAL");
  if (options.durability === "normal" && !readOnly) db.exec("PRAGMA synchronous = NORMAL");

  // The snapshot's connection (a file database only), its own statements,
  // and whether a snapshot is open on this handle now.
  let reader: { conn: DatabaseSync; statements: StatementCache<StatementSync> } | undefined;
  let snapping = false;
  const readerOf = () => {
    if (reader === undefined) {
      const conn = new DatabaseSync(path, { readOnly });
      conn.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
      conn.exec("PRAGMA query_only = ON");
      reader = { conn, statements: new StatementCache<StatementSync>() };
    }
    return reader;
  };
  /** The connection a statement runs on now: the snapshot's while one is open. */
  const on = (sql: string, own: StatementSync): StatementSync => {
    const r = snapping ? reader : undefined;
    return r === undefined ? own : r.statements.get(sql, () => r.conn.prepare(sql));
  };
  const transaction = nestedTransactions((sql) => db.exec(sql), "BEGIN IMMEDIATE");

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
    transaction: (fn) => {
      if (snapping)
        throw new SnapshotUseError("Db.transaction inside Db.snapshot: a snapshot is read only");
      return transaction(fn);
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
