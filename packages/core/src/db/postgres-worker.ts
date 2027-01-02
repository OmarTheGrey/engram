// The worker thread behind openPostgres (postgres.ts, ADR 0024). It holds one
// postgres.js connection and answers one request at a time: it posts the reply
// on its port, then raises the shared flag the main thread waits on with
// Atomics.wait, which then takes the reply with receiveMessageOnPort.
//
// Card GV21 (ADR 0024's amendment of 2026-12-25): a request is a batch of
// statements, sent on the connection one after another without waiting for
// each answer, so a batch is one exchange with the server; each statement's
// answer comes back in order. Statements are not prepared under a name
// (postgres.js `prepare: false`, which is also what its `unsafe` does when
// told nothing), so a pooler in transaction mode, which hands each transaction
// to any server connection, works; but for those postgres.ts names (card
// GV59d5, whose rules are there): each is parsed under its name the first time
// a session is asked for it, and bound by it after, in the same one exchange.
//
// What makes that true on the wire (the card's review, which counted it at a
// proxy): postgres.js 3.4.9 describes an unnamed statement that has parameters
// first, and waits for the server's answer before it binds and runs it, so a
// batch of n such statements was 2n exchanges. patches/postgres@3.4.9.patch
// (pnpm's patchedDependencies) changes that one condition, so each statement's
// Parse, Bind and Execute go out together; `max_pipeline` admits a whole
// batch, and the socket's buffer admits its bytes, since the driver stops
// sending at either limit until the server has answered. The guard's count is
// held on the wire by test/bench/guard-round-trips.test.ts, which fails
// without the patch.
//
// Reconnection. A lost connection fails the request in flight, which is
// reported as lost (`lost: true`), and the connection is never used again:
// postgres.js would otherwise reconnect a fresh session in the middle of a
// transaction, without the BEGIN, the advisory lock or the session's settings
// (review finding P2-1). The next request opens a new connection, trying
// again with backoff for the settings' `reconnectMs`, which the main thread's
// wait allows for, so an outage longer than that fails each call and never
// closes the Db; unless it is marked as one in the middle of a transaction
// (`within`), which is refused as lost: that transaction is gone. Every
// connection, the first and each later one, is asked whether it is the head
// (probe below), so a failover never leaves a handle on a replica. A loss after
// the batch was sent says so (`sent`), so the main thread can say when a
// COMMIT's outcome is not known. The main thread decides whether a loss closes
// the Db (postgres.ts). A failure to start, an uncaught error or an exit is
// reported to the request in flight at once rather than left to the main
// thread's timeout (P2-2). A server that goes silent answers nothing, so no
// error comes here: the main thread stops waiting, ends this thread, its
// sockets with it, and starts another (`again`, a worker that begins with no
// connection and makes one for its first request as after any loss).
//
// Card GV6: a request marked `conn: "snapshot"` runs on a second connection,
// made with the same settings on the first such request (a handle that never
// takes a snapshot holds one connection) and ended with the first at close;
// it holds the read snapshot's REPEATABLE READ READ ONLY transaction
// (postgres.ts), and is reconnected as the first is.
//
// Card GV21: under `pooler: "transaction"` (a simulation for tests of a
// pooler in transaction mode) the writing connection is a fresh one for each
// transaction and each statement outside one, ended when it ends, so no
// session state survives from one transaction to the next. Card GV59d5: under
// `pooler: "undeclared"` transactions, and statements outside one, take turns
// on two connections while the names count as the handle's one session's, as
// they would for a client no one told of its pooler.
import { connect as netConnect, type Socket } from "node:net";
import { type MessagePort, workerData } from "node:worker_threads";
import type Postgres from "postgres";
import type {
  Item,
  Numbered,
  Request,
  Response,
  StatementResult,
  WorkerSettings,
} from "./postgres.ts";

const { url, flag, port, settings, again, namesMax } = workerData as {
  url: string;
  flag: SharedArrayBuffer;
  port: MessagePort;
  settings: WorkerSettings;
  /** Whether this worker replaces one the main thread gave up on. */
  again: boolean;
  /** The most statements a session is asked to keep (postgres.ts NAMES_MAX). */
  namesMax: number;
};
const signal = new Int32Array(flag);

type Sql = Postgres.Sql<{ bigint: bigint; numeric: number | bigint | string }>;

let fatal: string | undefined;
let closing = false;
// Whether the handle has connected once: a failure before is a failed open.
let opened = again;
// The number of the request not yet answered (card GV55).
let inFlight: number | undefined;
// Whether a transaction is open, and when the last answer went out: a session
// the server ends while idle in a transaction is named as such (P2-11).
let inTransaction = false;
let lastReply = performance.now();
const idleMs = Number(settings.connection.idle_in_transaction_session_timeout ?? 0);

const message = (e: unknown) => String((e as { message?: unknown })?.message ?? e);

/** Answers request `n`, once: an answer to any other than the one in flight is dropped (card GV55). */
function reply(n: number, res: Response): void {
  if (inFlight !== n) return;
  inFlight = undefined;
  lastReply = performance.now();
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
  const idled = inTransaction && idleMs > 0 && performance.now() - lastReply >= idleMs;
  if (sqlstate === "25P03" || idled) {
    return `the session was idle in a transaction for more than ${idleMs} ms, and the server ended it (idle_in_transaction_session_timeout)`;
  }
  return `the connection to Postgres was lost${detail ? `: ${detail}` : ""}`;
}

// Every query sent here is waited for, so a connection's error no one holds is
// the driver's or the socket's own, on a link given up on: that link is lost,
// the worker is not.
const unheld = (e: unknown) => {
  if (!isLost(e)) die(`the Postgres worker failed: ${message(e)}`);
};
process.on("uncaughtException", unheld);
process.on("unhandledRejection", unheld);
process.on("exit", () => die("the Postgres worker exited"));

// An error that means the session is gone: the driver's own connection
// errors, and Postgres's admin shutdown (57P), connection exception (08) and
// idle-in-transaction timeout (25P03) codes.
const LOST = /^(CONNECTION_|57P|08|25P03$)/;
// A network error the driver passes through from the socket.
const NETWORK = /^(ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|ENOTCONN|ECONNABORTED)$/;

function numeric(x: string): bigint | number | string {
  if (/^-?\d+$/.test(x)) return BigInt(x);
  const n = Number(x);
  const trimmed = x.includes(".") ? x.replace(/0+$/, "").replace(/\.$/, "") : x;
  return String(n) === trimmed || Number.isNaN(n) ? n : x;
}

/** One connection: its client, and whether it is still usable. */
interface Link {
  sql: Sql;
  live: boolean;
}

let client: (() => Link) | undefined;
/** The url's hosts, in its order. */
let hosts: Endpoint[] = [];

try {
  const { default: postgres } = await import("postgres");
  // The url as the driver reads it; making a client connects nothing.
  const { host, port, path } = postgres(url).options as unknown as Hosts;
  hosts = host.map((h, i) => ({ host: h, port: port[i] ?? 5432, ...(path ? { path } : {}) }));
  client = () => {
    const link: Link = { sql: undefined as unknown as Sql, live: true };
    link.sql = postgres(
      url,
      options(postgres, hosts[0] as Endpoint, oneSocket(), () => {
        link.live = false;
        // Every query still waiting on this link fails now (the driver's
        // destroy), so none waits for a connection that will never open.
        void link.sql.end({ timeout: 0 }).catch(() => {});
      }),
    );
    return link;
  };
} catch (e) {
  fatal = `could not start the Postgres driver: ${message(e)}`;
}

/** The hosts of a url as the driver parsed them; one with a path is a local socket. */
interface Hosts {
  host: string[];
  port: number[];
  path?: string | false;
}
interface Endpoint {
  host: string;
  port: number;
  path?: string;
}

/** How many statements the driver may have on their way at once: more than any batch holds (postgres.ts HELD_MAX, and the prefetches beside it). */
const MAX_PIPELINE = 4096;
/** The bytes a socket takes before it asks the driver to wait: a whole batch, so none is split by it. */
const SOCKET_BUFFER = 64 * 1024 * 1024;
/** Seconds a connection is idle before the operating system asks whether the peer is still there. */
const KEEP_ALIVE_S = 15;

// The one of the url's hosts the next connection tries first: past a host that
// turned out to be a replica.
let firstHost = 0;

/** Opens one socket to `host` within `ms`, or rejects with a connection error's code. */
function dial({ host, port, path }: Endpoint, ms: number): Promise<Socket> {
  return new Promise<Socket>((resolve, reject) => {
    const to = path === undefined ? { host, port } : { path };
    // A stream option net passes on, which its types leave out.
    const buffer = { writableHighWaterMark: SOCKET_BUFFER };
    const s = netConnect({ ...to, ...buffer });
    // The driver takes the TLS server name from it.
    (s as Socket & { host?: string }).host = host;
    const timer = setTimeout(() => {
      s.destroy();
      reject(Object.assign(new Error("connect timeout"), { code: "CONNECT_TIMEOUT" }));
    }, ms);
    s.once("connect", () => {
      clearTimeout(timer);
      s.removeListener("error", reject);
      resolve(s);
    });
    s.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}

/**
 * Card GV21: a link's one socket. postgres.js opens a new socket by itself
 * when its connection closes and queries are waiting, and runs them there,
 * outside the transaction that began on the lost one (P2-1); with this
 * factory a link opens exactly one socket (the first host of the url that
 * answers), the second attempt fails as a lost connection, and reconnecting is
 * a new link, made by `connected` below only between transactions. The time
 * to connect is shared by the url's hosts, so one that answers nothing does not
 * keep the next from being tried. The driver is told of one host alone
 * (options below): told of several, it keeps a failed connection's error to
 * itself while it has a host left to turn to, which here it never does, so an
 * attempt the server refused waited out its whole time (the second review).
 */
function oneSocket(): () => Promise<Socket> {
  let made = false;
  return async () => {
    if (made)
      throw Object.assign(new Error("the connection was lost, and this link opens no other"), {
        code: "CONNECTION_CLOSED",
      });
    made = true;
    const within = opened ? settings.reconnectMs : settings.connectTimeoutMs;
    let last: unknown;
    for (let i = 0; i < hosts.length; i++) {
      const n = (firstHost + i) % hosts.length;
      try {
        const s = await dial(hosts[n] as Endpoint, Math.ceil(within / hosts.length));
        firstHost = n;
        return s;
      } catch (e) {
        last = e;
      }
    }
    throw last;
  };
}

function options(
  postgres: typeof Postgres,
  one: Endpoint,
  socket: () => Promise<Socket>,
  onclose: () => void,
) {
  return {
    // Arrays, as the driver's own parser makes them, which its types leave out.
    host: [one.host] as unknown as string,
    port: [one.port] as unknown as number,
    ...(one.path === undefined ? {} : { path: one.path }),
    socket: socket as never,
    max: 1,
    idle_timeout: 0,
    max_lifetime: null,
    // Card GV21: no statement named by the driver, so a pooler in transaction
    // mode works; and a whole batch on its way at once.
    prepare: false,
    // No query of the driver's own: it asked each new connection for its array
    // types, which no statement of the log answers with, one exchange more.
    fetch_types: false,
    max_pipeline: MAX_PIPELINE,
    keep_alive: KEEP_ALIVE_S,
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
// rows start that far in: the holes are left out. The driver made the rows for
// this answer alone, so what has to change in one is changed in place (card
// GV59g: a guard's fetch gives some hundred rows, and few values change).
function rows(result: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const r of result) {
    if (r === undefined) continue;
    for (const k in r) {
      const v = r[k];
      if (typeof v !== "string" && typeof v !== "number" && v !== null) r[k] = value(v);
    }
    out.push(r);
  }
  return out;
}

/**
 * Card GV55: says that a result has not as many rows as the server counted,
 * where the statement returns columns and the server counts it (not a plain
 * write, SHOW or EXPLAIN); undefined when it has, or cannot be checked. A
 * difference is a fault in the driver, and the connection is given up. One
 * legitimate statement differs too, and would lose a healthy connection: an
 * INSERT with RETURNING that a rule (CREATE RULE) turns into an UPDATE, whose
 * rows come back under the INSERT's own count. Engram creates no rules.
 */
function miscounted(
  result: readonly unknown[] & { count?: number | null; columns?: readonly unknown[] | null },
  got: number,
): string | undefined {
  const { count } = result;
  if ((result.columns?.length ?? 0) === 0 || typeof count !== "number" || got === count)
    return undefined;
  return `the driver gave ${got} rows where the server counted ${count}; the statement itself ran`;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The waits between attempts to connect again, in milliseconds (card GV21). */
const BACKOFF_MS = [0, 50, 100, 200, 400, 800, 1600, 3200];

/** The code of a connection to a server that is not the log's head. */
const NOT_HEAD = "ENGRAM_NOT_HEAD";
const codeOf = (e: unknown): string | undefined => {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
};

/**
 * Card GV21: asks a new connection whether it is the log's head: a log is
 * written and read only there, never on a replica or in a read-only session
 * (ADR 0072 decision 14). Asked on every connection, so a failover that leaves
 * the url on a standby is refused until it is promoted.
 */
async function probe(link: Link): Promise<void> {
  const [row] = (await link.sql.unsafe(
    "SELECT pg_is_in_recovery() AS recovery, current_setting('transaction_read_only') AS ro",
  )) as unknown as { recovery?: unknown; ro?: unknown }[];
  if (row?.recovery === true || String(row?.ro) === "on")
    throw Object.assign(
      new Error(
        "the server is a replica in recovery, or the session is read only; an Engram log is written and read only at its head, never on a replica (ADR 0072 decision 14)",
      ),
      { code: NOT_HEAD },
    );
}

/** `work`, or a connect timeout once `ms` have passed. */
async function inTime<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(Object.assign(new Error("connect timeout"), { code: "CONNECT_TIMEOUT" })),
          ms,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Whether another attempt may succeed where this one failed: the server away, full, starting, or not yet the head. */
function mayRecover(e: unknown): boolean {
  const code = codeOf(e);
  return isLost(e) || code === NOT_HEAD || code === "CONNECT_TIMEOUT" || code === "53300";
}

/**
 * A usable connection to the log's head, connecting again when `link` is gone
 * or absent. A reconnection is tried with backoff for `reconnectMs`; the open
 * (`first`) once, and once more per further host of the url whose server was
 * no head. Throws the last failure that says why (a server that refuses, not
 * the attempt the time ran out on).
 */
async function connected(link: Link | undefined, first = false): Promise<Link> {
  if (link?.live) return link;
  if (client === undefined) throw new Error("no driver");
  if (link !== undefined) void link.sql.end({ timeout: 0 }).catch(() => {});
  const deadline = performance.now() + (first ? settings.connectTimeoutMs : settings.reconnectMs);
  let why: unknown;
  for (let i = 0; ; i++) {
    const fresh = client();
    try {
      await inTime(probe(fresh), Math.max(1, deadline - performance.now()));
      return fresh;
    } catch (e) {
      void fresh.sql.end({ timeout: 0 }).catch(() => {});
      if (codeOf(e) !== "CONNECT_TIMEOUT" || why === undefined) why = e;
      // A replica, or a host that took the connection and then said nothing:
      // the next attempt starts at the next host.
      if (codeOf(e) === NOT_HEAD || codeOf(e) === "CONNECT_TIMEOUT")
        firstHost = (firstHost + 1) % hosts.length;
      const again = first ? codeOf(e) === NOT_HEAD && i + 1 < hosts.length : mayRecover(e);
      const wait = first ? 0 : (BACKOFF_MS[Math.min(i + 1, BACKOFF_MS.length - 1)] as number);
      if (!again || performance.now() + wait >= deadline)
        throw why instanceof Error ? why : new Error(message(why));
      await sleep(wait);
    }
  }
}

// The writing connection (made at connect, again after a loss) and the
// snapshot's (card GV6, made on first use).
let main: Link | undefined;
let snapshot: Link | undefined;
// How many writing connections this worker has made (Db.session); a pooler's are not counted.
let sessions = 0;
// Card GV59d5: the names the writing session has, as far as its client knows,
// and, apart from them, those a failure left in doubt, which are not used again
// on it. The session may hold either, so both count towards the bound.
let names = new Set<string>();
let doubtful = new Set<string>();
// The connections of an undeclared pooler, the next one first.
const pool: Link[] = [];
const POOL = 2;

/** Whether an error says the session is gone. */
function isLost(e: unknown): boolean {
  const code = codeOf(e);
  return code !== undefined && (LOST.test(code) || NETWORK.test(code));
}

/** The options that send a statement under its name, and say whether the session has it: the driver's patch reads them. */
interface Named {
  name: string;
  known: boolean;
}

/** Of a batch's statements, which go under a name (card GV59d5): one the session has, or may still be given. */
function naming(items: readonly Item[]): (Named | undefined)[] {
  const now = new Set(names);
  return items.map((item) => {
    const name = item.kind === "query" ? item.name : undefined;
    if (name === undefined || doubtful.has(name)) return undefined;
    const known = now.has(name);
    if (!known && now.size + doubtful.size >= namesMax) return undefined;
    now.add(name);
    return { name, known };
  });
}

async function runBatch(
  link: Link,
  req: Request & { op: "batch" },
): Promise<{ results: StatementResult[]; reused: number }> {
  const db = link.sql;
  const named = naming(req.items);
  // Issued together, so the driver pipelines them on the one connection.
  const pending = req.items.map((item, i) => {
    if (item.kind === "exec") return db.unsafe(item.sql).simple().execute();
    const under = named[i];
    if (under === undefined) return db.unsafe(item.sql, item.params as never[]).execute();
    const how = { simple: false, ...under } as Postgres.UnsafeQueryOptions;
    return db.unsafe(item.sql, item.params as never[], how).execute();
  });
  const settled = await Promise.allSettled(pending);
  settled.forEach((s, i) => {
    const under = named[i];
    if (under === undefined) return;
    if (s.status === "fulfilled") names.add(under.name);
    // Refused for a failure before it, it was not parsed; failed itself, it may have been.
    else if (codeOf(s.reason) !== "25P02") {
      names.delete(under.name);
      doubtful.add(under.name);
    }
  });
  const out: StatementResult[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled") {
      const result = s.value as unknown as Record<string, unknown>[] & {
        count?: number;
        command?: string;
        columns?: readonly unknown[] | null;
      };
      const got = rows(result);
      const short = miscounted(result, got.length);
      if (short !== undefined) {
        link.live = false;
        throw Object.assign(new Error(short), { lost: true, sent: true });
      }
      out.push({
        ok: true,
        rows: got,
        changes: result.count ?? 0,
        ...(typeof result.command === "string" ? { command: result.command } : {}),
      });
      continue;
    }
    const e = s.reason;
    if (isLost(e)) {
      link.live = false;
      throw Object.assign(new Error(lostCause(codeOf(e), message(e))), { lost: true, sent: true });
    }
    out.push({ ok: false, message: message(e), code: codeOf(e) });
  }
  return { results: out, reused: named.filter((n) => n?.known).length };
}

async function answer(req: Request): Promise<Response> {
  switch (req.op) {
    case "connect": {
      // The first connection is tried once: a server that cannot be reached
      // fails the open at once, as before the card.
      main = await connected(undefined, true);
      opened = true;
      return { ok: true, results: [], session: ++sessions };
    }
    case "batch": {
      const onSnapshot = req.conn === "snapshot";
      const pooled = !onSnapshot && settings.pooler === "transaction";
      const turns = !onSnapshot && settings.pooler === "undeclared";
      let link = onSnapshot ? snapshot : main;
      // A request in the middle of a transaction runs on the connection that
      // began it, or not at all; so does one whose session was changed by hand.
      if ((req.within || req.pinned) && !link?.live)
        throw Object.assign(new Error(lostCause()), { lost: true });
      if (pooled && !req.within) {
        if (main !== undefined) void main.sql.end({ timeout: 0 }).catch(() => {});
        main = undefined;
        link = undefined;
      }
      // The other connection's turn, made when there is none yet.
      if (turns && !req.within) {
        if (main !== undefined) pool.push(main);
        main = pool.length < POOL ? undefined : pool.shift();
        link = main;
      }
      const had = link;
      link = await connected(link);
      if (onSnapshot) snapshot = link;
      else {
        main = link;
        if (link !== had && !pooled && !turns) {
          sessions++;
          names = new Set();
          doubtful = new Set();
        }
      }
      if (req.begins) inTransaction = true;
      try {
        const { results, reused } = await runBatch(link, req);
        return { ok: true, results, reused, ...(onSnapshot ? {} : { session: sessions }) };
      } finally {
        if (req.ends) inTransaction = false;
        // A pooler hands the connection back when the transaction ends, or
        // after a statement outside one.
        if (pooled && (req.ends || (!req.within && !req.begins))) {
          void link.sql.end({ timeout: 0 }).catch(() => {});
          main = undefined;
        }
      }
    }
    case "close":
      closing = true;
      await Promise.all([main, snapshot, ...pool].map((l) => l?.sql.end({ timeout: 5 })));
      return { ok: true, results: [] };
  }
}

port.on("message", (req: Request & Numbered) => {
  const { n } = req;
  inFlight = n;
  if (fatal || client === undefined) {
    reply(n, {
      ok: false,
      message: fatal ?? "no driver",
      code: "ENGRAM_CONNECTION_LOST",
      fatal: true,
    });
    return;
  }
  answer(req).then(
    (res) => reply(n, res),
    (e: unknown) => {
      if (inFlight !== n) return;
      if ((e as { lost?: unknown })?.lost === true) {
        if (req.op === "batch" && req.ends) inTransaction = false;
        reply(n, {
          ok: false,
          message: message(e),
          code: "ENGRAM_CONNECTION_LOST",
          fatal: false,
          lost: true,
          sent: (e as { sent?: unknown }).sent === true,
        });
        return;
      }
      const sqlstate = codeOf(e);
      // A failed open is fatal; so is a failure to connect again: the call
      // fails, and the next one tries again (fatal false), unless closing.
      if (!opened || closing) {
        reply(n, { ok: false, message: message(e), code: sqlstate, fatal: true });
        return;
      }
      if (isLost(e) || req.op === "batch") {
        reply(n, {
          ok: false,
          message: `could not reach Postgres again: ${message(e)}`,
          code: "ENGRAM_CONNECTION_LOST",
          fatal: false,
          lost: true,
        });
        return;
      }
      reply(n, { ok: false, message: message(e), code: sqlstate, fatal: false });
    },
  );
});
