// The worker thread behind openPostgres (postgres.ts, ADR 0024). It holds one
// postgres.js connection and answers one request at a time: it posts the reply
// on its port, then raises the shared flag the main thread waits on with
// Atomics.wait, which then takes the reply with receiveMessageOnPort. The
// reply carries its request's number (card GV55), and the main thread takes no
// other: this thread may be preempted between raising the flag and notifying,
// and its notify then wakes the main thread's sleep on the next request.
//
// The connection is pinned: once it has been established, losing it is fatal
// and every later request is refused, because postgres.js would otherwise
// reconnect a fresh session in the middle of a transaction, without the BEGIN,
// the advisory lock or the session's settings (review finding P2-1). A failure
// to start, an uncaught error or an exit is reported to the request in flight
// at once rather than left to the main thread's timeout (P2-2).
//
// Card GV6: a request marked `conn: "snapshot"` runs on a second connection,
// made with the same settings on the first such request (a handle that never
// takes a snapshot holds one connection) and ended with the first at close;
// it holds the read snapshot's REPEATABLE READ READ ONLY transaction
// (postgres.ts), and losing it is fatal as losing the first is.
import { type MessagePort, workerData } from "node:worker_threads";
import type Postgres from "postgres";
import type { Numbered, Request, Response, WorkerSettings } from "./postgres.ts";

const { url, flag, port, settings } = workerData as {
  url: string;
  flag: SharedArrayBuffer;
  port: MessagePort;
  settings: WorkerSettings;
};
const signal = new Int32Array(flag);

type Sql = Postgres.Sql<{ bigint: bigint; numeric: number | bigint | string }>;

let sql: Sql | undefined;
let fatal: string | undefined;
let connected = false;
let closing = false;
// The number of the request not yet answered (card GV55).
let inFlight: number | undefined;
// Whether a transaction is open, and when the last answer went out: a session
// the server ends while idle in a transaction is named as such (P2-11).
let inTransaction = false;
let lastReply = Date.now();
const idleMs = Number(settings.connection.idle_in_transaction_session_timeout ?? 0);

const message = (e: unknown) => String((e as { message?: unknown })?.message ?? e);

/** Answers request `n`, once: an answer to any other than the one in flight is dropped. */
function reply(n: number, res: Response): void {
  if (inFlight !== n) return;
  inFlight = undefined;
  lastReply = Date.now();
  port.postMessage({ ...res, n } satisfies Response & Numbered);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
}

function die(cause: string): void {
  fatal ??= cause;
  if (inFlight !== undefined)
    reply(inFlight, {
      ok: false,
      message: fatal,
      code: "ENGRAM_CONNECTION_LOST",
      fatal: true,
    });
}

/** Why the session is gone: idle in a transaction past the server's timeout, or lost. */
function lostCause(sqlstate?: string, detail?: string): string {
  const idled = inTransaction && idleMs > 0 && Date.now() - lastReply >= idleMs;
  if (sqlstate === "25P03" || idled) {
    return `the session was idle in a transaction for more than ${idleMs} ms, and the server ended it (idle_in_transaction_session_timeout)`;
  }
  return `the connection to Postgres was lost${detail ? `: ${detail}` : ""}`;
}

process.on("uncaughtException", (e) => die(`the Postgres worker failed: ${message(e)}`));
process.on("unhandledRejection", (e) => die(`the Postgres worker failed: ${message(e)}`));
process.on("exit", () => die("the Postgres worker exited"));

// An error that means the session is gone: the driver's own connection
// errors, and Postgres's admin shutdown (57P), connection exception (08) and
// idle-in-transaction timeout (25P03) codes.
const LOST = /^(CONNECTION_|57P|08|25P03$)/;

function numeric(x: string): bigint | number | string {
  if (/^-?\d+$/.test(x)) return BigInt(x);
  const n = Number(x);
  const trimmed = x.includes(".") ? x.replace(/0+$/, "").replace(/\.$/, "") : x;
  return String(n) === trimmed || Number.isNaN(n) ? n : x;
}

// Card GV6: the snapshot's connection, made on its first request with the
// same settings; it is pinned as the first is, and losing it closes the Db.
let snapshotSql: Sql | undefined;
let snapshotUsed = false;
let client: ((onclose: () => void) => Sql) | undefined;

try {
  const { default: postgres } = await import("postgres");
  client = (onclose) => postgres(url, options(postgres, onclose));
  sql = client(() => {
    if (connected && !closing) die(lostCause());
  });
} catch (e) {
  fatal = `could not start the Postgres driver: ${message(e)}`;
}

function options(postgres: typeof Postgres, onclose: () => void) {
  return {
    max: 1,
    idle_timeout: 0,
    max_lifetime: null,
    connect_timeout: Math.max(1, Math.ceil(settings.connectTimeoutMs / 1000)),
    onnotice: () => {},
    onclose,
    types: {
      bigint: postgres.BigInt,
      // numeric (sum, avg): a bigint for an integer (a number when safe, see
      // value()), a number for a fraction a number holds exactly, and the
      // exact text otherwise (P2-12).
      numeric: {
        to: 1700,
        from: [1700],
        serialize: (x: unknown) => String(x),
        parse: numeric,
      },
    },
    connection: settings.connection,
  };
}

// Rows cross to the main thread by structured clone. An int8 or an integral
// numeric arrives as a number when it is a safe integer, as node:sqlite returns
// it, and as a bigint otherwise; a boolean as 1 or 0, as SQLite has no
// boolean; a bytea as a Uint8Array, as a SQLite blob does.
function value(v: unknown): unknown {
  if (typeof v === "bigint") return Number.isSafeInteger(Number(v)) ? Number(v) : v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof Uint8Array) return new Uint8Array(v);
  return v;
}

// Card GV55: the result may begin with holes. postgres.js 3.4.9 counts the
// rows it places in a counter it sets back only when a command completes, so
// after a statement that failed with some rows already sent the next one's
// rows start that far in. `filter` leaves the holes out, `map` keeps them.
function rows(result: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  return result
    .filter(() => true)
    .map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, value(v)])));
}

/**
 * Card GV55: a query's answer, if it has as many rows as the server counted.
 * A statement that returns columns is counted by its rows (a SELECT, or a
 * write with RETURNING); one without (a plain write, CREATE TABLE AS) by what
 * it changed, and one the server does not count (SHOW, EXPLAIN) cannot be
 * checked. A difference is a fault in the driver, and the handle closes. One
 * legitimate statement differs too, and would close a healthy handle: an
 * INSERT with RETURNING that a rule (CREATE RULE) turns into an UPDATE, whose
 * rows come back under the INSERT's own count. Engram creates no rules.
 */
function answerOf(result: Postgres.RowList<Postgres.Row[]>): Response {
  const got = rows(result);
  const { count } = result;
  if ((result.columns?.length ?? 0) > 0 && typeof count === "number" && got.length !== count) {
    fatal = `the driver gave ${got.length} rows where the server counted ${count}; the statement itself ran`;
    return { ok: false, message: fatal, code: undefined, fatal: true };
  }
  return { ok: true, rows: got, changes: count ?? 0 };
}

async function answer(db: Sql, req: Request): Promise<Response> {
  switch (req.op) {
    case "connect":
      await db.unsafe("SELECT 1");
      connected = true;
      return { ok: true, rows: [], changes: 0 };
    case "exec":
      if (/^\s*BEGIN\b/i.test(req.sql)) inTransaction = true;
      if (/^\s*(COMMIT|ROLLBACK)\s*$/i.test(req.sql)) inTransaction = false;
      await db.unsafe(req.sql).simple();
      return { ok: true, rows: [], changes: 0 };
    case "query":
      return answerOf(await db.unsafe(req.sql, req.params as never[]));
    case "close":
      closing = true;
      await Promise.all([db.end({ timeout: 5 }), snapshotSql?.end({ timeout: 5 })]);
      return { ok: true, rows: [], changes: 0 };
  }
}

/** The connection a request runs on: the snapshot's (card GV6), made on its first use, or the writing one. */
function connectionFor(req: Request, main: Sql): Sql {
  if (!("conn" in req) || req.conn !== "snapshot") return main;
  if (snapshotSql === undefined) {
    if (client === undefined) throw new Error("no driver");
    snapshotSql = client(() => {
      if (snapshotUsed && !closing) die(lostCause());
    });
  }
  snapshotUsed = true;
  return snapshotSql;
}

port.on("message", (req: Request & Numbered) => {
  const { n } = req;
  inFlight = n;
  if (fatal || !sql) {
    reply(n, {
      ok: false,
      message: fatal ?? "no driver",
      code: "ENGRAM_CONNECTION_LOST",
      fatal: true,
    });
    return;
  }
  const snapshot = "conn" in req && req.conn === "snapshot";
  const run = snapshot
    ? (async () => {
        const db = connectionFor(req, sql as Sql);
        if (req.op === "exec") await db.unsafe(req.sql).simple();
        if (req.op === "query") return answerOf(await db.unsafe(req.sql, req.params as never[]));
        return { ok: true, rows: [], changes: 0 } as Response;
      })()
    : answer(sql, req);
  run.then(
    (res) => reply(n, res),
    (e: unknown) => {
      if (inFlight !== n) return;
      const code = (e as { code?: unknown })?.code;
      const sqlstate = typeof code === "string" ? code : undefined;
      if (connected && sqlstate && LOST.test(sqlstate)) {
        die(lostCause(sqlstate, message(e)));
        return;
      }
      reply(n, { ok: false, message: message(e), code: sqlstate, fatal: false });
    },
  );
});
