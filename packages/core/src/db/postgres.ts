// Db over Postgres (ADR 0024), behind the same synchronous contract as
// node:sqlite. Node has no synchronous Postgres driver, so a worker thread
// (postgres-worker.ts) holds one postgres.js connection and the main thread
// posts each batch of statements and blocks on Atomics.wait over a
// SharedArrayBuffer until the worker answers, the synckit pattern.
//
// Timeouts: the server cancels a statement after `timeoutMs` (its
// statement_timeout) and ends a session idle in a transaction after as long
// (idle_in_transaction_session_timeout), so a stalled writer does not keep the
// log's lock; the cancelled statement throws DbTimeoutError and the Db stays
// usable. If no answer comes at all (a network that went silent, a failed
// host, a worker that hangs), the main thread gives up after a backstop of
// `timeoutMs` plus up to five seconds and treats the connection as lost
// (below), since a connection cut without a word looks like nothing else: it
// ends the worker, its sockets with it, and the next call starts another. The
// server session may outlive it until the server notices the closed socket,
// or ends it for idling in its transaction.
//
// The outermost transaction runs READ COMMITTED and takes a
// transaction-scoped advisory lock on a key derived from the log (its schema),
// so writers in different processes are serialised the way BEGIN IMMEDIATE
// serialises them on one SQLite file; nested calls are savepoints. `?`
// placeholders are rewritten to `$n`.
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
// Card GV21 (ADR 0024's amendment of 2026-12-25): Postgres as a team deploys
// it.
//
// - Round trips. Each exchange with the worker is one batch of statements,
//   pipelined on the connection, and one exchange with the server on the wire
//   too, which takes a patched driver (postgres-worker.ts). Inside an
//   outermost transaction a statement whose answer the caller does not need at
//   once is held and sent with the next one it does need: a savepoint and its
//   release, and every `run` (its `changes` is read when asked for, which
//   sends what is held), with COMMIT at the latest, or once HELD_MAX are held,
//   so a long transaction is sent in batches. The
//   begin is sent at once, so the lock is held while the body runs (the
//   contract's lock, card E2.6), carrying the reads the caller prefetched
//   (Db.prefetch) for it. A statement held is never sent after one that
//   comes later in the body, so the server runs the body's statements in
//   their order; an error of a held one is thrown by the call that sent it,
//   inside the transaction, which then rolls back. A COMMIT the server
//   answers as a ROLLBACK (the transaction had failed) throws, so a failure
//   a caller swallowed never passes for a commit.
// - Prepared statements are off (postgres.js `prepare: false`) but for the
//   reads below, so a pooler in transaction mode works; `pooler:
//   "transaction"` simulates one for tests, a fresh connection per transaction.
// - Reconnection. A lost connection, said so or gone silent, fails the call in
//   flight (DbConnectionLostError); inside a transaction, one begun by hand
//   (`exec("BEGIN ...")`) included, every later statement of it is refused
//   until it ends, and nothing of it committed, unless its COMMIT was already
//   on its way, which the error then says (`in_doubt`); the next call connects
//   again, with backoff for up to POSTGRES_RECONNECT_MS, and an outage longer
//   than that fails each call without closing the handle. After a commit whose
//   answer was lost, the handle's next statement first waits for the log's lock,
//   which that commit holds while the server still works on it, so what is read
//   then is the log with its outcome (settle). A handle whose
//   session was changed by hand (a SET outside a transaction, which a new
//   session would not have) closes instead, as every handle did before the
//   card.
// - A replica, or any session that is read only, is refused at open and at
//   each reconnection: a log is written and read only at its head (ADR 0072
//   decision 14). A url naming several hosts tries them in turn.
//
// Card GV59d5 (ADR 0024's amendment of 2026-12-29): kept plans. The server
// plans an unnamed statement at each call, which for a guard's reads took
// several times what running them does. So a read a caller marks `kept`
// (Prefetch), sent with the outermost begin and nowhere else, goes under a
// name, which the session keeps with its plan. Everything else stays unnamed.
//
// - A name is a digest of its text (statementName), and is given only where no
//   parameter's type is declared, so one name is one statement on any session,
//   whoever prepared it: a session that holds it runs this very text, one that
//   does not answers with an error, and no session can answer with another
//   statement's rows. The server analyses a kept statement again when the
//   search path or a table it reads has changed, and its columns are described
//   with every answer (the driver's patch).
// - A pooler in transaction mode need not be declared. Behind one the session
//   may have lost the name (26000), hold it already (42P05), or hold it with
//   other columns (0A000). Each comes before anything of the transaction was
//   written: it is rolled back, the handle names nothing from then on, and the
//   same begin is sent once more with every read unnamed. The caller sees one
//   answer. Any other error is thrown as before.
// - A session keeps at most NAMES_MAX, those a failure left in doubt counted,
//   and a new session starts with none.
// - One read inside the transaction is named too (card GV59g), where its caller
//   said with the begin that it would ask it (Prefetch.later). It is sent between
//   a savepoint and its release, so a name lost there is undone by going back to
//   the savepoint, which undoes nothing else, and the read is sent again unnamed;
//   from then on the handle names nothing, as above.
//
// The worker is loaded by its .ts path through Node's type stripping, which
// works in this workspace; a build of core that ships under node_modules needs
// a compiled postgres-worker.js instead (ADR 0024 amendments).
import { createHash } from "node:crypto";
import {
  MessageChannel,
  type MessagePort,
  receiveMessageOnPort,
  Worker,
} from "node:worker_threads";
import {
  type Db,
  DbConnectionLostError,
  DbLockWaitError,
  DbTimeoutError,
  lockWaitOf,
  type Param,
  type Prefetch,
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
 * Card GV21: how long one call tries to connect again after a lost connection
 * before it fails (and the next call tries again); unless the caller says how
 * long, never longer than the handle's statement timeout or connect timeout.
 */
export const POSTGRES_RECONNECT_MS = 5_000;

/**
 * Card GV21: how long one call waits for a commit of its handle whose answer was
 * lost, and which the server may still be working on, before it fails (and the
 * next call waits again); never longer than the statement timeout. The wait
 * blocks the process, as a reconnection does.
 */
export const POSTGRES_SETTLE_MS = 5_000;

/** How long closing waits at least: longer than the worker gives a connection that does not answer. */
const CLOSE_MS = 10_000;

/** Card GV21: how many statements a transaction holds before they are sent, one batch. */
const HELD_MAX = 256;

/** @internal Card GV59d5: how many statements a session is asked to keep; one past them goes unnamed. */
export const NAMES_MAX = 64;

/**
 * @internal Card GV59d5: the name a text is kept under: a digest of it, so
 * equal names are equal texts whoever gave them. Within the 63 bytes a name has.
 */
export const statementName = (text: string): string =>
  `engram_${createHash("sha256").update(text).digest("hex").slice(0, 56)}`;

/** The savepoint a kept read inside a transaction is sent after (card GV59g); nestedTransactions names its own sp<n>. */
const NAMED_READ = "engram_kept";

/** What a kept statement may fail with where the session is not the one the name was given on: it is not there, it is there already, its columns are others now. */
const NAME_LOST = new Set(["26000", "42P05", "0A000"]);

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
  /**
   * Card GV21: how long a call after a lost connection tries to connect again
   * before it fails; default POSTGRES_RECONNECT_MS, or the statement timeout or
   * the connect timeout where that is shorter.
   */
  reconnectMs?: number;
  /**
   * Card GV21: `transaction` simulates a pooler in transaction mode (a fresh
   * connection for each transaction and each statement outside one), for
   * tests; absent, one connection for the handle's life, as before. Card
   * GV59d5: `undeclared` simulates one nobody told the handle of, which so
   * believes its session goes on: transactions take turns on two connections.
   */
  pooler?: "transaction" | "undeclared";
}

/** @internal What the worker needs besides the url. */
export interface WorkerSettings {
  connectTimeoutMs: number;
  /** Card GV21: how long a request tries to connect again before it fails. */
  reconnectMs: number;
  /** Startup parameters, sent when the connection opens. */
  connection: Record<string, string>;
  /** Card GV21: a simulated pooler in transaction mode; card GV59d5: or an undeclared one. */
  pooler?: "transaction" | "undeclared";
}

/**
 * @internal Card GV55: the number of a request on its handle, and of the
 * request an answer is for.
 */
export interface Numbered {
  n: number;
}

/**
 * @internal One statement of a batch: a simple-protocol text (no parameters),
 * or a parameterised query, under `name` when the session may keep it (card
 * GV59d5).
 */
export type Item =
  | { kind: "exec"; sql: string }
  | { kind: "query"; sql: string; params: Param[]; name?: string };

/**
 * @internal The messages between openPostgres and its worker. A batch's
 * statements run in order on one connection; `begins` marks the batch that
 * opens an outermost transaction, `ends` the one that closes it, `within` one
 * in the middle of one (refused if its connection was lost); `pinned` one
 * whose session was changed by hand, refused too rather than run on a new
 * session that has not the setting.
 */
export type Request =
  | { op: "connect" }
  | {
      op: "batch";
      items: Item[];
      conn?: Conn;
      begins?: boolean;
      ends?: boolean;
      within?: boolean;
      pinned?: boolean;
    }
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

/** @internal One statement's answer within a batch. */
export type StatementResult =
  | { ok: true; rows: Row[]; changes: number; command?: string }
  | { ok: false; message: string; code: string | undefined };

/**
 * @internal A batch's answer: every statement's, in order; or the batch's
 * failure. `fatal`: the worker cannot go on (the open fails, or a later call
 * starts another worker); `lost`: the connection was lost (the call fails, the
 * next one connects again), and `sent` when the batch was on its way by then.
 */
export type Response =
  | {
      ok: true;
      results: StatementResult[];
      /** Which of this worker's writing connections is open, by count (Db.session). */
      session?: number;
      /** How many of the batch's statements ran by a name the session already had (card GV59d5). */
      reused?: number;
    }
  | {
      ok: false;
      message: string;
      code: string | undefined;
      fatal: boolean;
      lost?: boolean;
      sent?: boolean;
    };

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
 * Card GV21: what a handle has exchanged with the server since it opened: the
 * round trips (batches sent to the worker, each answered once and each one
 * exchange with the server, as a test at a TCP proxy holds) and the
 * statements they carried, prefetches included, and the prefetched answers a
 * read was handed and those it never used. Card GV59d5: the statements that
 * ran by a name the session kept, and whether the handle has stopped naming
 * any. A test seam and engram doctor's; nothing decides on it.
 */
export interface PostgresWire {
  roundTrips: number;
  statements: number;
  prefetchHits: number;
  prefetchUnused: number;
  plansKept: number;
  unnamed: boolean;
}

const wires = new WeakMap<object, () => PostgresWire>();

/** The wire counts of a handle openPostgres opened; undefined for any other Db. */
export function postgresWire(db: object): PostgresWire | undefined {
  return wires.get(db)?.();
}

/**
 * Card GV55: waits until the worker has raised its flag, at most `waitMs`;
 * false when it has not. A wake with the flag down is a notify meant for an
 * earlier sleep and is slept through, on what is left of the one deadline,
 * which is measured on the monotonic clock: setting the system's clock neither
 * ends a wait early nor holds it.
 */
function answered(signal: Int32Array, waitMs: number): boolean {
  const end = performance.now() + waitMs;
  let left = waitMs;
  while (Atomics.load(signal, 0) === 0) {
    if (left <= 0) return false;
    if (Atomics.wait(signal, 0, 0, left) === "timed-out") return Atomics.load(signal, 0) !== 0;
    left = end - performance.now();
  }
  return true;
}

/** A table a write statement names, null for a read, or undefined when it cannot tell (then every answer kept is void). */
function writtenTable(sql: string): string | undefined | null {
  if (/^\s*(?:SELECT|SHOW|VALUES)\b/i.test(sql)) return null;
  if (/^\s*WITH\b/i.test(sql) && !/\b(?:INSERT|UPDATE|DELETE|MERGE)\b/i.test(sql)) return null;
  const m = /^\s*(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"?([A-Za-z_][A-Za-z0-9_]*)"?/i.exec(sql);
  return m?.[1]?.toLowerCase();
}

/** A text and its parameters as one key: equal keys are the same statement asked again. */
function keyOf(sql: string, params: readonly Param[]): string {
  return `${sql}\u0000${JSON.stringify(params, (_k, v) =>
    typeof v === "bigint"
      ? `${v}n`
      : v instanceof Uint8Array
        ? `bytes:${Buffer.from(v).toString("hex")}`
        : v,
  )}`;
}

/**
 * Whether a batch that was on its way when its connection was lost may have
 * committed something: the end of a transaction, or a statement outside one,
 * which is its own transaction. Not a read, a rollback, or anything on the
 * snapshot's read-only connection.
 */
function mayHaveCommitted(req: Request & { op: "batch" }): boolean {
  if (req.conn === "snapshot") return false;
  if (req.ends !== true && (req.begins === true || req.within === true)) return false;
  return !/^\s*(?:SELECT|SHOW|ROLLBACK|ABORT)\b/i.test(req.items.at(-1)?.sql ?? "");
}

/** A text that begins a transaction by hand, and one that ends it (outside Db.transaction). */
const BEGINS = /^\s*(?:BEGIN|START\s+TRANSACTION)\b/i;
const ENDS = /(?:^|;)\s*(?:COMMIT|ROLLBACK|END|ABORT)\s*(?:;\s*)?$/i;

/** Card GV59d5: a kept statement's name was not this session's to use, in a begin that is so undone. */
class NameLostError extends Error {}

/** One statement held or sent in a batch, with what to do with its answer. */
interface Held {
  item: Item;
  /** A prefetched read: its key, the tables it reads, and whether a later write voided it. */
  prefetch?: { key: string; reads: readonly string[]; void: boolean };
  /** A held `run`: its answer, once sent. */
  run?: { result?: { changes: number } };
  /** Maps a failure of this statement to the error thrown (the bounded begin's lock wait, a name the session has not). */
  failure?: (r: StatementResult & { ok: false }) => Error | undefined;
  /** The outermost COMMIT: a ROLLBACK in its place is a failure. */
  commit?: true;
}

/**
 * Opens a Postgres log at `url` (postgres://user:password@host:port/database),
 * in `options.schema` when given. Throws when the server cannot be reached
 * within the connect timeout, or at once when the driver cannot start (a url
 * it cannot parse), and refuses a server in recovery (a replica) or a read-only
 * session (card GV21). Call close() when done; an unclosed Db does not keep
 * the process alive.
 */
export function openPostgres(url: string, options: PostgresOptions = {}): Db {
  // The driver reads no certificate file from a url: it sends what it does not
  // know to the server as a setting, which refuses the connection by a name that
  // says nothing of what to do (card GV21's second review).
  if (/[?&]sslrootcert=/i.test(url))
    throw new Error(
      "postgres: sslrootcert in the url is not read; use sslmode=verify-full, and name a CA Node does not already trust in the environment variable NODE_EXTRA_CA_CERTS (docs/postgres.md)",
    );
  const timeoutMs = options.timeoutMs ?? POSTGRES_TIMEOUT_MS;
  const connectTimeoutMs = options.connectTimeoutMs ?? POSTGRES_CONNECT_TIMEOUT_MS;
  // The client's backstop: the server cancels at timeoutMs, so this fires only
  // when nothing answers at all.
  const backstopMs = timeoutMs + Math.min(timeoutMs, 5000);
  // A call that may have to connect again waits that much longer, so an outage
  // is the worker's answer, which says why, and the backstop is for silence.
  const reconnectMs =
    options.reconnectMs ?? Math.min(connectTimeoutMs, timeoutMs, POSTGRES_RECONNECT_MS);
  const settleMs = Math.min(timeoutMs, POSTGRES_SETTLE_MS);
  const settings: WorkerSettings = {
    connectTimeoutMs,
    reconnectMs,
    connection: {
      statement_timeout: String(timeoutMs),
      idle_in_transaction_session_timeout: String(timeoutMs),
      ...(options.schema ? { search_path: options.schema } : {}),
      ...(options.durability === "normal" ? { synchronous_commit: "off" } : {}),
    },
    ...(options.pooler === undefined ? {} : { pooler: options.pooler }),
  };
  /** The worker of now: its channel, the flag it raises, and whether it has yet to answer anything. */
  interface Channel {
    worker: Worker;
    port: MessagePort;
    signal: Int32Array;
    fresh: boolean;
  }
  let channel: Channel | undefined;
  /** Starts a worker: the handle's first, or (`again`) one in place of a worker given up on. */
  const start = (again: boolean): Channel => {
    const flag = new SharedArrayBuffer(4);
    const { port1, port2 } = new MessageChannel();
    const worker = new Worker(new URL("./postgres-worker.ts", import.meta.url), {
      workerData: { url, flag, port: port2, settings, again, namesMax: NAMES_MAX },
      transferList: [port2],
    });
    worker.unref();
    port1.unref();
    const c: Channel = { worker, port: port1, signal: new Int32Array(flag), fresh: again };
    // A worker that ended between two calls is replaced by the next one; one
    // that failed while a call waited has answered it (postgres-worker.ts die).
    worker.on("error", () => {});
    worker.on("exit", () => {
      if (channel === c) channel = undefined;
    });
    return c;
  };
  channel = start(false);
  // Card GV55: the last request's number, over every worker of the handle.
  let asked = 0;
  // Card GV21's second review: the sessions this handle has had (Db.session),
  // and the worker and connection the last answer came from.
  let sessions = 0;
  let from: { channel: Channel; session: number } | undefined;
  let closed: string | undefined;
  const wire: PostgresWire = {
    ...{ roundTrips: 0, statements: 0, prefetchHits: 0, prefetchUnused: 0, plansKept: 0 },
    // Card GV59d5: a pooler that is declared never sees a name.
    unnamed: options.pooler === "transaction",
  };

  /** Ends the worker of now, its connections with it. */
  const shut = () => {
    const c = channel;
    channel = undefined;
    if (c === undefined) return;
    void c.worker.terminate();
    c.port.close();
  };

  // Card GV21: whether a session setting was changed by hand (a SET outside
  // a transaction), which a new session would not carry: such a handle closes
  // on a lost connection instead of connecting again.
  let sessionChanged = false;
  // The transaction a lost connection broke, refusing every later statement
  // of it until it ends.
  let broken: string | undefined;
  // Card GV21's third review: a commit whose answer was lost may still be
  // running on the server, which holds the log's lock until it ends. Until this
  // handle has held that lock again, what it reads of the log may be the log
  // before that commit, and a caller told to look first would find nothing and
  // act a second time.
  let unsettled = false;

  /** The error of a batch whose connection was lost; `sent`, whether it was on its way by then. */
  const lost = (req: Request & { op: "batch" }, cause: string, sent: boolean) => {
    // A begin that was lost opened nothing: its rollback has nothing to send.
    if (transactions.active() || req.begins === true) broken = cause;
    const doubt = sent && mayHaveCommitted(req);
    if (doubt) unsettled = true;
    return new DbConnectionLostError(
      `postgres: ${cause}${doubt ? "; what was sent may have been applied: whether it committed is not known" : ""}`,
      doubt,
    );
  };

  /** The error of a lost batch; a session changed by hand is not made again, so the handle ends with it. */
  const gone = (req: Request & { op: "batch" }, cause: string, sent: boolean) => {
    const e = lost(req, cause, sent);
    if (!sessionChanged) return e;
    closed = cause;
    shut();
    return new DbConnectionLostError(`${e.message}; the Db is closed`, e.in_doubt);
  };

  const post = (req: Request, wait: number): Response & { ok: true } => {
    if (closed) throw new Error(`postgres Db is closed: ${closed}`);
    const what =
      req.op === "batch" ? (req.items.at(-1)?.sql ?? "an empty batch").slice(0, 200) : req.op;
    channel ??= start(true);
    const asking = channel;
    const { port, signal, fresh } = asking;
    asking.fresh = false;
    const n = ++asked;
    Atomics.store(signal, 0, 0);
    // A session changed by hand is not replaced, whenever its loss is heard of
    // (a pooler's is replaced by its nature, and the snapshot's has its own).
    const pinned =
      req.op === "batch" && sessionChanged && req.conn === undefined && !options.pooler;
    port.postMessage({ ...req, ...(pinned ? { pinned } : {}), n } satisfies Request & Numbered);
    if (req.op === "batch") {
      wire.roundTrips++;
      wire.statements += req.items.length;
    }
    // A worker just started may be slow to begin on a loaded machine.
    if (!answered(signal, fresh ? wait + connectTimeoutMs : wait)) {
      // Nothing answered: the worker, and the connection it holds, are given up.
      shut();
      const silence = `no answer within ${wait} ms to ${what}`;
      if (req.op === "batch") {
        const e = gone(req, silence, true);
        // A changed session's silence is a timeout that ended the handle, as before the
        // card, unless a commit is in doubt, which its caller must hear.
        if (e.in_doubt || closed === undefined) throw e;
      }
      closed = silence;
      throw new DbTimeoutError(`postgres: ${silence}; the Db is closed`);
    }
    const res = receiveMessageOnPort(port)?.message as (Response & Numbered) | undefined;
    if (res?.n !== n) {
      // Card GV55: nothing this worker answers from here on can be told to be
      // the answer to what was asked: it is given up, its connections with
      // it, and the call is one whose answer was lost.
      shut();
      const slip =
        res === undefined
          ? `the Postgres worker raised its flag with no answer to request ${n}`
          : `the Postgres worker answered request ${res.n} when request ${n} was asked`;
      if (req.op === "batch") throw gone(req, slip, true);
      closed = `${slip}; request ${n} was sent and may have been applied`;
      throw new Error(`postgres: ${closed}; the Db is closed`);
    }
    if (res.ok) {
      const { session } = res;
      wire.plansKept += res.reused ?? 0;
      if (session !== undefined && (from?.channel !== asking || from.session !== session)) {
        from = { channel: asking, session };
        sessions++;
      }
      return res;
    }
    if (req.op === "batch" && (res.fatal || res.lost === true)) {
      // A worker that failed whole goes; the next call starts another.
      if (res.fatal) shut();
      throw gone(req, res.message, res.fatal || res.sent === true);
    }
    if (res.fatal || res.lost === true) {
      closed = res.message;
      shut();
      throw Object.assign(new Error(`postgres: ${res.message}; the Db is closed`), {
        code: res.code,
      });
    }
    throw Object.assign(new Error(res.message), { code: res.code });
  };

  /** A statement's failure as the error thrown: the server's timeout, or the failure itself. */
  const failureOf = (r: StatementResult & { ok: false }, elapsed: number, sql: string): Error => {
    if (isServerTimeout(r.code, elapsed, timeoutMs))
      return new DbTimeoutError(`postgres: the server cancelled ${sql} after ${timeoutMs} ms`);
    return Object.assign(new Error(r.message), { code: r.code });
  };

  // Card GV6: while a snapshot is open every statement runs on the worker's
  // second connection, inside its read-only transaction, one at a time.
  let snapping = false;
  // Card GV21: whether a transaction begun by hand is open (`exec("BEGIN ...")`,
  // a check's read-only snapshot): its statements run on the connection that
  // began it, or not at all.
  let byHand = false;

  /** The error while the server still works on a commit whose answer was lost. */
  const stillWorking = () =>
    new DbConnectionLostError(
      `postgres: the server has not finished an earlier commit whose answer was lost, or another writer holds the log's lock: not taken within ${settleMs} ms; nothing of this call ran`,
      false,
      true,
    );

  /**
   * Waits, once, until every commit of this handle whose answer was lost has
   * ended, by taking the log's lock and letting it go: at most `settleMs`, and
   * the call fails if it does not come free. A server that ended
   * the session, or restarted, has let the lock go with the outcome decided.
   */
  const settle = () => {
    if (!unsettled) return;
    let r: StatementResult | undefined;
    try {
      r = post(
        {
          op: "batch",
          items: [{ kind: "exec", sql: `${postgresBoundedBegin(settleMs)}; COMMIT` }],
          begins: true,
          ends: true,
        },
        backstopMs + reconnectMs,
      ).results[0];
    } catch (e) {
      broken = undefined;
      // This call has committed nothing, whatever became of the wait.
      throw e instanceof DbConnectionLostError ? new DbConnectionLostError(e.message) : e;
    }
    if (r?.ok !== true) {
      // The begin opened a transaction before the lock timed out; it is ended.
      post(
        { op: "batch", items: [{ kind: "exec", sql: "ROLLBACK" }], within: true, ends: true },
        backstopMs,
      );
      throw r?.code === "55P03" || r?.code === "57014"
        ? stillWorking()
        : Object.assign(new Error(r?.message), { code: r?.code });
    }
    unsettled = false;
  };

  /** One statement on the snapshot's connection, or outside any transaction: one round trip. */
  const single = (item: Item, conn?: Conn): StatementResult & { ok: true } => {
    const started = performance.now();
    const begins = conn === undefined && !byHand && BEGINS.test(item.sql) && !ENDS.test(item.sql);
    const ends = conn === undefined && byHand && ENDS.test(item.sql);
    // Inside a snapshot, or a transaction begun by hand, a statement runs in
    // its transaction or not at all.
    const within = snapping || byHand;
    if (!within) settle();
    if (begins) byHand = true;
    if (ends) byHand = false;
    let res: Response & { ok: true };
    try {
      res = post(
        {
          op: "batch",
          items: [item],
          ...(conn ? { conn } : {}),
          ...(begins ? { begins } : {}),
          ...(within ? { within } : {}),
          ...(ends ? { ends } : {}),
        },
        within ? backstopMs : backstopMs + reconnectMs,
      );
    } catch (e) {
      // A begin whose connection was lost opened nothing.
      if (begins && e instanceof DbConnectionLostError) byHand = false;
      throw e;
    }
    const r = res.results[0];
    if (r === undefined) throw new Error("postgres worker answered no statement");
    if (!r.ok) throw failureOf(r, performance.now() - started, item.sql);
    return r;
  };

  // Card GV21: the statements held inside the outermost transaction, the
  // prefetched answers kept for it, and the prefetches waiting for the next
  // begin.
  let held: Held[] = [];
  let kept = new Map<string, StatementResult & { ok: true }>();
  let keptReads = new Map<string, readonly string[]>();
  let forNextBegin: Prefetch[] = [];
  /** The texts the transaction's caller said it would ask inside it (Prefetch.later, card GV59g). */
  let later = new Set<string>();

  /** Voids every answer kept or held that reads `table` (every one, for undefined). */
  const voidReads = (table: string | undefined) => {
    for (const [key, reads] of keptReads)
      if (table === undefined || reads.includes(table)) {
        kept.delete(key);
        keptReads.delete(key);
        wire.prefetchUnused++;
      }
    for (const h of held)
      if (h.prefetch && (table === undefined || h.prefetch.reads.includes(table)))
        h.prefetch.void = true;
  };

  const forget = () => {
    wire.prefetchUnused += kept.size;
    held = [];
    kept = new Map();
    keptReads = new Map();
  };

  /** Whether each parameter is sent with no type of its own: a string, a number or a null. */
  const isUntyped = (params: readonly Param[]) =>
    params.every((v) => v === null || typeof v === "string" || typeof v === "number");

  const nameLost = (r: StatementResult & { ok: false }) =>
    NAME_LOST.has(r.code ?? "") ? new NameLostError(r.message) : undefined;

  /** A prefetched read as a held statement; `first`, whether it goes with the begin, where one may have a name (card GV59d5). */
  const prefetchItem = (p: Prefetch, first = false): Held => {
    const sql = textOf(p.sql);
    const named = first && p.kept === true && !wire.unnamed && isUntyped(p.params);
    return {
      item: {
        ...{ kind: "query", sql, params: [...p.params] },
        ...(named ? { name: statementName(sql) } : {}),
      },
      prefetch: {
        key: keyOf(p.sql, p.params),
        reads: p.reads.map((t) => t.toLowerCase()),
        void: false,
      },
    };
  };

  /**
   * Sends every statement held, then `last` when given, as one batch; keeps
   * the prefetched answers, fills the held runs' answers, and returns
   * `last`'s answer. The first failure is thrown (the transaction is then
   * aborted on the server; it rolls back).
   */
  const flush = (
    last?: Held,
    flags: { begins?: boolean; ends?: boolean } = {},
    lead?: Held,
  ): (StatementResult & { ok: true }) | undefined => {
    if (broken !== undefined) throw new DbConnectionLostError(`postgres: ${broken}`);
    const batch = [
      ...(lead === undefined ? [] : [lead]),
      ...held,
      ...(last === undefined ? [] : [last]),
    ];
    held = [];
    if (batch.length === 0) return undefined;
    const started = performance.now();
    const res = post(
      {
        op: "batch",
        items: batch.map((h) => h.item),
        ...(flags.begins ? { begins: true } : { within: true }),
        ...(flags.ends ? { ends: true } : {}),
      },
      flags.begins ? backstopMs + reconnectMs : backstopMs,
    );
    let failed: Error | undefined;
    let answer: (StatementResult & { ok: true }) | undefined;
    batch.forEach((h, i) => {
      const r = res.results[i];
      if (failed !== undefined) return;
      if (r === undefined) {
        failed = new Error("postgres worker answered too few statements");
        return;
      }
      if (!r.ok) {
        failed = h.failure?.(r) ?? failureOf(r, performance.now() - started, h.item.sql);
        return;
      }
      if (h.commit && /^ROLLBACK/i.test(r.command ?? "")) {
        failed = new Error(
          "postgres: the transaction had failed, and the server rolled it back at COMMIT",
        );
        return;
      }
      if (h.prefetch && !h.prefetch.void) {
        kept.set(h.prefetch.key, r);
        keptReads.set(h.prefetch.key, h.prefetch.reads);
      }
      if (h.run) h.run.result = { changes: r.changes };
      if (h === last || (last === undefined && h === lead)) answer = r;
    });
    if (failed !== undefined) {
      forget();
      throw failed;
    }
    return answer;
  };

  /** The outermost begin, sent at once with the prefetches waiting for it. */
  const begin = (options: TransactionOptions | undefined) => {
    const asked = lockWaitOf(options, Math.max(1, timeoutMs - 1));
    // While a commit whose answer was lost may hold the lock, no call waits for
    // it longer than settle does.
    const settling = unsettled && (asked === undefined || asked > settleMs);
    const wait = settling ? settleMs : asked;
    const text = wait === undefined ? POSTGRES_BEGIN : postgresBoundedBegin(wait);
    const waiting = forNextBegin;
    forNextBegin = [];
    forget();
    broken = undefined;
    later = new Set(waiting.flatMap((p) => (p.later === true ? [textOf(p.sql)] : [])));
    // The begin goes first, so the prefetches run under the lock.
    held = waiting
      .filter((p) => p.later !== true)
      .map((p) => {
        const h = prefetchItem(p, true);
        if (h.item.kind === "query" && h.item.name !== undefined) h.failure = nameLost;
        return h;
      });
    const lead: Held = {
      item: { kind: "exec", sql: text },
      // Card GV7: the lock not taken in the bound; card GV21: or not while a
      // commit whose answer was lost may hold it.
      failure: (r) =>
        settling && (r.code === "55P03" || r.code === "57014")
          ? stillWorking()
          : r.code !== "55P03" || wait === undefined
            ? undefined
            : new DbLockWaitError(
                `postgres: the log's lock was not taken within ${Math.max(1, wait)} ms`,
              ),
    };
    const started = performance.now();
    try {
      flush(undefined, { begins: true }, lead);
    } catch (e) {
      if (!(e instanceof NameLostError)) throw e;
      // Card GV59d5: nothing of the transaction has run but reads. It is
      // undone, and begun once more with no statement named, in what is left
      // of its wait for the lock.
      wire.unnamed = true;
      try {
        flush({ item: { kind: "exec", sql: "ROLLBACK" } }, { ends: true });
      } catch (lostToo) {
        broken = undefined;
        throw lostToo;
      }
      forNextBegin = waiting;
      begin(
        asked === undefined
          ? options
          : { ...options, waitMs: Math.max(1, asked - (performance.now() - started)) },
      );
      return;
    }
    // The lock is this transaction's: every earlier commit has ended.
    unsettled = false;
  };

  // The control statements of nestedTransactions: held, sent with what
  // follows, or (COMMIT, ROLLBACK) sent with what is held.
  const control = (sql: string) => {
    if (/^SAVEPOINT\b|^RELEASE\b/i.test(sql)) {
      if (broken !== undefined) throw new DbConnectionLostError(`postgres: ${broken}`);
      // Card GV59g: a savepoint still held when it is let go was never needed.
      // What was written since goes in one batch with what follows, and if any of
      // it fails nobody can go back to that savepoint any more, with it or without.
      const opened = /^RELEASE\b/i.test(sql)
        ? held.findLastIndex(
            (h) => h.item.sql === sql.replace(/^RELEASE(?: SAVEPOINT)?/i, "SAVEPOINT"),
          )
        : -1;
      if (opened >= 0) held.splice(opened, 1);
      else held.push({ item: { kind: "exec", sql } });
      return;
    }
    if (sql === "COMMIT") {
      try {
        flush({ item: { kind: "exec", sql }, commit: true }, { ends: true });
      } finally {
        forget();
      }
      return;
    }
    if (sql === "ROLLBACK") {
      // What is held never ran; a transaction a lost connection broke is gone.
      held = [];
      forget();
      if (broken !== undefined) {
        broken = undefined;
        return;
      }
      flush({ item: { kind: "exec", sql } }, { ends: true });
      return;
    }
    // ROLLBACK TO a savepoint: sent with what is held, in order.
    flush({ item: { kind: "exec", sql } });
    voidReads(undefined);
  };
  const transactions = nestedTransactions(control, begin);

  const exec = (sql: string) => {
    if (snapping) {
      single({ kind: "exec", sql }, "snapshot");
      return;
    }
    if (!transactions.active()) {
      forNextBegin = [];
      // A session setting changed by hand would not survive a new connection.
      const sets = /(?:^|;)\s*SET\s+(?!LOCAL\b)/i.test(sql);
      single({ kind: "exec", sql });
      // Only once the server took it: a SET that failed changed nothing.
      if (sets) sessionChanged = true;
      return;
    }
    voidReads(undefined);
    flush({ item: { kind: "exec", sql } });
  };

  try {
    post({ op: "connect" }, connectTimeoutMs);
  } catch (e) {
    closed ??= "the connection failed";
    shut();
    throw e;
  }

  // Card GV50, item 8: each SQL text's placeholder rewrite, kept per handle in
  // a bounded least recently used cache (statement-cache.ts); a text the
  // rewrite refuses throws on every prepare, as before, and is never kept.
  const rewrites = new StatementCache<string>();
  function textOf(sql: string): string {
    return rewrites.get(sql, () => rewritePlaceholders(sql));
  }

  /**
   * A read its transaction's begin announced (Prefetch.later), under its name:
   * sent after a savepoint, whose release goes with what follows, so a name the
   * session turns out not to have is undone alone and the read sent unnamed.
   */
  const readNamed = (
    text: string,
    params: Param[],
  ): (StatementResult & { ok: true }) | undefined => {
    held.push({ item: { kind: "exec", sql: `SAVEPOINT ${NAMED_READ}` } });
    const item: Item = { kind: "query", sql: text, params, name: statementName(text) };
    try {
      const r = flush({ item, failure: nameLost });
      held.push({ item: { kind: "exec", sql: `RELEASE ${NAMED_READ}` } });
      return r;
    } catch (e) {
      if (!(e instanceof NameLostError)) throw e;
      wire.unnamed = true;
      held.push({
        item: { kind: "exec", sql: `ROLLBACK TO ${NAMED_READ}; RELEASE ${NAMED_READ}` },
      });
      return flush({ item: { kind: "query", sql: text, params } });
    }
  };

  /**
   * A statement whose rows are asked for. Inside the outermost transaction: a
   * prefetched answer, else sent with what is held; one that writes `table`
   * (INSERT, UPDATE or DELETE with RETURNING) voids what was sent ahead over it.
   */
  const read = (
    sql: string,
    text: string,
    params: Param[],
    table: string | undefined | null,
  ): StatementResult & { ok: true } => {
    if (snapping) return single({ kind: "query", sql: text, params }, "snapshot");
    if (!transactions.active()) {
      forNextBegin = [];
      return single({ kind: "query", sql: text, params });
    }
    if (table !== null) voidReads(table);
    else {
      const found = kept.get(keyOf(sql, params));
      if (found !== undefined) {
        wire.prefetchHits++;
        return found;
      }
    }
    const named = table === null && !wire.unnamed && later.has(text) && isUntyped(params);
    const r = named
      ? readNamed(text, params)
      : flush({ item: { kind: "query", sql: text, params } });
    if (r === undefined) throw new Error("postgres worker answered no statement");
    return r;
  };

  const handle: Db = {
    dialect: "postgres",
    exec,
    prepare(sql): Statement {
      const text = textOf(sql);
      const table = writtenTable(sql);
      return {
        run: (...p: Param[]) => {
          if (snapping || !transactions.active()) {
            if (!snapping) forNextBegin = [];
            return {
              changes: single(
                { kind: "query", sql: text, params: p },
                snapping ? "snapshot" : undefined,
              ).changes,
            };
          }
          if (broken !== undefined) throw new DbConnectionLostError(`postgres: ${broken}`);
          if (table !== null) voidReads(table);
          const h: Held = { item: { kind: "query", sql: text, params: p }, run: {} };
          held.push(h);
          if (held.length >= HELD_MAX) flush();
          return {
            get changes() {
              if (h.run?.result === undefined) flush();
              return h.run?.result?.changes ?? 0;
            },
          };
        },
        get: (...p: Param[]) => read(sql, text, p, table).rows[0],
        all: (...p: Param[]) => read(sql, text, p, table).rows,
      };
    },
    transaction: (fn, options) => {
      if (snapping)
        throw new SnapshotUseError("Db.transaction inside Db.snapshot: a snapshot is read only");
      return transactions(fn, options);
    },
    prefetch(reads) {
      if (snapping || reads.length === 0) return;
      if (!transactions.active()) {
        forNextBegin = [...forNextBegin, ...reads];
        return;
      }
      if (broken !== undefined) return;
      held.push(...reads.filter((p) => p.later !== true).map((p) => prefetchItem(p)));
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
        single({ kind: "query", sql: "SELECT current_setting('search_path') AS p", params: [] })
          .rows[0]?.p ?? "public",
      );
      try {
        single({ kind: "exec", sql: snapshotBegin(path) }, "snapshot");
      } catch (e) {
        // A begin of several statements may fail after BEGIN opened the
        // transaction; close it, or the next snapshot would fail too.
        try {
          if (!closed) single({ kind: "exec", sql: "ROLLBACK" }, "snapshot");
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
        // A connection lost meanwhile throws, and the next snapshot connects again.
        single({ kind: "exec", sql: "COMMIT" }, "snapshot");
      }
    },
    session: () => sessions,
    ended: () => closed,
    close() {
      if (closed) return;
      rewrites.clear();
      try {
        // No worker, no connection to end: one given up on took it along. The
        // worker ends what does not answer after five seconds.
        if (channel !== undefined) post({ op: "close" }, Math.max(backstopMs, CLOSE_MS));
      } finally {
        closed = "close() was called";
        shut();
      }
    },
  };
  registerStatementCache(handle, rewrites as StatementCache<unknown>);
  wires.set(handle, () => ({ ...wire }));
  return handle;
}
