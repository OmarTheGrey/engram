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
import { DatabaseSync } from "node:sqlite";
import type { Db, Param, Row, Statement } from "./db.ts";
import { registerStatementCache, StatementCache } from "./statement-cache.ts";
import { nestedTransactions } from "./transaction.ts";

export const BUSY_TIMEOUT_MS = 5000;

export function openSqlite(path: string, options: { readOnly?: boolean } = {}): Db {
  // Read only (card E9.14's verifier): no journal mode is set and no write,
  // not even the checkpoint a last writer's close makes, can change the file.
  const readOnly = options.readOnly === true && path !== ":memory:";
  const db = new DatabaseSync(path, { readOnly });
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  if (path !== ":memory:" && !readOnly) db.exec("PRAGMA journal_mode = WAL");

  const cache = new StatementCache<Statement>();
  const handle: Db = {
    dialect: "sqlite",
    exec: (sql) => db.exec(sql),
    prepare(sql): Statement {
      return cache.get(sql, () => {
        const s = db.prepare(sql);
        return {
          run: (...p: Param[]) => s.run(...p),
          get: (...p: Param[]) => s.get(...p) as Row | undefined,
          all: (...p: Param[]) => s.all(...p) as Row[],
        };
      });
    },
    transaction: nestedTransactions((sql) => db.exec(sql), "BEGIN IMMEDIATE"),
    close: () => {
      // Closing the database finalises every statement it prepared; the
      // cache lets go of them first, so none is handed out after close.
      cache.clear();
      db.close();
    },
  };
  registerStatementCache(handle, cache as StatementCache<unknown>);
  return handle;
}
