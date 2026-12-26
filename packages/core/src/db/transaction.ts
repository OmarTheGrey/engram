// Nested transactions as savepoints, shared by both backends. The outermost
// call runs the backend's `begin` text (SQLite: BEGIN IMMEDIATE; Postgres:
// BEGIN and the log's advisory lock); nested calls are savepoints. The body
// must be synchronous: a promise would let the transaction commit before the
// awaited work ran.
//
// When a rollback itself fails, the body's error is the one thrown. That only
// happens when the connection is gone: a transaction whose Postgres connection
// was lost refuses every later statement of it until it ends (postgres.ts,
// card GV21), so none can commit the outer work on another connection.
// Before card E1.1 the rollback's error replaced the body's on SQLite.
import type { TransactionOptions } from "./db.ts";
import { landOpen, openMark, undoOpen } from "./landed.ts";

/** A handle's transaction function, and whether one is open now (card GV6: a snapshot is refused inside one). */
export type Transactions = (<T>(fn: () => T, options?: TransactionOptions) => T) & {
  active(): boolean;
};

/**
 * `begin` is the outermost call's begin text, or a function that begins it
 * under the call's options (card GV7: a bounded wait for the lock), throwing
 * when it cannot; a nested call ignores the options.
 */
export function nestedTransactions(
  exec: (sql: string) => void,
  begin: string | ((options: TransactionOptions | undefined) => void),
): Transactions {
  let depth = 0;
  const attempt = (sql: string) => {
    try {
      exec(sql);
    } catch {
      // see the note above
    }
  };
  const run = <T>(fn: () => T, options?: TransactionOptions): T => {
    const outer = depth === 0;
    const name = `sp${depth}`;
    try {
      if (!outer) exec(`SAVEPOINT ${name}`);
      else if (typeof begin === "string") exec(begin);
      else begin(options);
    } catch (e) {
      // A begin of several statements (Postgres: BEGIN, then the lock) may
      // fail after BEGIN opened the transaction, for instance on a lock
      // timeout; close it, or every later statement would fail.
      if (outer) attempt("ROLLBACK");
      throw e;
    }
    depth++;
    // What is appended from here on stands once the outermost commit is answered.
    const mark = openMark();
    try {
      const result = fn();
      if (result instanceof Promise) {
        void result.catch(() => {});
        throw new Error("Db.transaction takes a synchronous body; await outside the transaction");
      }
      exec(outer ? "COMMIT" : `RELEASE ${name}`);
      if (outer) landOpen(mark);
      return result;
    } catch (e) {
      undoOpen(mark);
      attempt(outer ? "ROLLBACK" : `ROLLBACK TO ${name}; RELEASE ${name}`);
      throw e;
    } finally {
      depth--;
    }
  };
  return Object.assign(run, { active: () => depth > 0 });
}
