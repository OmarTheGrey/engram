// The plane's own storage (ADR 0003, ADR 0024): a small synchronous interface
// with two backends, node:sqlite (sqlite.ts) and Postgres on a worker thread
// (postgres.ts). The contract both pass is packages/core/test/db/contract.ts.

export type Row = Record<string, unknown>;
export type Param = string | number | bigint | null | Uint8Array;

/** The SQL dialect a backend speaks; migrations keep dialect-only text behind it. */
export type Dialect = "sqlite" | "postgres";

export interface Statement {
  run(...params: Param[]): { changes: number | bigint };
  get(...params: Param[]): Row | undefined;
  all(...params: Param[]): Row[];
}

/**
 * Card GV7: how an outermost transaction may wait for the log's lock.
 * `waitMs`, a finite time of at least 0, bounds the wait at most to the
 * backend's own limit (SQLite's busy timeout, Postgres's statement timeout);
 * a lock not taken in time throws DbLockWaitError and runs nothing of the
 * body. The backend's own wait comes back after the lock is taken or not.
 * On Postgres a bound under 1 ms waits up to 1 ms (its lock_timeout of 0
 * means none). A nested call ignores it: the lock is already held.
 */
export interface TransactionOptions {
  waitMs?: number;
}

export interface Db {
  readonly dialect: Dialect;
  exec(sql: string): void;
  prepare(sql: string): Statement;
  /**
   * Runs `fn` atomically; nested calls become savepoints. Rolls back if `fn`
   * throws. `fn` must be synchronous. `options.waitMs` bounds the outermost
   * call's wait for the log's lock (card GV7; TransactionOptions); a wrapper
   * forwards it.
   */
  transaction<T>(fn: () => T, options?: TransactionOptions): T;
  /**
   * Card GV6 (ADR 0024's amendment of 2026-12-24): runs `fn` against one
   * consistent read view of the log, without taking its write lock: every
   * statement `fn` runs through this handle (statements prepared before the
   * call included) reads the log as it stood when the snapshot began, a
   * commit made after that by any connection is not seen, a writer commits
   * while it is open, and a write inside it is refused by the backend. On
   * SQLite a deferred read transaction on a second, query-only connection to
   * the same file (an in-memory database, which no other connection can
   * reach, on its own connection, query-only for the call); on Postgres a
   * `REPEATABLE READ READ ONLY` transaction on a second connection of the
   * worker. The second connection is opened on first use and closed with the
   * handle. `fn` must be synchronous; a nested call runs `fn` in the same
   * snapshot; a call inside `transaction` is refused, since that transaction
   * already holds the lock and reads its own uncommitted writes. Optional: a
   * wrapper that does not forward it has none, and a caller then decides
   * under the lock as before (plane/batch.ts).
   */
  snapshot?<T>(fn: () => T): T;
  close(): void;
}

/** Card GV6: a write, or a transaction, asked for inside `Db.snapshot`, or a snapshot inside a transaction. */
export class SnapshotUseError extends Error {
  override readonly name = "SnapshotUseError";
}

/**
 * Forwards `inner`'s snapshot through a wrapper that routes every statement
 * to `inner` (card GV6): the snapshot is the backend's, and the wrapper's
 * statements reach it because a backend's statements choose their connection
 * when they run. Undefined when `inner` has none.
 */
export function forwardSnapshot(inner: Db): Pick<Db, "snapshot"> {
  if (inner.snapshot === undefined) return {};
  const held = inner as Required<Pick<Db, "snapshot">>;
  return { snapshot: <T>(fn: () => T): T => held.snapshot(fn) };
}

/**
 * A statement ran past the backend's timeout. On Postgres, a statement the
 * server cancelled leaves the Db usable; when nothing answered at all, the Db
 * is closed and the server session may outlive it (postgres.ts).
 */
export class DbTimeoutError extends Error {
  override readonly name = "DbTimeoutError";
}

/**
 * Card GV7: an outermost transaction did not take the log's lock within the
 * bound its caller set (TransactionOptions.waitMs); nothing of its body ran
 * and the Db stays usable.
 */
export class DbLockWaitError extends Error {
  override readonly name = "DbLockWaitError";
}

/**
 * Card GV7's review (its second finding): an outermost transaction whose
 * wait for the log's lock is bounded by `left`, the milliseconds a caller's
 * deadline has left, read only now (so a caller that never falls back to the
 * lock reads no time). None left throws DbLockWaitError before anything
 * runs; `left` absent is a plain transaction, waiting on the backend's own
 * limit. For the looks taken before a read's own lock that fall back to the
 * lock (plane/principal.ts, items.ts IndexedReach).
 */
export function boundedTransaction<T>(db: Db, fn: () => T, left?: () => number): T {
  if (left === undefined) return db.transaction(fn);
  const ms = left();
  if (!(ms > 0)) throw new DbLockWaitError("no time left before the log's lock");
  return db.transaction(fn, { waitMs: ms });
}

/**
 * The bound a transaction's options set, in whole milliseconds (never more
 * than asked), at most `limit`; undefined for none. A bound that is not a
 * finite time of at least 0 is refused before anything runs.
 */
export function lockWaitOf(
  options: TransactionOptions | undefined,
  limit: number,
): number | undefined {
  const w = options?.waitMs;
  if (w === undefined) return undefined;
  if (typeof w !== "number" || !Number.isFinite(w) || w < 0)
    throw new RangeError(
      `Db.transaction: waitMs must be a finite time of at least 0, not ${String(w)}`,
    );
  return Math.min(Math.floor(w), limit);
}
